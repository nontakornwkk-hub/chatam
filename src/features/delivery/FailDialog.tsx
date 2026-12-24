import type { Stop } from '../../domain/delivery';
import { Dialog } from '../../ui/Dialog';
import { ReasonForm } from '../../ui/ReasonForm';
import { setDelivery } from './actions';

export function FailDialog({ stop, onClose, onSaved }: { stop: Stop; onClose: () => void; onSaved?: () => void }) {
  return (
    <Dialog title={`ส่ง ${stop.queueNo} ไม่ได้`} onClose={onClose}>
      <ReasonForm legend="เพราะอะไร" reasons={['โทรไม่ติด', 'หาที่อยู่ไม่เจอ', 'ลูกค้าขอเลื่อน']} submit="บันทึกว่าส่งไม่ได้" onSubmit={(r) => { void setDelivery(stop.id, 'failed', r); onSaved?.(); onClose(); }} />
    </Dialog>
  );
}
