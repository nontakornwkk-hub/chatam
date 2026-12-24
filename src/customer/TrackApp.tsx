import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { DeliveryView, Spot, TrackState } from '../domain/delivery';
import { formatPhone } from '../domain/member';
import { formatBaht } from '../domain/money';
import { distanceText, etaText, type RouteLeft } from '../domain/route';
import { Icon } from '../ui/Icon';
import { useNow } from '../ui/use-now';
import { codeOf, problemOf, shopCall } from './api';

const PinPicker = lazy(() => import('../map/PinPicker').then((m) => ({ default: m.PinPicker })));
const RiderMap = lazy(() => import('../map/RiderMap').then((m) => ({ default: m.RiderMap })));
const POLL_MS = 10_000;
/** ระหว่างออกส่งถามถี่ขึ้น จุดบนแผนที่จะได้ขยับทัน */
const LIVE_POLL_MS = 5000;
/** มือถือที่จอดนิ่งส่งทุก 60 วินาที เกินนี้ถือว่าสัญญาณขาด */
const OLD_MS = 90_000;
const clock = (at: string) => new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
const date = (at: string | number) => new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
const isOver = (s: TrackState) => s === 'delivered' || s === 'cancelled';

/** หน้าที่ลูกค้าจัดส่งเปิดจากลิงก์ของบิล ถามสถานะใหม่เองจนกว่าจะส่งเสร็จ */
export function TrackApp() {
  const [code] = useState(() => window.location.pathname.split('/')[3] ?? '');
  const [view, setView] = useState<DeliveryView | null>(null);
  const [seenAt, setSeenAt] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const show = useCallback((v: DeliveryView) => { setView(v); setSeenAt(new Date().toISOString()); setProblem(null); }, []);
  const look = useCallback(async () => {
    try {
      show(await shopCall<DeliveryView>('delivery', { code }));
    } catch (e) {
      setProblem(problemOf(e));
      if (codeOf(e) === 'LINK_EXPIRED') setView(null);
    }
  }, [code, show]);
  const pin = async (spot: Spot) => {
    try {
      show(await shopCall<DeliveryView>('pin', { code, ...spot }));
      return null;
    } catch (e) {
      return problemOf(e);
    }
  };
  const poll = view?.state === 'out' ? LIVE_POLL_MS : POLL_MS;
  const over = view !== null && isOver(view.state);
  useEffect(() => {
    const lookIfOpen = () => { if (!document.hidden) void look(); };
    lookIfOpen();
    document.addEventListener('visibilitychange', lookIfOpen);
    return () => document.removeEventListener('visibilitychange', lookIfOpen);
  }, [look]);
  useEffect(() => {
    if (over) return;
    const timer = setInterval(() => { if (!document.hidden) void look(); }, poll);
    return () => clearInterval(timer);
  }, [over, look, poll]);
  useEffect(() => { if (view) document.title = `${view.shopName} บิล ${view.queueNo}`; }, [view]);

  if (view) return <Track view={view} seenAt={seenAt} onPin={pin} stale={problem ? `${problem} ข้อมูลนี้เมื่อ ${clock(seenAt)}` : null} />;
  return (
    <main className="mx-auto flex h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      {problem ? <><p role="alert" className="text-xl font-semibold">{problem}</p><button className="btn-main min-h-14 px-8" onClick={() => void look()}>ลองอีกครั้ง</button></>
        : <p role="status" className="text-lg text-stone-600">กำลังเปิดสถานะ…</p>}
    </main>
  );
}

const STEPS = ['กำลังทำ', 'ออกส่ง', 'ใกล้ถึง', 'ส่งแล้ว'];
type Look = { title: string; text: string; tone: string; /** ขั้นที่ถึงแล้ว null คือไม่อยู่ในลำดับปกติ */ step: number | null };

function lookOf(v: DeliveryView, route: RouteLeft | null): Look {
  const today = date(v.departAt) === date(Date.now());
  const round = `ออกส่งรอบ ${v.depart}${today ? '' : ` วันที่ ${date(v.departAt)}`}`;
  const ask = v.phone ? 'โทรถามร้านได้เลย' : 'ทักถามร้านได้เลย';
  switch (v.state) {
    case 'making': return { title: round, text: 'ร้านได้รับออเดอร์ของคุณแล้ว', tone: 'bg-sky', step: 0 };
    case 'ready': return { title: round, text: 'ทำเสร็จแล้ว รอออกส่ง', tone: 'bg-sky', step: 0 };
    case 'out': return v.ahead ? { title: `อีก ${v.ahead} จุดก่อนถึงคุณ`, text: 'ออกจากร้านแล้ว', tone: 'bg-brand-tint', step: 1 }
      : { title: route ? etaText(route) : 'กำลังไปหาคุณ', text: route ? `${distanceText(route.meters)} คุณคือจุดถัดไป` : 'คุณคือจุดถัดไป', tone: 'bg-brand-tint', step: 2 };
    case 'delivered': return { title: `ส่งถึงแล้ว ${v.settledAt ? clock(v.settledAt) : ''}`, text: 'ขอบคุณที่อุดหนุน', tone: 'bg-mint', step: 3 };
    case 'held': return { title: 'ยังไม่ได้ส่งในรอบนี้', text: ask, tone: 'bg-butter', step: null };
    case 'failed': return { title: 'ส่งไม่สำเร็จ', text: `${v.phone ? 'โทรหาร้าน' : 'ทักร้าน'}เพื่อนัดส่งใหม่`, tone: 'bg-red-100', step: null };
    case 'cancelled': return { title: 'บิลนี้ถูกยกเลิก', text: ask, tone: 'bg-red-100', step: null };
  }
}

