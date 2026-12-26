import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Spot } from '../domain/delivery';
import type { LineCustomer } from '../domain/line';
import { metersBetween } from '../domain/route';
import type { ShopMenu } from '../domain/table-order';
import { type Fix, watchBest } from '../map/gps';
import { Icon } from '../ui/Icon';
import { Pill } from './ui';

const PinPicker = lazy(() => import('../map/PinPicker').then((m) => ({ default: m.PinPicker })));
const PinPreview = lazy(() => import('../map/PinPreview').then((m) => ({ default: m.PinPreview })));

export type Place = { address: string; pin: Spot | null; note: string };
/** คลาดเกินนี้ใช้เป็นหมุดไม่ได้ */
const ROUGH_M = 100;
/** ไกลจากหมุดเดิมเกินนี้คือคนละบ้าน ที่อยู่เดิมใช้ไม่ได้แล้ว */
const MOVED_M = 150;

/** ที่ส่ง เริ่มจากตำแหน่งปัจจุบัน แล้วค่อยเติมบ้านเลขที่กับจุดสังเกต */
export function DeliveryPlace({ place, set, menu, me }: { place: Place; set: (c: Partial<Place>) => void; menu: ShopMenu; me: LineCustomer | null }) {
  const { pin } = place;
  const [pinning, setPinning] = useState(false);
  const [finding, setFinding] = useState(false);
  const [here, setHere] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ place, set });
  useEffect(() => { latest.current = { place, set }; });

  const halt = useCallback(() => { stop.current?.(); stop.current = null; setFinding(false); }, []);
  const locate = useCallback(() => {
    halt();
    if (!('geolocation' in navigator)) return setMessage('เครื่องนี้หาตำแหน่งไม่ได้ ปักหมุดบนแผนที่แทนได้เลย');
    setMessage(null);
    setFinding(true);
    const before = latest.current.place;
    let last: Fix | null = null;
    stop.current = watchBest(navigator.geolocation, (f) => { last = f; }, (end) => {
      stop.current = null;
      setFinding(false);
      if (end === 'denied') return setMessage('ยังไม่ได้อนุญาตให้ใช้ตำแหน่ง ปักหมุดบนแผนที่แทนได้เลย');
      if (!last || last.accuracy > ROUGH_M) return setMessage('หาตำแหน่งไม่เจอ ปักหมุดบนแผนที่แทนได้เลย');
      const spot = { lat: last.lat, lng: last.lng };
      const { place: now, set: save } = latest.current;
      const moved = now.pin && metersBetween(now.pin, spot) > MOVED_M;
      // ที่พิมพ์ระหว่างรอตำแหน่งเป็นของที่ใหม่ ต้องไม่หาย
      save({ pin: spot, ...(moved && now.address === before.address && { address: '' }), ...(moved && now.note === before.note && { note: '' }) });
      setHere(true);
      if (last.accuracy > 20) setMessage('แตะแผนที่เพื่อเลื่อนหมุดให้ตรงบ้าน');
    });
  }, [halt]);
  // ยังไม่เคยบอกที่ส่ง หาตำแหน่งให้เลย
  const [auto] = useState(!pin && !place.address);
  useEffect(() => {
    const timer = auto ? setTimeout(locate) : undefined;
    return () => { clearTimeout(timer); stop.current?.(); stop.current = null; };
  }, [auto, locate]);

  const use = (p: Place) => { halt(); setHere(false); setMessage(null); set(p); };
  const chip = 'chip min-h-11 shrink-0 bg-white';
  return (
    <section aria-label="ที่จัดส่ง" className="space-y-2">
      <h2 className="px-0.5 text-lg font-semibold">ส่งที่ไหน</h2>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        <button type="button" className={`${chip} inline-flex items-center gap-1.5`} aria-pressed={here} disabled={finding} onClick={locate}><Icon name="locate" className="size-5" />{finding ? 'กำลังหาตำแหน่ง…' : 'ตำแหน่งปัจจุบัน'}</button>
        {me?.addresses.map((a) => <button key={a.id} type="button" className={chip} aria-pressed={!here && place.address === a.text} onClick={() => use({ address: a.text, pin: a.pin, note: a.note })}>{a.label}</button>)}
      </div>
      <div className="overflow-hidden rounded-[1.5rem] bg-white">
        {pin ? (
          <div className="relative h-40">
            <Suspense><PinPreview spot={pin} /></Suspense>
            <button id="cart-pin" type="button" aria-label="เลื่อนหมุดที่ส่ง" className="absolute inset-0 flex items-start justify-end rounded-t-[1.5rem] p-2.5 -outline-offset-4" onClick={() => { halt(); setPinning(true); }}><span aria-hidden className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-semibold shadow-md"><Icon name="edit" className="size-4" />เลื่อนหมุด</span></button>
          </div>
        ) : (
          <button id="cart-pin" type="button" className="flex min-h-16 w-full items-center gap-3 bg-butter px-4 text-left -outline-offset-4" onClick={() => { halt(); setPinning(true); }}><Icon name="navigate" /><span className="flex-1 font-semibold">ปักหมุดที่ส่งบนแผนที่</span>{menu.online!.byKm && <Pill>ใช้คิดค่าส่ง</Pill>}</button>
        )}
        <div className="divide-y divide-stone-200 px-4">
          <Line id="cart-address" label="ที่อยู่" max={300} hint="บ้านเลขที่ ซอย ถนน" value={place.address} onChange={(address) => set({ address })} />
          <Line id="cart-landmark" label="จุดสังเกต" max={120} hint="เช่น รั้วเขียว ตรงข้ามร้านซ่อมรถ" value={place.note} onChange={(note) => set({ note })} />
        </div>
      </div>
      {message && <p role="status" className="px-1 text-sm font-semibold text-amber-900">{message}</p>}
      {pinning && <Suspense><PinPicker title="ปักหมุดที่ส่ง" confirm="ยืนยันจุดนี้" here spot={pin} shop={menu.online!.map.shop} onSave={(spot) => { set({ pin: spot }); setMessage(null); return Promise.resolve(null); }} onClose={() => setPinning(false)} /></Suspense>}
    </section>
  );
}

const Line = ({ id, label, hint, max, value, onChange }: { id: string; label: string; hint: string; max: number; value: string; onChange: (v: string) => void }) => (
  <label className="-mx-4 block px-4 py-2.5 last:rounded-b-[1.5rem] has-focus-visible:bg-orange-50"><span className="block text-sm font-semibold">{label}</span>
    <input id={id} className="min-h-8 w-full bg-transparent outline-none placeholder:text-stone-500" autoComplete="off" maxLength={max} placeholder={hint} value={value} onChange={(e) => onChange(e.target.value)} /></label>
);
