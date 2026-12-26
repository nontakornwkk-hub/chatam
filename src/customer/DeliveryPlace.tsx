import { lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Spot } from '../domain/delivery';
import type { LineCustomer } from '../domain/line';
import type { Place as Known } from '../domain/place';
import { metersBetween } from '../domain/route';
import type { ShopMenu } from '../domain/table-order';
import { type Fix, watchBest } from '../map/gps';
import { Icon, type IconName } from '../ui/Icon';

const PinPicker = lazy(() => import('../map/PinPicker').then((m) => ({ default: m.PinPicker })));

/** from คือที่มาของหมุด ว่างเมื่อเป็นที่อยู่ในบัญชีหรือยังไม่มีหมุด */
export type Place = { address: string; pin: Spot | null; note: string; from?: 'here' | 'map'; foundAt?: number };
/** คลาดเกินนี้ใช้เป็นหมุดไม่ได้ */
const ROUGH_M = 100;
/** ไกลจากหมุดเดิมเกินนี้คือคนละบ้าน ที่อยู่เดิมใช้ไม่ได้แล้ว */
const MOVED_M = 150;
/** ตำแหน่งปัจจุบันเก่ากว่านี้ต้องหาใหม่ ลูกค้าอาจย้ายที่แล้ว */
const FRESH_MS = 5 * 60_000;
const NEAR_M = 200;

/** เคยใช้ตำแหน่งปัจจุบันไว้นานแล้ว ต้องหาใหม่ */
export const isStale = (p: Place) => p.from === 'here' && Date.now() - (p.foundAt ?? 0) > FRESH_MS;

/** เลือกที่ส่งได้สามทาง ตำแหน่งปัจจุบัน ปักหมุดเอง หรือที่อยู่ในบัญชี */
export function DeliveryPlace({ place, set, menu, me }: { place: Place; set: (c: Partial<Place>) => void; menu: ShopMenu; me: LineCustomer | null }) {
  const { pin, from } = place;
  const [pinning, setPinning] = useState(false);
  const [finding, setFinding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const near = useNear(pin);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ place, set });
  useEffect(() => { latest.current = { place, set }; });

  const halt = useCallback(() => { stop.current?.(); stop.current = null; setFinding(false); }, []);
  /** ที่พิมพ์ไว้ก่อนย้ายหมุดไปคนละที่ใช้ไม่ได้แล้ว แต่ที่พิมพ์ระหว่างรอตำแหน่งต้องไม่หาย */
  const move = useCallback((spot: Spot, how: Partial<Place>, before: Place) => {
    const { place: now, set: save } = latest.current;
    const moved = now.pin && metersBetween(now.pin, spot) > MOVED_M;
    save({ pin: spot, ...how, ...(moved && now.address === before.address && { address: '' }), ...(moved && now.note === before.note && { note: '' }) });
  }, []);
  const locate = useCallback(() => {
    halt();
    const before = latest.current.place;
    const fail = (text: string) => {
      setMessage(`${text} เลือกปักหมุดเองได้เลย`);
      if (latest.current.place.from === 'here') latest.current.set({ pin: null, from: undefined }); // ตำแหน่งเก่าอาจไม่ใช่ที่นี่แล้ว
    };
    if (!('geolocation' in navigator)) return fail('เครื่องนี้หาตำแหน่งไม่ได้');
    setMessage(null);
    setFinding(true);
    let last: Fix | null = null;
    stop.current = watchBest(navigator.geolocation, (f) => { last = f; }, (end) => {
      stop.current = null;
      setFinding(false);
      if (end === 'denied') return fail('ยังไม่ได้อนุญาตให้ใช้ตำแหน่ง');
      if (!last || last.accuracy > ROUGH_M) return fail('หาตำแหน่งไม่เจอ');
      move({ lat: last.lat, lng: last.lng }, { from: 'here', foundAt: Date.now() }, before);
    });
  }, [halt, move]);
  // ยังไม่เคยบอกที่ส่ง หรือเคยใช้ตำแหน่งปัจจุบันไว้นานแล้ว หาให้เลย
  const [auto] = useState(() => isStale(place) || (!pin && !place.address));
  useEffect(() => {
    const timer = auto ? setTimeout(locate) : undefined;
    return () => { clearTimeout(timer); stop.current?.(); stop.current = null; };
  }, [auto, locate]);

  const here = finding || from === 'here';
  const mapped = !finding && from === 'map';
  const spotted = near ? `ใกล้ ${near}` : null;
  return (
    <section aria-label="ที่จัดส่ง" className="space-y-2.5">
      <h2 className="px-0.5 text-lg font-semibold">ส่งที่ไหน</h2>
      <div className="space-y-2">
        <Way id="cart-pin" icon="locate" label="ตำแหน่งปัจจุบัน" on={here} busy={finding} onClick={locate}
          detail={finding ? 'กำลังหาตำแหน่งของคุณ…' : here ? spotted ?? 'ได้ตำแหน่งแล้ว' : 'ส่งมาตรงที่คุณอยู่ตอนนี้'} />
        <Way icon="navigate" label="ปักหมุดเองบนแผนที่" on={mapped} onClick={() => { halt(); setMessage(null); setPinning(true); }}
          detail={mapped ? spotted ?? 'ปักหมุดแล้ว' : 'เลือกบ้านหรือที่อื่น'} again="แก้" />
        {me?.addresses.map((a) => <Way key={a.id} icon="pin" label={a.label} detail={a.text} on={!here && !mapped && place.address === a.text} onClick={() => { halt(); setMessage(null); set({ address: a.text, pin: a.pin, note: a.note, from: undefined }); }} />)}
      </div>
      {message && <p role="status" className="px-1 text-sm font-semibold text-amber-900">{message}</p>}
      <div className="divide-y divide-stone-200 overflow-hidden rounded-[1.5rem] bg-white">
        <Line id="cart-address" label="ที่อยู่" max={300} hint="บ้านเลขที่ ซอย ถนน" value={place.address} onChange={(address) => set({ address })} />
        <Line id="cart-landmark" label="จุดสังเกต" max={120} hint="เช่น รั้วเขียว ตรงข้ามร้านซ่อมรถ" value={place.note} onChange={(note) => set({ note })} />
      </div>
      {pinning && <Suspense><PinPicker title="ปักหมุดที่ส่ง" confirm="ยืนยันจุดนี้" here spot={pin} shop={menu.online!.map.shop} onSave={(spot) => { move(spot, { from: 'map' }, latest.current.place); return Promise.resolve(null); }} onClose={() => setPinning(false)} /></Suspense>}
    </section>
  );
}

