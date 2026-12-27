import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useState } from 'react';
import { AuthError, getBackend } from '../../backend';
import type { SalesReport, Settings } from '../../domain/api';
import { businessDay } from '../../domain/business-day';
import { memberName } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import { SERVICE_NAMES, type ServiceType } from '../../domain/order';
import { fillHours, type Preset, presetRange, previousRange, type Range } from '../../domain/report-range';
import { useCatalog } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { db } from '../../local/db';
import { Icon } from '../../ui/Icon';
import { Tile } from '../../ui/Tile';
import { Avatar } from '../members/parts';
import { reportCsv } from './csv';

export function ReportScreen() {
  const settings = useCatalog()?.settings;
  return settings ? <Report settings={settings} /> : null;
}

const PRESETS = [['today', 'วันนี้'], ['yesterday', 'เมื่อวาน'], ['week', '7 วัน'], ['month', 'เดือนนี้']] as const;
type Picked = Range & { preset: Preset };

function Report({ settings }: { settings: Settings }) {
  const today = businessDay(new Date(), settings.dayCutoff);
  const [range, setRange] = useState<Picked>({ preset: 'today', ...presetRange('today', today) });
  const [result, setResult] = useState<{ range: Picked; report: SalesReport; versus: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const connection = useConnection();
  const unsent = useLiveQuery(async () => (await db.outbox.toArray()).filter((r) => r.op.kind === 'create_order').length) ?? 0;
  // งานทุกชนิดมีผลต่อยอด รวมถึงการยกเลิกบิล
  const waiting = useLiveQuery(() => db.outbox.count()) ?? 0;

  useEffect(() => {
    let stale = false;
    if (!range.from || !range.to || range.from > range.to) return;
    const { label, ...previous } = previousRange(range, range.preset, businessDay(new Date(), settings.dayCutoff), new Date());
    getBackend().call<SalesReport>('sales_report', { fromDay: range.from, toDay: range.to, previous }).then(
      (report) => { if (!stale) { setResult({ range, report, versus: label }); setProblem(null); } },
      (e) => { if (!stale) setProblem(e instanceof AuthError ? 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่เพื่อดูยอดขาย' : 'ต้องต่ออินเทอร์เน็ตเพื่อดูยอดขาย'); },
    );
    return () => { stale = true; };
  }, [range, connection, waiting, settings.dayCutoff]);

  const badRange = !range.from || !range.to || range.from > range.to;
  const current = !problem && !badRange && result?.range === range ? result : null;

  return (
    <div className="h-full overflow-y-auto sm:pr-2">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {PRESETS.map(([id, label]) => <button key={id} className="chip" aria-pressed={range.preset === id} onClick={() => setRange({ preset: id, ...presetRange(id, today) })}>{label}</button>)}
            <button className="chip" aria-pressed={range.preset === 'custom'} onClick={() => setRange({ ...range, preset: 'custom' })}>เลือกวันเอง</button>
          </div>
          {current && <button aria-label="ดาวน์โหลด CSV" className="btn-soft shrink-0 max-sm:px-0" onClick={() => download(current.report, range)}><Icon name="download" className="size-5" /><span className="max-sm:hidden">ดาวน์โหลด CSV</span></button>}
        </div>
        {range.preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2">
            <label>ตั้งแต่ <input type="date" className="field w-auto" value={range.from} max={today} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
            <label>ถึง <input type="date" className="field w-auto" value={range.to} max={today} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          </div>
        )}
        {unsent > 0 && <p role="status" className="rounded-2xl bg-amber-200 p-3 font-semibold">ยังไม่รวม {unsent} บิลที่รอส่ง</p>}
        {badRange ? <p role="alert" className="p-6 text-center">เลือกวันเริ่มให้มาก่อนวันสิ้นสุด</p>
          : problem ? <p role="status" className="p-6 text-center text-lg">{problem}</p>
          : current ? <Figures report={current.report} range={range} versus={current.versus} cutoff={settings.dayCutoff} /> : <p role="status" className="p-6 text-center">กำลังรวมยอด…</p>}
      </div>
    </div>
  );
}

function download(r: SalesReport, range: Range) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([reportCsv(r, range.from, range.to)], { type: 'text/csv;charset=utf-8' }));
  link.download = `chatam-${range.from}${range.to === range.from ? '' : `-${range.to}`}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}


const shortDay = (day: string) => new Date(day).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

type FiguresProps = { report: SalesReport; range: Range; versus: string; cutoff: string };
function Figures({ report: r, range, versus, cutoff }: FiguresProps) {
  const hours = fillHours(r.hours, cutoff);
  const gross = r.net + r.refunds;
  const repaid = r.debtPaid.cash + r.debtPaid.promptpay;
  const empty = r.bills === 0 && r.refunds === 0 && repaid === 0;
  const service = (s: ServiceType) => ({ name: SERVICE_NAMES[s], value: r.services.find((x) => x.service === s)?.amount ?? 0 });
  const delivery = service('delivery');
  return (
    <>
      <div className="grid gap-3 lg:grid-cols-[2fr_3fr]">
        <div role="group" aria-label="ยอดสุทธิ" className="flex flex-col justify-between gap-3 rounded-[1.75rem] bg-brand p-6">
          <p className="flex justify-between gap-2 font-semibold"><span>ยอดสุทธิ</span><span>{shortDay(range.from)}{range.to !== range.from && ` - ${shortDay(range.to)}`}</span></p>
          <p className="text-6xl leading-none font-bold tabular-nums">{formatBaht(r.net)}<span className="ml-2 text-xl">บาท</span></p>
          {r.previousNet !== null && <Versus net={r.net} previous={r.previousNet} label={versus} />}
        </div>
        <div className={`grid gap-3 ${r.discounts !== 0 ? 'grid-cols-2 xl:grid-cols-4' : 'grid-cols-3'}`}>
          <Tile tone="mint" name="บิลที่ขาย" value={String(r.bills)} note="บิล" />
          <Tile tone="sky" name="เฉลี่ยต่อบิล" value={r.bills > 0 ? formatBaht(Math.round(gross / r.bills / 100) * 100) : '-'} note={r.bills > 0 ? 'บาท' : undefined} />
          {r.discounts !== 0 && <Tile tone="butter" name="ส่วนลด" value={formatBaht(r.discounts)} note="บาท" />}
          <Tile tone="orange" name="คืนเงิน" value={formatBaht(r.refunds)} note={r.refundBills > 0 ? `บาท · ${r.refundBills} บิล` : 'บาท'} />
        </div>
      </div>
      {empty && (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <span className="grid size-20 place-items-center rounded-full bg-white text-brand-press"><Icon name="reports" className="size-10" /></span>
          <p className="text-lg font-semibold">ไม่มียอดขายในช่วงนี้</p>
        </div>
      )}
      {!empty && (
        <div className="flex flex-wrap gap-3">
          {hours.length > 0 && <Hours hours={hours} />}
          <Card title="เงินเข้า" note="หักเงินคืนแล้ว">
            <div className="space-y-6">
              <Split parts={[{ name: 'เงินสด', value: r.cash }, { name: 'พร้อมเพย์', value: r.promptpay }]} />
              {(r.credit !== 0 || repaid > 0) && (
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white p-3">
                  <div role="group" aria-label="ติดหนี้"><p className="text-stone-600">ติดหนี้</p><p className="text-2xl font-bold tabular-nums">{formatBaht(r.credit)}</p><p className="text-sm text-stone-600">ขายแบบติดไว้ นับในยอดขายแล้ว</p></div>
                  <div role="group" aria-label="รับชำระหนี้"><p className="text-stone-600">รับชำระหนี้</p><p className="text-2xl font-bold tabular-nums">{formatBaht(repaid)}</p><p className="text-sm text-stone-600">{repaid > 0 && `${[r.debtPaid.cash > 0 && `เงินสด ${formatBaht(r.debtPaid.cash)}`, r.debtPaid.promptpay > 0 && `พร้อมเพย์ ${formatBaht(r.debtPaid.promptpay)}`].filter(Boolean).join(' ')} · `}ไม่นับเป็นยอดขาย</p></div>
                </div>
              )}
              <Split parts={[service('takeaway'), service('dine_in'), ...(delivery.value !== 0 ? [delivery] : [])]} />
            </div>
          </Card>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {r.products.length > 0 && <Ranking title="เมนูขายดี" note="ยอดก่อนส่วนลด" rows={r.products.map((p) => ({ key: p.name, name: p.name, qty: p.qty, amount: p.amount }))} />}
        {r.options.length > 0 && <Ranking title="ตัวเลือกขายดี" note="เรียงตามเงินที่ได้เพิ่ม" rows={r.options.map((o) => ({ key: `${o.group}/${o.name}`, name: o.name, detail: o.group, qty: o.qty, amount: o.amount }))} />}
        {(!empty || r.members.joined > 0) && <Members members={r.members} />}
      </div>
    </>
  );
}

function Versus({ net, previous, label }: { net: number; previous: number; label: string }) {
  const change = net - previous;
  return <p className="self-start rounded-2xl bg-white/60 px-3 py-1.5 font-semibold">{change === 0 ? `เท่ากับ${label}` : `${change > 0 ? '▲ มากกว่า' : '▼ น้อยกว่า'}${label} ${formatBaht(Math.abs(change))} บาท`}</p>;
}

/** การ์ดในแถวเดียวกันสูงเท่ากันและยืดเต็มแถวเสมอ ไม่ว่าจะมีกี่ใบ */
function Card({ title, note, badge, wide, children }: { title: string; note?: string; badge?: string; wide?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className={`card relative flex min-w-0 basis-80 flex-col p-5 ${wide ? 'grow-[2]' : 'grow'}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold">{title}</h2>{note && <p className="text-sm text-stone-600">{note}</p>}</div>
        {badge && <span className="shrink-0 rounded-xl bg-brand-tint px-3 py-1 text-sm font-semibold">{badge}</span>}
      </div>
      {children}
    </section>
  );
}

