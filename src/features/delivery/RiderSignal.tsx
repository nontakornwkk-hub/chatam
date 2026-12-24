import type { RoundState } from '../../domain/delivery';
import { useNow } from '../../ui/use-now';
import { clock } from './StopCard';
import { isPhone, TRACCAR, useRider } from './use-rider';

const OLD_MS = 90_000;
/** บอกเจ้าของว่าลูกค้าเห็นจุดบนแผนที่อยู่หรือไม่ ไม่แสดงถ้าไม่เคยเชื่อมมือถือ */
export function RiderSignal({ state }: { state: Exclude<RoundState, 'open'> }) {
  const [rider] = useRider();
  const now = useNow().getTime();
  if (!rider?.seenAt) return null;
  const sending = now - Date.parse(rider.seenAt) < OLD_MS;
  if (state === 'back' && !sending) return null;
  const live = rider.at !== null && now - Date.parse(rider.at) < OLD_MS;
  return (
    <div role="status" className={`flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-sm font-semibold ${state === 'out' && live ? 'bg-mint' : 'bg-butter'}`}>
      <span>{state === 'back' ? 'มือถือยังส่งตำแหน่งอยู่ ปิดในแอปได้แล้ว' : live ? 'ลูกค้าเห็นตำแหน่งคุณบนแผนที่' : rider.at ? `สัญญาณขาดตั้งแต่ ${clock(rider.at)}` : 'ยังไม่ได้รับตำแหน่งจากมือถือ'}</span>
      {isPhone() && (state === 'back' || !live) && <a className="btn-soft shrink-0 px-3" href={`${TRACCAR}action/${state === 'back' ? 'stop' : 'start'}`}>{state === 'back' ? 'หยุดส่ง' : 'เริ่มส่ง'}</a>}
    </div>
  );
}
