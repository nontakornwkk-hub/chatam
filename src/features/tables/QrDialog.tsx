import { toDataURL } from 'qrcode';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getBackend } from '../../backend';
import type { Settings } from '../../domain/api';
import { isPromptPayId } from '../../domain/promptpay';
import { type ShopTable, tableLabel } from '../../domain/table';
import { refreshCatalog } from '../../local/catalog';
import { Dialog } from '../../ui/Dialog';
import { Switch } from '../../ui/Switch';

type Link = { tableId: string; code: string };
type Qr = { table: ShopTable; url: string; src: string };
/** QR ที่พิมพ์จากเครื่องทดลองใช้กับมือถือลูกค้าไม่ได้ */
const isTrial = () => ['localhost', '127.0.0.1'].includes(window.location.hostname);
const OFFLINE = 'โหลด QR ไม่ได้ เช็กเน็ตแล้วลองอีกครั้ง';

async function draw(tables: ShopTable[], links: Link[]): Promise<Qr[]> {
  return Promise.all(tables.flatMap((table) => {
    const link = links.find((l) => l.tableId === table.id);
    if (!link) return [];
    const url = `${window.location.origin}/t/${link.code}`;
    return [toDataURL(url, { width: 640, margin: 1, errorCorrectionLevel: 'M' }).then((src) => ({ table, url, src }))];
  }));
}

export function QrDialog({ tables, first, settings, onClose }: { tables: ShopTable[]; first: string | null; settings: Settings; onClose: () => void }) {
  const [links, setLinks] = useState<Link[] | null>(null);
  const [qrs, setQrs] = useState<Qr[]>([]);
  const [chosen, setChosen] = useState(first ?? tables[0]?.id);
  const [renewing, setRenewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState<Qr[] | null>(null);
  const [tries, setTries] = useState(0);
  const missing = links !== null && tables.some((t) => !links.some((l) => l.tableId === t.id));

  useEffect(() => { getBackend().call<Link[]>('table_links').then((l) => { setLinks(l); setError(null); }, () => setError(OFFLINE)); }, [tries]);
  // โต๊ะที่เพิ่งเพิ่มอาจยังบันทึกไม่เสร็จ
  useEffect(() => {
    if (!missing || tries >= 5) return;
    const timer = setTimeout(() => setTries(tries + 1), 1000);
    return () => clearTimeout(timer);
  }, [missing, tries]);
  useEffect(() => { if (links) void draw(tables, links).then(setQrs); }, [tables, links]);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done, { once: true });
    window.print();
    return () => window.removeEventListener('afterprint', done);
  }, [printing]);

  const save = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch { setError('บันทึกไม่ได้ เช็กเน็ตแล้วลองอีกครั้ง'); }
    setBusy(false);
  };
  const open = settings.qrOpen !== false;
  const qr = qrs.find((q) => q.table.id === chosen);
  return (
    <Dialog title="QR ให้ลูกค้าสั่ง" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-brand-soft p-3">
          <p className="font-semibold">รับออเดอร์จากมือถือลูกค้า</p>
          <Switch label="รับออเดอร์จากมือถือลูกค้า" on="เปิดรับ" off="พักอยู่" checked={open} disabled={busy}
            onChange={(v) => void save(async () => { await getBackend().call('set_qr_open', { open: v }); await refreshCatalog(getBackend()); })} />
        </div>
        {isTrial() && <p className="rounded-2xl bg-amber-100 p-3 font-semibold text-amber-950">ตอนนี้ยังเป็นเครื่องทดลอง มือถือสแกนไม่ได้ พิมพ์ไปติดโต๊ะหลังเปิดเว็บจริงแล้ว</p>}
        {!isPromptPayId(settings.promptpayId) && <p className="rounded-2xl bg-amber-100 p-3 font-semibold text-amber-950">ยังไม่ได้ใส่หมายเลขพร้อมเพย์ในหน้าตั้งค่า ลูกค้าจะจ่ายได้แค่เงินสด</p>}
        {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}{!links && <button className="btn-soft" onClick={() => setTries(tries + 1)}>ลองอีกครั้ง</button>}</div>}
        {tables.length > 1 && <div className="flex gap-2 overflow-x-auto">{tables.map((t) => <button key={t.id} className="chip" aria-pressed={t.id === chosen} onClick={() => { setChosen(t.id); setRenewing(false); }}>{tableLabel(t)}</button>)}</div>}
        {qr ? (
          <>
            <img src={qr.src} alt={`QR ${tableLabel(qr.table)}`} className="mx-auto w-full max-w-60" />
            <div className="grid grid-cols-2 gap-2">
              <button className={`btn-main min-h-14 ${qrs.length < 2 ? 'col-span-2' : ''}`} onClick={() => setPrinting([qr])}>พิมพ์{tableLabel(qr.table)}</button>
              {qrs.length > 1 && <button className="btn-dark min-h-14" onClick={() => setPrinting(qrs)}>พิมพ์ทุกโต๊ะ</button>}
              <a className="btn-soft" href={qr.url} target="_blank" rel="noreferrer">ดูหน้าลูกค้า</a>
              <button className={renewing ? 'btn-danger' : 'btn-soft'} disabled={busy} onClick={() => {
                if (!renewing) return setRenewing(true);
                setRenewing(false);
                void save(async () => setLinks(await getBackend().call<Link[]>('renew_table_link', { tableId: qr.table.id })));
              }}>{renewing ? 'ยืนยันเปลี่ยน' : 'เปลี่ยน QR'}</button>
            </div>
            {renewing && <p role="status" className="font-semibold text-red-800">QR ที่ติดโต๊ะอยู่จะใช้ไม่ได้ ต้องพิมพ์ใหม่</p>}
          </>
        ) : !error && <p role="status" className="p-8 text-center text-stone-600">กำลังสร้าง QR…</p>}
      </div>
      {printing && createPortal(
        <div className="print-sheet">
          {printing.map((q) => (
            <section key={q.table.id}>
              <p className="text-xl font-semibold">{settings.shopName}</p>
              <p className="text-4xl font-bold">{tableLabel(q.table)}</p>
              <img src={q.src} alt="" />
              <p className="text-xl font-semibold">สแกนเพื่อสั่งและจ่ายเงิน</p>
              <p>แล้วรอที่โต๊ะได้เลย</p>
            </section>
          ))}
        </div>, document.body)}
    </Dialog>
  );
}
