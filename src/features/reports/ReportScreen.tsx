import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { AuthError, getBackend } from '../../backend';
import type { SalesReport, Settings } from '../../domain/api';
import { businessDay } from '../../domain/business-day';
import { formatBaht } from '../../domain/money';
import { useCatalog } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { db } from '../../local/db';
import { reportCsv } from './csv';

export function ReportScreen() {
  const settings = useCatalog()?.settings;
  return settings ? <Report settings={settings} /> : null;
}

type Range = { from: string; to: string };

function Report({ settings }: { settings: Settings }) {
  const dayAgo = (n: number) => businessDay(new Date(Date.now() - n * 86400000), settings.dayCutoff);
  const [today, yesterday] = [dayAgo(0), dayAgo(1)];
  const [range, setRange] = useState<Range>({ from: today, to: today });
  const [result, setResult] = useState<{ range: Range; report: SalesReport } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const connection = useConnection();
  const unsent = useLiveQuery(async () => (await db.outbox.toArray()).filter((r) => r.op.kind === 'create_order').length) ?? 0;
  // งานทุกชนิดมีผลต่อยอด รวมถึงการยกเลิกบิล
  const waiting = useLiveQuery(() => db.outbox.count()) ?? 0;

  useEffect(() => {
    let stale = false;
    if (!range.from || !range.to || range.from > range.to) return;
    getBackend().call<SalesReport>('sales_report', { fromDay: range.from, toDay: range.to }).then(
      (report) => { if (!stale) { setResult({ range, report }); setProblem(null); } },
      (e) => { if (!stale) setProblem(e instanceof AuthError ? 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่เพื่อดูยอดขาย' : 'ต้องต่ออินเทอร์เน็ตเพื่อดูยอดขาย'); },
    );
    return () => { stale = true; };
  }, [range, connection, waiting]);

  const is = (from: string, to: string) => range.from === from && range.to === to;
  const chip = 'btn-soft aria-pressed:border-leaf-700 aria-pressed:bg-leaf-700 aria-pressed:text-white';
  const badRange = !range.from || !range.to || range.from > range.to;
  const current = !problem && !badRange && result?.range === range ? result.report : null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-5 p-4">
        <div className="flex flex-wrap items-end gap-2">
          <button className={chip} aria-pressed={is(today, today)} onClick={() => setRange({ from: today, to: today })}>วันนี้</button>
          <button className={chip} aria-pressed={is(yesterday, yesterday)} onClick={() => setRange({ from: yesterday, to: yesterday })}>เมื่อวาน</button>
          <label>ตั้งแต่ <input type="date" className="field w-auto" value={range.from} max={today} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
          <label>ถึง <input type="date" className="field w-auto" value={range.to} max={today} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
        </div>
        {unsent > 0 && <p role="status" className="rounded-xl bg-amber-200 p-3 font-semibold">ยังไม่รวม {unsent} บิลที่รอส่ง</p>}
        {badRange ? <p role="alert" className="p-6 text-center">เลือกวันเริ่มให้มาก่อนวันสิ้นสุด</p>
          : problem ? <p role="status" className="p-6 text-center text-lg">{problem}</p>
          : current ? <Figures report={current} range={range} /> : <p role="status" className="p-6 text-center">กำลังรวมยอด…</p>}
      </div>
    </div>
  );
}

function Figures({ report: r, range }: { report: SalesReport; range: Range }) {
  const top = Math.max(1, ...r.hours.map((h) => h.amount));
  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([reportCsv(r, range.from, range.to)], { type: 'text/csv;charset=utf-8' }));
    link.download = `chatam-${range.from}${range.to === range.from ? '' : `-${range.to}`}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };
  const empty = r.bills === 0 && r.refunds === 0;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Figure name="ยอดสุทธิ" value={`${formatBaht(r.net)} บาท`} big />
        <button className="btn-soft" onClick={download}>ดาวน์โหลด CSV</button>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-y border-stone-300 py-4 sm:grid-cols-3">
        <Figure name="เงินสด" value={formatBaht(r.cash)} />
        <Figure name="พร้อมเพย์" value={formatBaht(r.promptpay)} />
        <Figure name="บิลที่ขาย" value={String(r.bills)} />
        <Figure name="ส่วนลด" value={formatBaht(r.discounts)} />
        <Figure name="คืนเงิน" value={formatBaht(r.refunds)} />
      </div>
      {empty && <p className="p-6 text-center text-stone-600">ไม่มียอดขายในช่วงนี้</p>}
      {r.products.length > 0 && (
        <table className="w-full text-lg">
          <caption className="mb-2 text-left text-xl font-bold">เมนูขายดี</caption>
          <thead className="text-base text-stone-600"><tr><th className="text-left font-normal">เมนู</th><th className="text-right font-normal">แก้ว</th><th className="text-right font-normal">ยอดก่อนส่วนลด</th></tr></thead>
          <tbody>
            {r.products.map((p) => (
              <tr key={p.name} className="border-t border-stone-200"><td className="py-2">{p.name}</td><td className="text-right tabular-nums">{p.qty}</td><td className="text-right tabular-nums">{formatBaht(p.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {r.hours.length > 0 && (
        <section>
          <h2 className="mb-2 text-xl font-bold">ยอดตามชั่วโมง</h2>
          <ul className="space-y-2">
            {r.hours.map((h) => (
              <li key={h.hour} className="grid grid-cols-[3.5rem_1fr_5rem] items-center gap-3">
                <span className="tabular-nums">{String(h.hour).padStart(2, '0')}:00</span>
                <span aria-hidden className="h-5 rounded-r bg-leaf-600" style={{ width: `${Math.max(0, (h.amount / top) * 100)}%` }} />
                <span className="text-right tabular-nums">{formatBaht(h.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Figure({ name, value, big }: { name: string; value: string; big?: boolean }) {
  return <div role="group" aria-label={name}><p className="text-stone-600">{name}</p><p className={`font-bold tabular-nums ${big ? 'text-5xl' : 'text-2xl'}`}>{value}</p></div>;
}