/** ชื่อสถานที่ใกล้หมุดที่สุด ให้ลูกค้ารู้ว่าหมุดถูกที่โดยไม่ต้องเปิดแผนที่ */
function useNear(pin: Spot | null): string | null {
  const [places, setPlaces] = useState<Known[]>([]);
  const wanted = pin !== null;
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    void import('../map/use-places').then(async (m) => { const { base, edits } = await m.loadPlaces(); return import('../domain/place').then((p) => p.mergePlaces(base, edits ?? [])); })
      .then((list) => { if (on) setPlaces(list); }, () => undefined); // ไม่มีชื่อก็ยังสั่งได้
    return () => { on = false; };
  }, [wanted]);
  if (!pin) return null;
  let best: string | null = null;
  let far = NEAR_M;
  for (const p of places) { const m = metersBetween(pin, p); if (m < far) { far = m; best = p.name; } }
  return best;
}

function Way({ id, icon, label, detail, on, busy, again, onClick }: { id?: string; /** เลือกแล้วแตะซ้ำเพื่อทำอะไร */ again?: string; icon: IconName; label: string; detail: ReactNode; on: boolean; busy?: boolean; onClick: () => void }) {
  return (
    <button id={id} type="button" aria-pressed={on} aria-busy={busy || undefined} onClick={onClick} className={`flex min-h-16 w-full items-center gap-3 rounded-[1.5rem] border bg-white px-3.5 py-2.5 text-left leading-snug active:bg-stone-100 ${on ? 'border-brand' : 'border-stone-300'}`}>
      <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full ${on ? 'bg-brand' : 'bg-panel'}`}><Icon name={icon} className={`size-5 ${busy ? 'motion-safe:animate-pulse' : ''}`} /></span>
      <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span>{' '}<span className="block truncate text-sm text-stone-600">{detail}</span></span>
      {on && !busy && (again ? <span className="shrink-0 rounded-[1rem] bg-panel px-3 py-2 text-sm font-medium">{again}</span> : <Icon name="check" className="size-5 shrink-0" />)}
    </button>
  );
}

const Line = ({ id, label, hint, max, value, onChange }: { id: string; label: string; hint: string; max: number; value: string; onChange: (v: string) => void }) => (
  <label className="block px-4 py-2.5 has-focus-visible:bg-orange-50"><span className="block text-sm font-semibold">{label}</span>
    <input id={id} className="min-h-8 w-full bg-transparent outline-none placeholder:text-stone-500" autoComplete="off" maxLength={max} placeholder={hint} value={value} onChange={(e) => onChange(e.target.value)} /></label>
);
