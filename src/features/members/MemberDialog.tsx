import { type FormEvent, useState } from 'react';
import { AuthError } from '../../backend';
import { type BillMember, parsePhone, type PointRules } from '../../domain/member';
import { Dialog } from '../../ui/Dialog';
import { lookUp } from './lookup';
import { MemberCard } from './parts';

export const CONSENT = 'บอกลูกค้าก่อนสมัคร: ร้านเก็บเบอร์และชื่อเล่นไว้สะสมแต้มและดูประวัติซื้อเท่านั้น ขอลบได้ทุกเมื่อ';
type Found = { phone: string; kind: 'known'; member: BillMember } | { phone: string; kind: 'new' | 'offline' | 'login' };

/** พิมพ์เบอร์ครั้งเดียว ใช้ได้ทั้งสมาชิกเดิมและสมัครใหม่ */
export function MemberDialog({ rules, onPick, onClose }: { rules: PointRules; onPick: (m: BillMember) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const phone = parsePhone(text);
  const result = found?.phone === phone ? found : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!phone || busy) return;
    if (result) return onPick(result.kind === 'known' ? result.member : { phone, name: name.trim(), balance: result.kind === 'new' ? 0 : null });
    setBusy(true);
    try {
      const member = await lookUp(phone);
      setFound(member ? { phone, kind: 'known', member } : { phone, kind: 'new' });
    } catch (err) {
      setFound({ phone, kind: err instanceof AuthError ? 'login' : 'offline' });
    } finally {
      setBusy(false);
    }
  };
  const action = !result ? (busy ? 'กำลังค้นหา…' : 'ค้นหา') : result.kind === 'known' ? 'ใช้สมาชิกนี้' : result.kind === 'new' ? 'สมัครและใช้ในบิลนี้' : 'สะสมแต้มให้เบอร์นี้';
  return (
    <Dialog title="สมาชิก" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block"><span className="mb-1 block font-semibold">เบอร์โทรลูกค้า</span>
          <input className="field min-h-16 text-center text-3xl font-semibold tracking-wider tabular-nums" type="tel" inputMode="tel" autoComplete="off" data-autofocus maxLength={16} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {result?.kind === 'known' && (
          <div role="status"><MemberCard member={{ ...result.member, balance: result.member.balance ?? 0 }} rules={rules} /></div>
        )}
        {result?.kind === 'new' && <p role="status" className="text-lg font-bold">เบอร์นี้ยังไม่เป็นสมาชิก</p>}
        {(result?.kind === 'offline' || result?.kind === 'login') && (
          <p role="status" className="rounded-2xl bg-amber-100 p-3 font-semibold">{result.kind === 'login' ? 'ล็อกอินหมดอายุ' : 'ไม่มีเน็ต'} เช็กสมาชิกไม่ได้ แต่ยังสะสมแต้มได้ แต้มจะเข้าเมื่อส่งบิลแล้ว</p>
        )}
        {result && result.kind !== 'known' && (
          <>
            <label className="block"><span className="mb-1 block font-semibold">ชื่อเล่น <span className="font-normal text-stone-600">{result.kind === 'new' ? 'ไม่ใส่ก็ได้' : 'ใส่เมื่อเป็นลูกค้าใหม่'}</span></span>
              <input className="field text-lg" autoComplete="off" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <p className="rounded-2xl bg-brand-soft p-3 text-sm">{CONSENT}</p>
          </>
        )}
        <button className="btn-main min-h-14 w-full text-lg" disabled={!phone || busy}>{action}</button>
      </form>
    </Dialog>
  );
}
