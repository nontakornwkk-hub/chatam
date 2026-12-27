import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { getBackend } from '../../backend';
import type { Settings } from '../../domain/api';
import { cleanCode, CODE_MIN, codeProblem } from '../../domain/shop-code';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../menu/form-parts';
import { saveAndRefresh } from '../menu/save';
import { Card } from './parts';

type State = { set: boolean; devices: number };
/** มีผลทันทีที่กด ไม่รอปุ่มบันทึก */
export function ShopCode({ settings }: { settings: Settings }) {
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState<'code' | 'others' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const look = useCallback(() => getBackend().call<State>('shop_code').then(setState, () => {}), []);
  useEffect(() => { void look(); }, [look]);
  const leaveOthers = async () => {
    setBusy(true);
    const failed = await saveAndRefresh(() => getBackend().call('leave_others'));
    setBusy(false);
    setError(failed);
    if (failed) return;
    setOpen(null);
    setDone(true);
    void look();
  };
  return (
    <Card title="รหัสร้าน" detail="ใส่ครั้งเดียวต่อเครื่อง แล้วเครื่องนั้นเปิดเข้าร้านได้เลย">
      {state && <p className={`rounded-2xl p-4 ${state.set ? 'bg-mint' : 'bg-amber-100 text-amber-950'}`}><strong>{state.set ? 'ตั้งรหัสแล้ว' : 'ยังไม่ได้ตั้งรหัสร้าน'}</strong>{state.set && <><br />เข้าด้วยรหัสอยู่ {state.devices} เครื่อง</>}</p>}
      {done && <p role="status" aria-label="ผลการออกจากระบบ" className="rounded-2xl bg-white p-3 font-semibold">เครื่องอื่นออกจากระบบแล้ว</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${state?.set ? 'btn-soft' : 'btn-dark'} flex-1`} disabled={!state} onClick={() => { setDone(false); setOpen('code'); }}>{state?.set ? 'เปลี่ยนรหัสร้าน' : 'ตั้งรหัสร้าน'}</button>
        {state?.set && <button type="button" className="btn-soft flex-1 text-red-700" onClick={() => { setDone(false); setError(null); setOpen('others'); }}>ออกจากระบบเครื่องอื่นทั้งหมด</button>}
      </div>
      {open === 'code' && <CodeDialog settings={settings} changing={state?.set ?? false} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); void look(); }} />}
      {open === 'others' && (
        <Dialog title="ให้เครื่องอื่นออกจากระบบ?" onClose={() => setOpen(null)}>
          <p className="mb-4">ใช้เมื่อเครื่องหายหรือไม่ได้ใช้แล้ว เครื่องนี้ยังอยู่ในร้าน เครื่องอื่นต้องใส่รหัสร้านใหม่ ถ้ามีคนรู้รหัส ให้เปลี่ยนรหัสแทน</p>
          {error && <p role="alert" className="mb-4 rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-soft" onClick={() => setOpen(null)}>ยกเลิก</button>
            <button type="button" className="btn-danger" disabled={busy} onClick={() => void leaveOthers()}>ออกทุกเครื่องอื่น</button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}

const typed = (set: (v: string) => void) => (v: string) => set(v.replace(/\D/g, ''));
function CodeDialog({ settings, changing, onClose, onSaved }: { settings: Settings; changing: boolean; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const weak = codeProblem(code, [settings.delivery?.phone ?? '', settings.promptpayId]);
  const differs = cleanCode(code) !== cleanCode(again);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (weak || differs || busy) return;
    setBusy(true);
    const failed = await saveAndRefresh(() => getBackend().call('save_shop_code', { code }));
    setBusy(false);
    if (failed) setError(failed);
    else onSaved();
  };
  return (
    <Dialog title={changing ? 'เปลี่ยนรหัสร้าน' : 'ตั้งรหัสร้าน'} onClose={onClose}>
      <form noValidate onSubmit={(e) => void save(e)} className="space-y-4">
        <p>ตัวเลขอย่างน้อย {CODE_MIN} ตัว ใช้กดเข้าร้านที่แป้นตัวเลข ใครรู้รหัสนี้จะเห็นยอดขายและข้อมูลสมาชิก</p>
        <Field label="รหัสใหม่" secret numeric autoFocus value={code} onChange={typed(setCode)} problem={tried && weak ? weak : undefined} />
        <Field label="ใส่รหัสใหม่อีกครั้ง" secret numeric value={again} onChange={typed(setAgain)} problem={tried && !weak && differs ? 'สองช่องไม่ตรงกัน' : undefined} />
        {changing && <p className="rounded-2xl bg-panel p-3">เครื่องอื่นทั้งหมดจะต้องใส่รหัสใหม่</p>}
        {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
        <button className="btn-main min-h-14 w-full" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกรหัส'}</button>
      </form>
    </Dialog>
  );
}