function Hours({ hours }: { hours: { hour: number; amount: number }[] }) {
  const peak = hours.reduce((a, b) => (b.amount > a.amount ? b : a));
  return (
    <Card wide title="ขายดีช่วงไหน" note="ยอดขายแต่ละชั่วโมง ไม่หักเงินคืน" badge={peak.amount > 0 ? `สูงสุด ${clock(peak.hour)}` : undefined}>
      <ul className="flex min-h-52 flex-1 overflow-x-auto">
        {hours.map((h) => (
          <li key={h.hour} className="flex min-w-11 flex-1 flex-col items-center">
            <span className="flex w-full flex-1 flex-col items-center justify-end border-b border-stone-300">
              <span className={`mb-1 text-sm tabular-nums ${h === peak ? 'font-bold' : ''}`}>{h.amount > 0 && formatBaht(h.amount)}</span>
              <span aria-hidden className={`w-3/4 max-w-14 rounded-t-lg ${h === peak ? 'bg-brand' : 'bg-brand-tint'}`} style={{ height: `${(h.amount / Math.max(1, peak.amount)) * 84}%` }} />
            </span>
            <span className={`mt-1.5 text-sm tabular-nums ${h === peak ? 'font-bold' : 'text-stone-600'}`}>{clock(h.hour)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** สองส่วนที่รวมกันเป็นยอดสุทธิ ส่วนที่ติดลบเพราะคืนเงินของวันก่อนจะไม่มีแถบ */
function Split({ parts }: { parts: { name: string; value: number }[] }) {
  const sum = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  const COLORS = ['bg-brand', 'bg-rail', 'bg-stone-400'];
  return (
    <div>
      <div aria-hidden className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-stone-200">
        {parts.map((p, i) => p.value > 0 && <span key={p.name} className={COLORS[i]} style={{ width: `${(p.value / sum) * 100}%` }} />)}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {parts.map((p, i) => (
          <div key={p.name} role="group" aria-label={p.name}>
            <p className="flex items-center gap-2 text-stone-600"><span aria-hidden className={`size-3 rounded-full ${COLORS[i]}`} />{p.name}</p>
            <p className="text-2xl font-bold tabular-nums">{formatBaht(p.value)}{sum > 0 && <span className="ml-2 text-sm font-normal text-stone-600">{Math.round((Math.max(0, p.value) / sum) * 100)}%</span>}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Members({ members: m }: { members: SalesReport['members'] }) {
  return (
    <Card title="สมาชิก" note="ลูกค้าที่มาบ่อยสุดในช่วงนี้">
      <div className="mb-3 grid grid-cols-2 gap-2">
        {([['สมัครใหม่', `${m.joined} คน`], ['ยอดจากสมาชิก', formatBaht(m.net)]] as const).map(([name, value]) => <div key={name} role="group" aria-label={name} className="rounded-2xl bg-white p-3"><p className="text-sm text-stone-600">{name}</p><p className="text-xl font-bold tabular-nums">{value}</p></div>)}
      </div>
      {m.top.length > 0 ? (
        <ul>
          {m.top.map((x) => (
            <li key={x.id} className="flex items-center gap-3 py-2">
              <Avatar name={x.name} className="size-10 bg-brand-tint text-lg" />
              <span className="min-w-0 flex-1"><span className="block truncate text-lg leading-tight">{memberName(x)}</span><span className="text-sm text-stone-600">{x.bills} บิล</span></span>
              <span className="text-lg font-semibold tabular-nums">{formatBaht(x.amount)}</span>
            </li>
          ))}
        </ul>
      ) : <div className="flex flex-1 flex-col items-center justify-center gap-2 py-4 text-center text-stone-600"><span className="grid size-14 place-items-center rounded-full bg-white text-brand-press"><Icon name="members" className="size-7" /></span>ยังไม่มีสมาชิกซื้อในช่วงนี้</div>}
    </Card>
  );
}

const SHORT = 5;
function Ranking({ title, note, rows }: { title: string; note: string; rows: { key: string; name: string; detail?: string; qty: number; amount: number }[] }) {
  const [all, setAll] = useState(false);
  const top = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <Card title={title} note={note}>
      <table className="w-full text-lg">
        <thead className="sr-only"><tr><th>อันดับ</th><th>ชื่อ</th><th>จำนวน</th><th>บาท</th></tr></thead>
        <tbody>
          {(all ? rows : rows.slice(0, SHORT)).map((p, i) => (
            <tr key={p.key}>
              <td className="w-11 py-2"><span className={`grid size-8 place-items-center rounded-xl text-base font-bold ${i === 0 ? 'bg-brand' : 'bg-white'}`}>{i + 1}</span></td>
              <td className="py-2">
                <span className="leading-tight">{p.name}{p.detail && <span className="text-sm text-stone-600"> {p.detail}</span>}</span>
                <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-brand" style={{ width: `${(Math.max(0, p.amount) / top) * 100}%` }} />
              </td>
              <td className="w-12 text-right text-base text-stone-600 tabular-nums">x{p.qty}</td>
              <td className="w-18 text-right font-semibold tabular-nums">{p.amount === 0 && p.detail ? '-' : formatBaht(p.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > SHORT && <div className="mt-auto pt-3"><button className="btn-soft w-full" onClick={() => setAll(!all)}>{all ? 'ย่อ' : `ดูทั้งหมด ${rows.length}`}</button></div>}
    </Card>
  );
}
