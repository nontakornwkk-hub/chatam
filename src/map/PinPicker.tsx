import { useCallback, useEffect, useRef, useState } from 'react';
import type { Spot } from '../domain/delivery';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { type Fix, pixelsOf, watchBest } from './gps';
import { PinSearch } from './PinSearch';
import { lngLat, type MapView, pinElement, useMap } from './use-map';
import { usePlaceLayer, usePlaces } from './use-places';

const THAILAND = { center: { lat: 13.2, lng: 101 }, zoom: 5 };
/** ต้องเห็นระดับซอยจึงยืนยันได้ */
const MIN_ZOOM = 17;
const CLOSE_ZOOM = 18;
/** คลาดเกินนี้ใช้เป็นหมุดเลยไม่ได้ ต้องเลื่อนเองก่อน */
const ROUGH_M = 100;
/** แม่นเท่านี้ยืนยันได้เลย ไม่ต้องรอหาต่อ */
const ENOUGH_M = 30;
export const HINT_MAX = 120;

type Props = {
  title: string; spot: Spot | null; shop: Spot | null; confirm: string;
  /** คนที่เปิดอยู่ที่จุดนั้นเอง จึงหาตำแหน่งให้ทันที */ here?: boolean;
  /** มีช่องจุดสังเกต noted คือเคยพิมพ์ไว้แล้ว */ hint?: { noted: boolean };
  /** คืนข้อความเมื่อไม่สำเร็จ */ onSave: (spot: Spot, hint: string) => Promise<string | null>; onRemove?: () => Promise<string | null>; onClose: () => void;
};

