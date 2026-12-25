import { useEffect, useState } from 'react';
import { getBackend, RejectedError } from '../../backend';
import type { LineClaim } from '../../domain/line';
import { formatPhone, memberName } from '../../domain/member';
import { Icon } from '../../ui/Icon';
import { Avatar, LineAvatar } from './parts';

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
      <div><h2 className="text-lg font-semibold">ใช่คนเดียวกันไหม</h2><p className="text-sm text-stone-700">ลูกค้าขอผูก LINE กับสมาชิกเดิม ถามเจ้าตัวก่อนกดผูก</p></div>
      {error && <p role="alert" className="font-semibold text-red-900">{error}</p>}
      {claims.map((c) => (
        <div key={c.userId} className="space-y-3 rounded-2xl bg-white p-3">
          <div className="mx-auto grid max-w-sm grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center">
            <p className="min-w-0"><LineAvatar name={c.name} picture={c.picture} className="size-14 bg-brand-tint text-2xl" /><span className="mt-2 block truncate font-semibold">{c.name}</span><span className="block text-sm text-stone-600">บัญชี LINE</span></p>
            <Icon name="link" className="size-7 text-stone-500" />
            <p className="min-w-0"><Avatar name={c.memberName} className="mx-auto size-14 bg-panel text-2xl" /><span className="mt-2 block truncate font-semibold">{memberName({ name: c.memberName, phone: c.phone })}</span><span className="block text-sm text-stone-600 tabular-nums">{formatPhone(c.phone)}</span></p>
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
