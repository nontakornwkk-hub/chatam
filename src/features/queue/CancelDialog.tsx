import { formatBaht } from '../../domain/money';
import { type Order, paidParts } from '../../domain/order';
import { Dialog } from '../../ui/Dialog';
import { ReasonForm } from '../../ui/ReasonForm';
import { cancelOrder } from './actions';

export function CancelDialog({ order, onClose, onCancelled }: { order: Order; onClose: () => void; onCancelled?: () => void }) {
  const cancel = async (reason: string) => {
    await cancelOrder(order, reason);
    onClose();
    onCancelled?.();
  };
  const { cash, promptpay, credit } = paidParts(order);
  const refund = order.unpaid ? 'บิลนี้ยังไม่ได้รับเงิน ไม่ต้องคืนเงิน'
    : credit > 0 ? `บิลนี้ติดหนี้ไว้ ระบบจะหักหนี้ออก ${formatBaht(credit)} บาท ถ้าลูกค้าจ่ายหนี้แล้ว ส่วนที่เกินจะหักจากหนี้ครั้งหน้า`
    : [`คืน${cash > 0 && promptpay > 0 ? 'เงินสด' : 'เงินลูกค้า'} ${formatBaht(cash || promptpay)} บาท`, cash > 0 && promptpay > 0 && `และอีก ${formatBaht(promptpay)} บาท`, promptpay > 0 && 'ต้องโอนคืนในแอปธนาคารเอง ระบบบันทึกยอดให้เท่านั้น'].filter(Boolean).join(' ');
  return (
    <Dialog title={`ยกเลิกคิว ${order.queueNo}`} onClose={onClose}>
      <ReasonForm legend="ยกเลิกเพราะอะไร" reasons={['ลูกค้าเปลี่ยนใจ', 'ของหมด', 'กดผิด']} submit="ยืนยันยกเลิกบิล" onSubmit={(r) => void cancel(r)}>
        <p className="rounded-xl bg-amber-100 p-3 text-lg font-semibold">
          {refund}
        </p>
        {order.member && <p>แต้มของสมาชิกจะกลับไปเท่าก่อนซื้อบิลนี้</p>}
      </ReasonForm>
    </Dialog>
  );
}
