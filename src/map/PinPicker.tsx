import { useEffect, useState } from 'react';
import type { Spot } from '../domain/delivery';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { lngLat, useMap } from './use-map';
import { usePlaceLayer, usePlaces } from './use-places';

const THAILAND = { center: { lat: 13.2, lng: 101 }, zoom: 5 };
/** ซูมไกลกว่านี้หมุดคลาดได้หลายร้อยเมตร */
const MIN_ZOOM = 15;

type Props = {
  title: string; spot: Spot | null; shop: Spot | null; confirm: string;
  /** คืนข้อความเมื่อไม่สำเร็จ */ onSave: (spot: Spot) => Promise<string | null>; onRemove?: () => Promise<string | null>; onClose: () => void;
};

/** หมุดอยู่กลางจอเสมอ เลื่อนแผนที่ให้หมุดตรงจุด ง่ายกว่าลากหมุดด้วยนิ้ว */
export function PinPicker({ title, spot, shop, confirm, onSave, onRemove, onClose }: Props) {
  const { ref, map, failed } = useMap({ ...(spot ? { center: spot, zoom: 17 } : shop ? { center: shop, zoom: 13 } : THAILAND), places: 'clear' });
  usePlaceLayer(map, usePlaces().places);
  const [placed, setPlaced] = useState(spot !== null);
  const [near, setNear] = useState(spot !== null);
  const [busy, setBusy] = useState<'find' | 'save' | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!map) return;
    const listeners = [
      map.on('dragstart', () => setPlaced(true)),
      map.on('zoom', () => setNear(map.getZoom() >= MIN_ZOOM)),
    ];
    return () => listeners.forEach((l) => l.unsubscribe());
  }, [map]);

  const find = () => {
    setBusy('find');
    setNote(null);
    const fail = (text: string) => { setBusy(null); setNote(text); };
    if (!('geolocation' in navigator)) return fail('เครื่องนี้หาตำแหน่งไม่ได้ เลื่อนแผนที่เองได้เลย');
    navigator.geolocation.getCurrentPosition(({ coords: c }) => {
      map!.jumpTo({ center: lngLat({ lat: c.latitude, lng: c.longitude }), zoom: 17 });
      setPlaced(true);
      setBusy(null);
      setNote(c.accuracy > 50 ? `ตำแหน่งนี้อาจคลาดได้ราว ${Math.round(c.accuracy)} เมตร เลื่อนให้ตรงก่อนยืนยัน` : 'เลื่อนอีกนิดได้ถ้ายังไม่ตรง');
    }, (e) => fail(e.code === e.PERMISSION_DENIED ? 'ยังไม่ได้อนุญาตให้ใช้ตำแหน่ง เลื่อนแผนที่เองได้เลย' : 'หาตำแหน่งไม่เจอ เลื่อนแผนที่เองได้เลย'),
    { enableHighAccuracy: true, timeout: 15_000 });
  };
  const run = async (work: () => Promise<string | null>) => {
    setBusy('save');
    const problem = await work();
    setBusy(null);
    if (problem) setNote(problem); else onClose();
  };
  const save = () => {
    const { lat, lng } = map!.getCenter();
    void run(() => onSave({ lat, lng }));
  };
  const ready = placed && near;

  return (
    <Dialog full title={title} onClose={onClose}>
      <div className="mx-auto flex h-full max-w-3xl flex-col gap-3">
        <div className="flex items-center justify-between gap-3 pl-2"><h2 className="text-xl font-bold">{title}</h2><button type="button" className="btn-soft" onClick={onClose}>ปิด</button></div>
        {failed ? <p role="alert" className="card grid flex-1 place-items-center p-6 text-center text-lg font-semibold">เปิดแผนที่ไม่ได้ เช็กเน็ตแล้วลองอีกครั้ง</p> : (
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-[1.75rem] bg-panel">
            <div ref={ref} className="size-full" />
            {map ? <HomePin className="absolute top-1/2 left-1/2" /> : <p role="status" className="absolute inset-0 grid place-items-center text-stone-600">กำลังเปิดแผนที่…</p>}
          </div>
        )}
        {!failed && (
          <div className="space-y-2 pb-[env(safe-area-inset-bottom)]">
            <p role="status" className="min-h-6 text-center font-semibold">{note ?? (ready ? 'ให้ปลายหมุดตรงจุดที่จอดส่ง' : placed ? 'ซูมเข้าอีกให้เห็นตัวบ้าน' : 'เลื่อนแผนที่ให้หมุดตรงจุด')}</p>
            <button type="button" className="btn-soft w-full" disabled={!map || busy !== null} onClick={find}><Icon name="locate" className="size-5" />{busy === 'find' ? 'กำลังหาตำแหน่ง…' : 'ใช้ตำแหน่งปัจจุบัน'}</button>
            <div className="flex gap-2">
              {onRemove && spot && <button type="button" className="btn-soft min-h-14 text-red-700" disabled={busy !== null} onClick={() => void run(onRemove)}>ลบหมุด</button>}
              <button type="button" className="btn-main min-h-14 flex-1 text-lg" disabled={!map || !ready || busy !== null} onClick={save}>{busy === 'save' ? 'กำลังบันทึก…' : confirm}</button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** ปลายหมุดอยู่ตรงพิกัดพอดี */
export function HomePin({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 40 52" className={`pointer-events-none h-13 w-10 -translate-x-1/2 -translate-y-full drop-shadow-md ${className}`}>
      <path d="M20 51C8 36 2 28 2 19a18 18 0 0 1 36 0c0 9-6 17-18 32z" fill="#111" stroke="#fff" strokeWidth="2.5" /><circle cx="20" cy="19" r="6.5" fill="#fff" />
    </svg>
  );
}
