import { formatBaht } from '../../domain/money';
import type { Order } from '../../domain/order';
import { Dialog } from '../../ui/Dialog';
import { ReasonForm } from '../../ui/ReasonForm';
import { cancelOrder } from './actions';

export function CancelDialog({ order, onClose, onCancelled }: { order: Order; onClose: () => void; onCancelled?: () => void }) {
  const cancel = async (reason: string) => {
    await cancelOrder(order, reason);
    onClose();
    onCancelled?.();
  };
  return (
    <Dialog title={`ยกเลิกคิว ${order.queueNo}`} onClose={onClose}>
      <ReasonForm legend="ยกเลิกเพราะอะไร" reasons={['ลูกค้าเปลี่ยนใจ', 'ของหมด', 'กดผิด']} submit="ยืนยันยกเลิกบิล" onSubmit={(r) => void cancel(r)}>
        <p className="rounded-xl bg-amber-100 p-3 text-lg font-semibold">
          {order.unpaid ? 'บิลนี้ยังไม่ได้รับเงิน ไม่ต้องคืนเงิน' : <>คืนเงินลูกค้า {formatBaht(order.total)} บาท{order.payMethod === 'promptpay' && ' ต้องโอนคืนในแอปธนาคารเอง ระบบบันทึกยอดให้เท่านั้น'}</>}
        </p>
        {order.member && <p>แต้มของสมาชิกจะกลับไปเท่าก่อนซื้อบิลนี้</p>}
      </ReasonForm>
    </Dialog>
  );
}
