import { lazy, Suspense, useState } from 'react';
import type { Spot, Stop } from '../../domain/delivery';
import { useCatalog } from '../../local/catalog';
import { hasMap } from '../../map/google';
import { Icon } from '../../ui/Icon';
import { setPin } from './actions';

const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));

/** ปักหรือแก้หมุดแทนลูกค้า ไม่แสดงถ้ายังไม่ได้ตั้งค่าแผนที่ */
export function PinButton({ stop, name }: { stop: Stop; name: string }) {
  const map = useCatalog()?.settings.map;
  const [open, setOpen] = useState(false);
  const spot = stop.delivery.pin ?? null;
  if (!hasMap(map?.key)) return null;
  const save = (next: Spot | null) => setPin(stop.id, next);
  return (
    <>
      <button className="btn-soft basis-[45%] grow px-2 whitespace-nowrap" aria-label={`${spot ? 'แก้หมุด' : 'ปักหมุด'} ${name}`} onClick={() => setOpen(true)}><Icon name={spot ? 'check' : 'locate'} className="size-5" />{spot ? 'แก้หมุด' : 'ปักหมุด'}</button>
      {open && <Suspense><PinPicker title={`หมุดบ้าน ${name}`} confirm="บันทึกหมุด" mapKey={map?.key ?? ''} spot={spot} shop={map?.shop ?? null} onSave={save} onRemove={() => save(null)} onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}
