import { useEffect, useState } from 'react';
import { getBackend, RejectedError } from '../../backend';
import type { LineClaim } from '../../domain/line';
import { formatPhone, memberName } from '../../domain/member';
import { Avatar } from './parts';

/** ลูกค้าที่ล็อกอินด้วย LINE แล้วใส่เบอร์ของสมาชิกเดิม เจ้าของต้องแน่ใจว่าเป็นคนเดียวกัน */
export function LineClaims({ version, onDone }: { version: number; onDone: () => void }) {
  const [claims, setClaims] = useState<LineClaim[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    getBackend().call<LineClaim[]>('line_claims').then((c) => { if (!stale) setClaims(c); }, () => {});
    return () => { stale = true; };
  }, [version]);
  const answer = async (c: LineClaim, accept: boolean) => {
    setBusy(true);
    setError(null);
    try { await getBackend().call('answer_claim', { userId: c.userId, phone: c.phone, accept }); } catch (e) {
      setError(e instanceof RejectedError ? 'ลูกค้าเปลี่ยนเบอร์หรือยกเลิกไปแล้ว' : 'บันทึกไม่สำเร็จ ต้องต่ออินเทอร์เน็ตก่อน');
    }
    setBusy(false);
    onDone();
  };
  if (claims.length === 0 && !error) return null;
  return (
    <section aria-label="รอยืนยัน LINE" className="max-h-[45%] shrink-0 space-y-3 overflow-y-auto rounded-[1.75rem] bg-butter p-4">
      <h2 className="font-semibold">ขอผูก LINE กับสมาชิกเดิม</h2>
      {error && <p role="alert" className="font-semibold text-red-900">{error}</p>}
      {claims.map((c) => (
        <div key={c.userId} className="space-y-3 rounded-2xl bg-white p-3">
          <div className="flex items-center gap-3">
            <Avatar name={c.name} picture={c.picture} className="size-14 bg-brand-tint text-2xl" />
            <p className="min-w-0"><span className="block truncate font-semibold">LINE: {c.name}</span><span className="block text-sm text-stone-700">ใช่ {memberName({ name: c.memberName, phone: c.phone })} {formatPhone(c.phone)} ไหม</span></p>
          </div>
          <div className="flex gap-2">
            <button className="btn-soft flex-1" disabled={busy} onClick={() => void answer(c, false)}>ไม่ใช่</button>
            <button className="btn-main flex-1" disabled={busy} onClick={() => void answer(c, true)}>ใช่ ผูกเลย</button>
          </div>
        </div>
      ))}
    </section>
  );
}
