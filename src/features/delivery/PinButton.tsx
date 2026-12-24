import { lazy, Suspense, useState } from 'react';
import type { Spot, Stop } from '../../domain/delivery';
import { useCatalog } from '../../local/catalog';
import { Icon } from '../../ui/Icon';
import { setPin } from './actions';

const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));

/** ปักหรือแก้หมุดแทนลูกค้า */
export function PinDialog({ stop, name, onClose }: { stop: Stop; name: string; onClose: () => void }) {
  const shop = useCatalog()?.settings.map?.shop ?? null;
  const save = (next: Spot | null) => setPin(stop.id, next);
  return <Suspense><PinPicker title={`หมุดบ้าน ${name}`} confirm="บันทึกหมุด" spot={stop.delivery.pin ?? null} shop={shop} onSave={save} onRemove={() => save(null)} onClose={onClose} /></Suspense>;
}

export function PinButton({ stop, name }: { stop: Stop; name: string }) {
  const [open, setOpen] = useState(false);
  const label = stop.delivery.pin ? 'แก้หมุด' : 'ปักหมุด';
  return (
    <>
      <button className="btn-soft px-3 whitespace-nowrap" aria-label={`${label} ${name}`} onClick={() => setOpen(true)}><Icon name="locate" className="size-5" />{label}</button>
      {open && <PinDialog stop={stop} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}
