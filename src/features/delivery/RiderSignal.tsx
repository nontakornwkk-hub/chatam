import { useNow } from '../../ui/use-now';
import { clock } from './StopCard';
import { useRider } from './use-rider';

const OLD_MS = 90_000;
/** เตือนเฉพาะตอนลูกค้าไม่เห็นคนส่งบนแผนที่ */
export function RiderSignal() {
  const rider = useRider();
  const now = useNow().getTime();
  if (!rider || (rider.at !== null && now - Date.parse(rider.at) < OLD_MS)) return null;
  return (
    <p role="status" className="rounded-2xl bg-butter px-3 py-2 text-sm font-semibold">
      {rider.at ? `ลูกค้าเห็นตำแหน่งล่าสุดเมื่อ ${clock(rider.at)} เปิดหน้าคนส่งบนมือถือเพื่อส่งต่อ` : 'เปิดหน้าคนส่งบนมือถือ ลูกค้าจึงจะเห็นตำแหน่งคุณ'}
    </p>
  );
}
