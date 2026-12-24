import { lazy, Suspense } from 'react';
import type { Spot } from '../../domain/delivery';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { useMe } from './use-me';

const RoundMap = lazy(() => import('../../map/RoundMap').then((m) => ({ default: m.RoundMap })));
const NONE: never[] = [];

/** แผนที่ตอนยังไม่มีออเดอร์ให้ส่ง เห็นร้านกับตัวเอง และบอกขั้นต่อไป */
export function EmptyMap({ shop, onSetShop, onSell, onClose }: { shop: Spot | null; onSetShop: () => void; onSell: () => void; onClose: () => void }) {
  const { me } = useMe(true);
  return (
    <Dialog full bleed title="แผนที่ส่งของ" onClose={onClose}>
      <div className="flex h-full flex-col md:flex-row">
        <div className="relative min-h-0 flex-1">
          <Suspense><RoundMap shop={shop} me={me} stops={NONE} nextId={null} paths={NONE} frame={[me, shop].filter((s) => s !== null)} heading={null} turn={null} /></Suspense>
          <button className="btn-soft absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 px-3 shadow-md" aria-label="ปิดแผนที่" onClick={onClose}><Icon name="close" className="size-5" /></button>
        </div>
        <section aria-label="งานส่ง" className="relative z-10 -mt-6 shrink-0 space-y-3 rounded-t-[2rem] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgb(0_0_0/0.14)] md:side-width md:mt-0 md:rounded-none">
          <h2 className="text-2xl font-bold">ยังไม่มีออเดอร์ให้ส่ง</h2>
          <p className="text-stone-600">คีย์บิลในหน้าขายแล้วเลือก “จัดส่ง” บ้านลูกค้าจะขึ้นเป็นจุดเรียงเลข พร้อมเส้นทาง</p>
          {!shop && <button className="btn-main min-h-14 w-full text-lg" onClick={onSetShop}>ตั้งตำแหน่งร้าน</button>}
          <button className={`${shop ? 'btn-main' : 'btn-soft'} min-h-14 w-full text-lg`} onClick={onSell}>ไปหน้าขาย</button>
        </section>
      </div>
    </Dialog>
  );
}