/** อายุตำแหน่งคิดจากเวลาเซิร์ฟเวอร์ บวกเวลาที่หน้านี้ยังไม่ได้ข้อมูลใหม่ */
function Live({ view: v, route, rider, seenAt }: { view: DeliveryView; route: RouteLeft | null; rider: NonNullable<DeliveryView['rider']>; seenAt: string }) {
  const age = Date.parse(v.now) - Date.parse(rider.at) + Math.max(0, useNow().getTime() - Date.parse(seenAt));
  const old = age > OLD_MS;
  return (
    <section aria-label="ตำแหน่งคนส่ง" className="space-y-2">
      <Suspense><RiderMap rider={rider} home={v.pin} path={old || !route?.path.length ? null : route.path} old={old} /></Suspense>
      <p className={old ? 'rounded-2xl bg-butter px-4 py-3 text-center font-semibold' : 'text-center text-sm text-stone-600'}>{old ? `สัญญาณคนส่งขาดช่วง ตำแหน่งนี้เมื่อ ${Math.max(2, Math.round(age / 60_000))} นาทีก่อน` : route ? (route.rough ? 'เวลาถึงคิดคร่าว ๆ จากระยะทาง อาจช้าหรือเร็วกว่านี้' : 'เวลาถึงเป็นการประมาณ อาจช้ากว่านี้ถ้ารถติด') : 'ตำแหน่งคนส่งตอนนี้'}</p>
      {route && !route.rough && <p className="text-center text-xs text-stone-600"><a className="underline" href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a></p>}
    </section>
  );
}

function Track({ view: v, seenAt, stale, onPin }: { view: DeliveryView; seenAt: string; stale: string | null; onPin: (spot: Spot) => Promise<string | null> }) {
  const [pinning, setPinning] = useState(false);
  const route = stale ? null : v.route ?? null; // ข้อมูลค้างบอกเวลาถึงไม่ได้
  const s = lookOf(v, route);
  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col">
      <header className="m-3 mb-0 flex items-center justify-between gap-3 rounded-[1.75rem] bg-brand py-3 pr-3 pl-5">
        <h1 className="min-w-0 truncate text-xl font-semibold">{v.shopName}</h1>
        <p className="shrink-0 rounded-2xl bg-ink px-4 py-2 text-xl font-bold text-white">บิล {v.queueNo}</p>
      </header>
      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {stale && <p role="alert" className="rounded-2xl bg-amber-200 px-4 py-3 text-center font-semibold">{stale}</p>}
        <section aria-label="สถานะการส่ง" className={`space-y-5 rounded-[1.75rem] p-5 ${s.tone}`}>
          <div className="flex items-center justify-between gap-3">
            <div role="status"><h2 className="text-2xl leading-snug font-bold">{s.title}</h2><p className="text-lg">{s.text}</p></div>
            <span className="grid size-16 shrink-0 place-items-center rounded-full bg-white"><Icon name={v.state === 'delivered' ? 'check' : s.step === null ? 'phone' : 'delivery'} className="size-8" /></span>
          </div>
          {s.step !== null && (
            <ol className="grid grid-cols-4 gap-1.5 text-center text-sm">
              {STEPS.map((name, i) => (
                <li key={name} aria-current={i === s.step ? 'step' : undefined} className={i === s.step ? 'font-bold' : 'text-stone-700'}>
                  <span aria-hidden className={`mb-1.5 block h-2 rounded-full ${i <= s.step! ? 'bg-ink' : 'bg-white'}`} />{name}
                </li>
              ))}
            </ol>
          )}
        </section>
        {v.rider && <Live view={v} route={route} rider={v.rider} seenAt={seenAt} />}
        {v.canPin && (
          <section aria-label="หมุดบ้าน" className={`flex items-center justify-between gap-3 rounded-[1.75rem] p-4 ${v.pin ? 'bg-panel' : 'bg-butter'}`}>
            <div className="pl-1"><h2 className="text-lg font-semibold">{v.pin ? 'ปักหมุดบ้านแล้ว' : 'บ้านคุณอยู่ตรงไหน'}</h2><p>{v.pin ? 'แก้ได้จนกว่าจะออกส่ง' : 'ปักหมุดให้คนส่งไปถูกบ้าน'}</p></div>
            <button className={`${v.pin ? 'btn-soft' : 'btn-main min-h-14'} shrink-0`} onClick={() => setPinning(true)}>{v.pin ? 'แก้หมุด' : 'ปักหมุด'}</button>
          </section>
        )}
        <section aria-label="รายการในบิล" className="card p-4">
          <ul className="space-y-2">
            {v.items.map((l, i) => (
              <li key={i} className="flex gap-2"><b className="min-w-6">{l.qty}</b><span className="min-w-0 wrap-break-word">{l.name}{l.options.length > 0 && <span className="block text-sm text-stone-600">{l.options.join(', ')}</span>}</span></li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-stone-300 pt-3 text-lg font-bold"><span>{v.state === 'cancelled' ? 'ยอดบิล' : 'จ่ายแล้ว'}</span><span className="tabular-nums">{formatBaht(v.total)} บาท</span></p>
        </section>
      </main>
      {pinning && <Suspense><PinPicker title="ปักหมุดบ้าน" confirm="ยืนยันจุดนี้" spot={v.pin} shop={v.map.shop} onSave={onPin} onClose={() => setPinning(false)} /></Suspense>}
      {v.phone && (
        <div className="p-3 pt-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <a className={`${s.step === null ? 'btn-main' : 'btn-soft'} min-h-14 w-full text-lg`} href={`tel:${v.phone}`} aria-label={`โทรหาร้าน ${formatPhone(v.phone)}`}><Icon name="phone" />โทรหาร้าน</a>
        </div>
      )}
    </div>
  );
}
