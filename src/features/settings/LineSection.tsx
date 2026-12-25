import { useEffect, useState } from 'react';
import { AuthError, getBackend, OfflineError } from '../../backend';
import type { LineCheck, LineSettings } from '../../domain/line';
import { LINE_TEXT_MAX } from '../../domain/line';
import { refreshCatalog } from '../../local/catalog';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../menu/form-parts';
import { saveAndRefresh } from '../menu/save';
import { Avatar } from '../members/parts';
import type { Draft, Form, Problems } from './form';
import { Card, ToggleRow } from './parts';

const PROBLEMS = {
  token: 'Channel access token ใช้ไม่ได้แล้ว ออกรหัสใหม่ใน LINE Developers แล้ววางที่นี่',
  webhook: 'เหลืออีกขั้น เปิด "Use webhook" ใน LINE Developers แท็บ Messaging API แล้วกดตรวจอีกครั้ง',
  local: 'รหัสใช้ได้ แต่หน้านี้เป็นตัวทดลองในเครื่อง LINE ส่งข้อความมาไม่ถึง ใส่รหัสชุดเดียวกันในเว็บร้านจริง',
  secret: 'Channel secret ไม่ตรงกับบัญชีนี้ คัดลอกจากแท็บ Basic settings แล้ววางใหม่',
};
/** เซิร์ฟเวอร์ตอบแต่ตรวจไม่ได้ก็เป็น OfflineError จึงต้องแยกจากเน็ตหลุดจริง */
const notChecked = (e: unknown) => (e instanceof AuthError ? 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่' : e instanceof OfflineError && !e.message.startsWith('HTTP') ? 'ต้องต่ออินเทอร์เน็ตก่อนจึงตรวจได้' : 'ตอนนี้ LINE ไม่ตอบ ลองอีกครั้ง');

/** อยู่นอกฟอร์ม เพราะตรวจและตัดการเชื่อมต่อมีผลทันที */
export function LineStatus({ line, onGone }: { line: LineSettings; onGone: () => void }) {
  const [check, setCheck] = useState<LineCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const both = line.hasSecret && line.hasToken;
  const look = async () => {
    setBusy(true);
    setError(null);
    try {
      setCheck(await getBackend().call<LineCheck>('check_line'));
      await refreshCatalog(getBackend());
    } catch (e) { setError(notChecked(e)); }
    setBusy(false);
  };
  useEffect(() => {
    let here = true;
    if (both) getBackend().call<LineCheck>('check_line').then((c) => { if (here) setCheck(c); }, (e: unknown) => { if (here) setError(notChecked(e)); });
    return () => { here = false; };
  }, [both]);
  const remove = async () => {
    setBusy(true);
    const failed = await saveAndRefresh(() => getBackend().call('remove_line'));
    setBusy(false);
    setAsking(false);
    setError(failed);
    if (!failed) { setCheck(null); onGone(); }
  };
  const problem = check ? check.problem : null;
  const ok = both && (check ? !check.problem : line.ready);
  return (
    <Card title="การเชื่อมต่อ">
      <div className={`flex items-center gap-4 rounded-2xl p-4 ${ok ? 'bg-mint' : both ? 'bg-amber-100' : 'bg-white'}`}>
        {line.name && <Avatar name={line.name} picture={line.picture} className="size-16 bg-white text-2xl" />}
        <div className="min-w-0">
        {!ok && line.name && <p className="truncate font-semibold">{line.name}</p>}
        <p role="status" aria-label="สถานะ LINE" className="text-lg font-semibold">{ok ? `เชื่อมแล้ว · ${line.name}` : both ? 'ใส่รหัสแล้ว แต่ยังใช้ไม่ได้' : 'ยังไม่ได้เชื่อม'}</p>
        <p>{ok ? 'ลูกค้าเห็นปุ่มรับแจ้งเตือนทาง LINE แล้ว' : problem ? PROBLEMS[problem] : both ? 'กดตรวจเพื่อดูว่าติดตรงไหน' : 'ใส่รหัสทั้งสองตัวแล้วกดบันทึก'}</p>
        </div>
      </div>
      {check && check.problem !== 'token' && (
        <p>เดือนนี้ใช้ไป <b className="tabular-nums">{check.used.toLocaleString('th-TH')}{check.limit !== null && ` จาก ${check.limit.toLocaleString('th-TH')}`}</b> ข้อความ
          {check.limit !== null && check.used >= check.limit && <span className="block font-semibold text-amber-900">ครบแล้ว ลูกค้าจะไม่ได้แจ้งเตือนจนถึงเดือนหน้า ลิงก์ติดตามยังใช้ได้</span>}</p>
      )}
      {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
      {(line.hasSecret || line.hasToken || line.hasLoginId || line.hasLoginSecret) && (
        <div className="flex flex-wrap gap-2">
          {both && <button type="button" className="btn-dark" disabled={busy} onClick={() => void look()}>{busy ? 'กำลังตรวจ…' : 'ตรวจการเชื่อมต่อ'}</button>}
          <button type="button" className="btn-soft text-red-700" disabled={busy} onClick={() => setAsking(true)}>ตัดการเชื่อมต่อ</button>
        </div>
      )}
      {asking && (
        <Dialog title="ตัดการเชื่อมต่อ LINE?" onClose={() => setAsking(false)}>
          <p className="mb-4">รหัสจะถูกลบ และลูกค้าที่ขอไว้จะไม่ได้รับแจ้งเตือน เชื่อมใหม่ได้ด้วยการใส่รหัสอีกครั้ง</p>
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1" onClick={() => setAsking(false)}>ไม่ตัด</button>
            <button className="btn-danger min-h-14 flex-1" disabled={busy} onClick={() => void remove()}>ตัดการเชื่อมต่อ</button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}

/** ต้องวางใน LINE ให้ตรงทุกตัว จึงให้กดคัดลอกแทนการพิมพ์ */
function CallbackUrl() {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/api/shop/login/back`;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white py-2 pr-2 pl-4">
      <p className="min-w-0 flex-1"><span className="block font-semibold">Callback URL</span><span className="block text-sm break-all text-stone-700 select-all">{url}</span></p>
      <button type="button" className="btn-soft shrink-0" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true), () => {})}>{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</button>
    </div>
  );
}

type Props = { form: Form; problems: Problems; set: (change: Draft) => void; line: LineSettings | undefined };
export function LineFields({ form, problems, set, line }: Props) {
  const code = (key: 'lineSecret' | 'lineToken' | 'lineLoginId' | 'lineLoginSecret', label: string, has: boolean | undefined) => (
    <Field label={label} secret value={form[key]} onChange={(v) => set({ [key]: v })} maxLength={500} problem={problems[key]} placeholder={has ? 'ใส่แล้ว วางรหัสใหม่เพื่อเปลี่ยน' : 'วางรหัสที่นี่'} />
  );
  const both = line?.hasSecret && line.hasToken;
  const wrong = Boolean(problems.lineOutText || problems.lineDoneText);
  return (
    <>
      <Card title="แจ้งเตือนลูกค้า" detail="สองรหัสจากช่อง Messaging API บันทึกแล้วหน้านี้จะไม่แสดงรหัสอีก">
        {code('lineSecret', 'Channel secret', line?.hasSecret)}
        {code('lineToken', 'Channel access token', line?.hasToken)}
        <details className="rounded-2xl bg-white p-4">
          <summary className="cursor-pointer font-semibold">หารหัสได้จากไหน</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>สร้างบัญชีร้านฟรีที่ <a className="underline" href="https://manager.line.biz" target="_blank" rel="noreferrer">manager.line.biz</a></li>
            <li>ในบัญชีร้าน เข้าตั้งค่า แล้วเปิดใช้ Messaging API</li>
            <li>เข้า <a className="underline" href="https://developers.line.biz/console" target="_blank" rel="noreferrer">developers.line.biz/console</a> เลือกร้าน</li>
            <li>แท็บ Basic settings มี Channel secret</li>
            <li>แท็บ Messaging API กด Issue ที่ Channel access token และเปิด Use webhook หลังบันทึกหน้านี้</li>
          </ol>
        </details>
      </Card>
      <Card title="ลูกค้าล็อกอินด้วย LINE" detail="สองรหัสจากช่อง LINE Login ลูกค้าได้แต้มเองเมื่อสั่งจาก QR โต๊ะ">
        {line && (line.hasLoginId || line.hasLoginSecret) && <p role="status" aria-label="สถานะ LINE Login" className={`rounded-2xl p-3 font-semibold ${line.loginOk ? 'bg-mint' : 'bg-amber-100'}`}>{line.loginOk ? 'ใช้งานได้ มีคนล็อกอินสำเร็จแล้ว' : 'ใส่รหัสแล้ว สแกน QR โต๊ะแล้วลองล็อกอินหนึ่งครั้ง'}</p>}
        {code('lineLoginId', 'Channel ID (LINE Login)', line?.hasLoginId)}
        {code('lineLoginSecret', 'Channel secret (LINE Login)', line?.hasLoginSecret)}
        <CallbackUrl />
        <details className="rounded-2xl bg-white p-4">
          <summary className="cursor-pointer font-semibold">ตั้งค่า LINE Login ยังไง</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>เข้า <a className="underline" href="https://developers.line.biz/console" target="_blank" rel="noreferrer">developers.line.biz/console</a> เลือก <b>Provider เดียวกับ Messaging API</b></li>
            <li>สร้างช่อง LINE Login เลือกชนิด Web app</li>
            <li>แท็บ Basic settings มี Channel ID และ Channel secret และเลือก LINE ร้านที่ Linked LINE Official Account</li>
            <li>แท็บ LINE Login วางลิงก์ด้านบนที่ Callback URL</li>
            <li>กด Developing ด้านบนให้เป็น <b>Published</b> ไม่อย่างนั้นลูกค้าล็อกอินไม่ได้</li>
          </ol>
        </details>
      </Card>
      {/* มีข้อความให้พร้อมใช้แล้ว ก่อนเชื่อมจึงไม่ต้องเห็น */}
      {both && (
        <details className="card p-4 md:p-5" open={wrong || undefined}>
          <summary className="cursor-pointer text-lg font-semibold">ปรับข้อความถึงลูกค้า <span className="text-base font-normal text-stone-700">ไม่ต้องตั้งก็ใช้ได้</span></summary>
          <div className="mt-4 space-y-4">
        <ToggleRow label="ออกส่งแล้ว" detail={form.lineOut ? 'ส่งเมื่อกดออกส่ง พร้อมลิงก์ดูตำแหน่งคนส่ง' : 'ไม่ส่ง และลูกค้าจัดส่งไม่เห็นปุ่ม'} checked={form.lineOut} onChange={(lineOut) => set({ lineOut })} />
        {form.lineOut && <Field label="ข้อความตอนออกส่ง" value={form.lineOutText} onChange={(lineOutText) => set({ lineOutText })} maxLength={LINE_TEXT_MAX} problem={problems.lineOutText} />}
        <ToggleRow label="ทำเสร็จแล้ว" detail={form.lineDone ? 'ส่งเมื่อออเดอร์ของโต๊ะทำเสร็จ' : 'ไม่ส่ง และลูกค้าที่โต๊ะไม่เห็นปุ่ม'} checked={form.lineDone} onChange={(lineDone) => set({ lineDone })} />
        {form.lineDone && <Field label="ข้อความตอนทำเสร็จ" value={form.lineDoneText} onChange={(lineDoneText) => set({ lineDoneText })} maxLength={LINE_TEXT_MAX} problem={problems.lineDoneText} />}
          </div>
        </details>
      )}
    </>
  );
}
