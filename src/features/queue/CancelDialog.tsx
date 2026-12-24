import { type FormEvent, useState } from 'react';
import { formatBaht } from '../../domain/money';
import type { Order } from '../../domain/order';
import { Dialog } from '../../ui/Dialog';
import { cancelOrder } from './actions';

const OTHER = 'อื่น ๆ';
const REASONS = ['ลูกค้าเปลี่ยนใจ', 'ของหมด', 'กดผิด', OTHER];

export function CancelDialog({ order, onClose, onCancelled }: { order: Order; onClose: () => void; onCancelled?: () => void }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [text, setText] = useState('');
  const reason = (choice === OTHER ? text : (choice ?? '')).trim();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reason) return;
    await cancelOrder(order, reason);
    onClose();
    onCancelled?.();
  };
  return (
    <Dialog title={`ยกเลิกคิว ${order.queueNo}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="rounded-xl bg-amber-100 p-3 text-lg font-semibold">
          คืนเงินลูกค้า {formatBaht(order.total)} บาท{order.payMethod === 'promptpay' && ' ต้องโอนคืนในแอปธนาคารเอง ระบบบันทึกยอดให้เท่านั้น'}
        </p>
        {order.member && <p>แต้มของสมาชิกจะกลับไปเท่าก่อนซื้อบิลนี้</p>}
        <fieldset className="grid grid-cols-2 gap-2"><legend className="mb-2 font-semibold">ยกเลิกเพราะอะไร</legend>
          {REASONS.map((r) => (
            <label key={r} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border border-stone-300 bg-white px-3 has-checked:border-brand has-checked:bg-brand-soft">
              <input type="radio" className="accent-ink" name="reason" checked={choice === r} onChange={() => setChoice(r)} />{r}
            </label>
          ))}
        </fieldset>
        {choice === OTHER && (
          <label className="block"><span className="mb-1 block font-semibold">เหตุผล</span><input className="field" value={text} maxLength={200} autoFocus onChange={(e) => setText(e.target.value)} /></label>
        )}
        <button className="btn-danger w-full" disabled={!reason}>ยืนยันยกเลิกบิล</button>
      </form>
    </Dialog>
  );
}
