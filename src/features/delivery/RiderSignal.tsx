import { useNow } from '../../ui/use-now';
import { clock } from './StopCard';
import { useRider } from './use-rider';

const OLD_MS = 90_000;
/** บอกที่หน้าจัดส่งว่าลูกค้าเห็นคนส่งบนแผนที่อยู่หรือไม่ */
export function RiderSignal() {
  const rider = useRider();
  const now = useNow().getTime();
  if (!rider) return null;
  const live = rider.at !== null && now - Date.parse(rider.at) < OLD_MS;
  return (
    <p role="status" className={`rounded-2xl px-3 py-2 text-sm font-semibold ${live ? 'bg-mint' : 'bg-butter'}`}>
      {live ? 'ลูกค้าเห็นตำแหน่งคุณบนแผนที่' : rider.at ? `ลูกค้าเห็นตำแหน่งล่าสุดเมื่อ ${clock(rider.at)} เปิดหน้าคนส่งบนมือถือเพื่อส่งต่อ` : 'เปิดหน้าคนส่งบนมือถือ ลูกค้าจึงจะเห็นตำแหน่งคุณ'}
    </p>
  );
}