/** หมุดอยู่กลางจอเสมอ เลื่อนแผนที่ให้หมุดตรงจุด ง่ายกว่าลากหมุดด้วยนิ้ว */
export function PinPicker({ title, spot, shop, confirm, here, hint, onSave, onRemove, onClose }: Props) {
  const { ref, map, failed } = useMap({ ...(spot ? { center: spot, zoom: CLOSE_ZOOM } : shop ? { center: shop, zoom: 13 } : THAILAND), places: 'clear' });
  const { places } = usePlaces();
  usePlaceLayer(map, places);
  const [placed, setPlaced] = useState(spot !== null);
  const [near, setNear] = useState(spot !== null);
  const [finding, setFinding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [text, setText] = useState('');
  const watch = useRef<(() => void) | null>(null);
  useCircle(map, fix);

  const halt = useCallback(() => { watch.current?.(); watch.current = null; setFinding(false); }, []);
  const find = useCallback(() => {
    if (!map) return;
    halt();
    const other = 'ค้นชื่อสถานที่ใกล้บ้านหรือเลื่อนแผนที่เองได้เลย';
    if (!('geolocation' in navigator)) return setNote(`เครื่องนี้หาตำแหน่งไม่ได้ ${other}`);
    setNote(null);
    setFinding(true);
    let last: Fix | null = null;
    watch.current = watchBest(navigator.geolocation, (f) => {
      last = f;
      setFix(f);
      map.jumpTo({ center: lngLat(f), zoom: f.accuracy > ROUGH_M ? 16 : CLOSE_ZOOM });
      setPlaced(f.accuracy <= ROUGH_M);
    }, (end) => {
      watch.current = null;
      setFinding(false);
      const off = last && Math.round(last.accuracy);
      setNote(end === 'denied' ? `ยังไม่ได้อนุญาตให้ใช้ตำแหน่ง ${other}` : off === null ? `หาตำแหน่งไม่เจอ ${other}`
        : off > 20 ? `ตำแหน่งนี้อาจคลาดได้ราว ${off} เมตร เลื่อนให้ปลายหมุดตรงบ้าน` : 'เลื่อนอีกนิดได้ถ้ายังไม่ตรง');
    });
  }, [map, halt]);

  useEffect(() => {
    if (!map) return;
    // ซูมต้องไม่ทำให้หมุดขยับ
    for (const zoom of [map.scrollZoom, map.touchZoomRotate]) { zoom.disable(); zoom.enable({ around: 'center' }); }
    map.doubleClickZoom.disable();
    const listeners = [
      map.on('dragstart', () => { halt(); setNote(null); setPlaced(true); }), // เลื่อนเองแล้ว GPS ต้องไม่ดึงหมุดกลับ
      map.on('zoom', () => setNear(map.getZoom() >= MIN_ZOOM)),
    ];
    return () => listeners.forEach((l) => l.unsubscribe());
  }, [map, halt]);
  const [auto] = useState(here && !spot);
  useEffect(() => {
    if (!map) return;
    const timer = auto ? setTimeout(find) : undefined;
    return () => { clearTimeout(timer); watch.current?.(); watch.current = null; };
  }, [map, auto, find]);

  const goTo = (to: Spot & { name: string }) => {
    halt();
    map!.jumpTo({ center: lngLat(to), zoom: CLOSE_ZOOM });
    setPlaced(true);
    setNote(`อยู่ที่ ${to.name} เลื่อนต่อให้ปลายหมุดตรงจุดส่ง`);
  };
  const run = async (work: () => Promise<string | null>) => {
    halt();
    setSaving(true);
    const problem = await work();
    setSaving(false);
    if (problem) setNote(problem); else onClose();
  };
  const save = () => {
    const { lat, lng } = map!.getCenter();
    void run(() => onSave({ lat, lng }, text.trim()));
  };
  const ready = placed && near && (!finding || (fix !== null && fix.accuracy <= ENOUGH_M));
  const status = finding ? (fix ? `${ready ? 'ยืนยันได้เลย หรือรอให้แม่นขึ้น' : 'กำลังหาให้แม่นขึ้น'} (คลาดราว ${Math.round(fix.accuracy)} เมตร)` : 'กำลังหาตำแหน่งของคุณ…')
    : placed && !near ? 'ซูมเข้าอีกให้เห็นตัวบ้าน' : note ?? (ready ? 'ให้ปลายหมุดตรงจุดที่จอดส่ง' : 'เลื่อนแผนที่ให้หมุดตรงจุด');

  return (
    <Dialog full title={title} onClose={onClose}>
      <div className="mx-auto flex h-full max-w-3xl flex-col gap-3">
        <div className="flex items-center justify-between gap-3 pl-2"><h2 className="text-xl font-bold">{title}</h2><button type="button" className="btn-soft" onClick={onClose}>ปิด</button></div>
        {failed ? <p role="alert" className="card grid flex-1 place-items-center p-6 text-center text-lg font-semibold">เปิดแผนที่ไม่ได้ เช็กเน็ตแล้วลองอีกครั้ง</p> : (
          <>
            {map && places.length > 0 && <PinSearch places={places} shop={shop} onPick={goTo} />}
            <div className="relative min-h-40 flex-1 overflow-hidden rounded-[1.75rem] bg-panel">
              <div ref={ref} className="size-full" />
              {map ? <HomePin className="absolute top-1/2 left-1/2" /> : <p role="status" className="absolute inset-0 grid place-items-center text-stone-600">กำลังเปิดแผนที่…</p>}
              {map && <button type="button" className="btn-soft absolute top-3 left-1/2 -translate-x-1/2 whitespace-nowrap shadow-md" disabled={finding || saving} onClick={find}><Icon name="locate" className="size-5" />{finding ? 'กำลังหาตำแหน่ง…' : 'ใช้ตำแหน่งปัจจุบัน'}</button>}
              {placed && !near && !finding && <button type="button" className="btn-dark absolute bottom-10 left-1/2 -translate-x-1/2 shadow-md" onClick={() => map!.easeTo({ zoom: CLOSE_ZOOM })}><Icon name="plus" className="size-5" />ซูมเข้า</button>}
            </div>
            <div className="space-y-2 pb-[env(safe-area-inset-bottom)]">
              <p role="status" className="min-h-6 text-center font-semibold">{status}</p>
              {hint && <label className="block"><span className="mb-1 block pl-2 text-sm font-semibold">บ้านเลขที่ หรือจุดสังเกต (ไม่ใส่ก็ได้)</span>
                <input className="field" maxLength={HINT_MAX} autoComplete="off" placeholder={hint.noted ? 'มีอยู่แล้ว พิมพ์ใหม่ถ้าจะเปลี่ยน' : 'เช่น 32/1 รั้วเขียว ตรงข้ามร้านซ่อมรถ'} value={text} onChange={(e) => setText(e.target.value)} /></label>}
              <div className="flex gap-2">
                {onRemove && spot && <button type="button" className="btn-soft min-h-14 text-red-700" disabled={saving} onClick={() => void run(onRemove)}>ลบหมุด</button>}
                <button type="button" className="btn-main min-h-14 flex-1 text-lg" disabled={!map || !ready || saving} onClick={save}>{saving ? 'กำลังบันทึก…' : confirm}</button>
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

/** จุดฟ้าคือตำแหน่งจาก GPS วงคือระยะที่อาจคลาด */
function useCircle(map: MapView | null, fix: Fix | null) {
  useEffect(() => {
    if (!map || !fix) return;
    const spot = document.createElement('div');
    spot.style.pointerEvents = 'none';
    spot.setAttribute('aria-hidden', 'true');
    const add = (className: string) => spot.appendChild(Object.assign(document.createElement('div'), { className: `absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${className}` }));
    const ring = add('border border-blue-500 bg-blue-500/15');
    add('size-4 border-2 border-white bg-blue-600 shadow');
    const size = () => { ring.style.width = ring.style.height = `${2 * pixelsOf(fix.accuracy, fix.lat, map.getZoom())}px`; };
    size();
    const marker = pinElement(map, spot, fix);
    const l = map.on('zoom', size);
    return () => { l.unsubscribe(); marker.remove(); };
  }, [map, fix]);
}

/** ปลายหมุดอยู่ตรงพิกัดพอดี */
export function HomePin({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 40 52" className={`pointer-events-none h-13 w-10 -translate-x-1/2 -translate-y-full drop-shadow-md ${className}`}>
      <path d="M20 51C8 36 2 28 2 19a18 18 0 0 1 36 0c0 9-6 17-18 32z" fill="#111" stroke="#fff" strokeWidth="2.5" /><circle cx="20" cy="19" r="6.5" fill="#fff" />
    </svg>
  );
}
