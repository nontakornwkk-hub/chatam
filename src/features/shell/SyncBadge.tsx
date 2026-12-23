import { useState } from 'react';
import { getBackend } from '../../backend';
import { flush, retryFailed, useSyncState } from '../../local/sync';
import { Dialog } from '../../ui/Dialog';

const REASONS: Record<string, string> = {
  TOTAL_MISMATCH: 'ยอดรวมไม่ตรงกับรายการ',
  CASH_SHORT: 'เงินที่รับน้อยกว่ายอดรวม',
  ORDER_NOT_FOUND: 'ไม่พบบิลนี้ในระบบ อาจเพราะบิลตั้งต้นยังส่งไม่ผ่าน',
  INVALID: 'ข้อมูลไม่ครบหรือไม่ถูกต้อง',
};

export function SyncBadge() {
  const { online, needsLogin, pendingBills, failed, failedCodes } = useSyncState();
  const [open, setOpen] = useState(false);
  const pill = 'inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold';
  return (
    <div className="flex flex-wrap items-center gap-2">
      {online
        ? <span className={`${pill} gap-2 bg-white`}><span aria-hidden className="size-2.5 rounded-full bg-emerald-600" />ออนไลน์</span>
        : <span role="status" className={`${pill} bg-amber-300 text-amber-950`}>ไม่มีเน็ต</span>}
      {pendingBills > 0 && <span role="status" className={`${pill} bg-rail text-white`}>รอส่ง {pendingBills} บิล</span>}
      {failed > 0 && <button className={`${pill} min-h-12 bg-red-700 text-white`} onClick={() => setOpen(true)}>ส่งไม่ผ่าน {failed} รายการ</button>}
      {needsLogin && <button className={`${pill} min-h-12 bg-amber-300 text-amber-950`} onClick={() => getBackend().signIn()}>เข้าสู่ระบบอีกครั้ง</button>}
      {open && failed > 0 && (
        <Dialog title="ส่งไม่ผ่าน" onClose={() => setOpen(false)}>
          <p className="mb-2">มี {failed} รายการที่ระบบไม่รับ ข้อมูลยังอยู่ในเครื่องนี้และยังไม่รวมในยอดขาย</p>
          <ul className="mb-4 list-disc pl-6">{failedCodes.map((c) => <li key={c}>{REASONS[c] ?? c}</li>)}</ul>
          <button className="btn-main w-full" onClick={() => { setOpen(false); void retryFailed().then(() => flush(getBackend())); }}>ส่งอีกครั้ง</button>
        </Dialog>
      )}
    </div>
  );
}
