import { type ReactNode, useEffect, useId, useState } from 'react';
import { AuthError, getBackend, OfflineError } from '../../backend';
import type { Settings } from '../../domain/api';
import type { LineCheck, LineSettings } from '../../domain/line';
import { LINE_TEXT_MAX } from '../../domain/line';
import { refreshCatalog } from '../../local/catalog';
import { Copy } from '../../ui/Copy';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { LineMark } from '../../ui/LineMark';
import { LineAvatar } from '../members/parts';
import { Field } from '../menu/form-parts';
import { saveAndRefresh } from '../menu/save';
import type { Draft, Form, Problems } from './form';
import { LineMenu } from './LineMenu';
import { ToggleRow } from './parts';

const PROBLEMS = {
  token: 'Channel access token ใช้ไม่ได้แล้ว ออกรหัสใหม่ใน LINE Developers แล้ววางที่นี่',
  webhook: 'เหลืออีกขั้น เปิด "Use webhook" ใน LINE Developers แท็บ Messaging API แล้วกดตรวจอีกครั้ง',
  local: 'รหัสใช้ได้ แต่หน้านี้เป็นตัวทดลองในเครื่อง LINE ส่งข้อความมาไม่ถึง ใส่รหัสชุดเดียวกันในเว็บร้านจริง',
  secret: 'Channel secret ไม่ตรงกับบัญชีนี้ คัดลอกจากแท็บ Basic settings แล้ววางใหม่',
};
/** เซิร์ฟเวอร์ตอบแต่ตรวจไม่ได้ก็เป็น OfflineError จึงต้องแยกจากเน็ตหลุดจริง */
const notChecked = (e: unknown) => (e instanceof AuthError ? 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่' : e instanceof OfflineError && !e.message.startsWith('HTTP') ? 'ต้องต่ออินเทอร์เน็ตก่อนจึงตรวจได้' : 'ตอนนี้ LINE ไม่ตอบ ลองอีกครั้ง');

/** อยู่นอกฟอร์ม เพราะตรวจและตัดการเชื่อมต่อมีผลทันที */
export function LineStatus({ line, settings, onGone }: { line: LineSettings; settings: Settings; onGone: () => void }) {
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
  const share = check?.limit ? Math.min(1, check.used / check.limit) : 0;
  return (
    <>
    <section aria-label="การเชื่อมต่อ" className="card space-y-4 p-4 md:p-5">
      <div className="flex items-center gap-4">
        {line.name ? <LineAvatar name={line.name} picture={line.picture} className="size-18 bg-brand text-3xl" /> : <LineMark className="size-18 rounded-3xl" />}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-2xl leading-tight font-bold">{line.name || 'LINE ของร้าน'}</h2>
          <p role="status" aria-label="สถานะ LINE" className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-semibold ${ok ? 'bg-mint' : both ? 'bg-amber-100 text-amber-950' : 'bg-white'}`}>{ok && <Icon name="check" className="size-4" />}{ok ? 'เชื่อมแล้ว' : both ? 'ใส่รหัสแล้ว แต่ยังใช้ไม่ได้' : 'ยังไม่ได้เชื่อม'}</p>
        </div>
      </div>
      {!ok && <p className={both ? 'rounded-2xl bg-amber-100 p-4 font-medium text-amber-950' : 'text-stone-700'}>{problem ? PROBLEMS[problem] : both ? 'กดตรวจเพื่อดูว่าติดตรงไหน' : 'แจ้งลูกค้าเมื่อของเสร็จหรือออกส่ง และให้ลูกค้าสะสมแต้มเอง เริ่มจากใส่รหัสด้านล่าง'}</p>}
      {check && check.problem !== 'token' && (
        <div>
          <p className="flex items-baseline justify-between gap-3"><span>ข้อความเดือนนี้</span><b className="tabular-nums">{check.used.toLocaleString('th-TH')}{check.limit !== null && ` จาก ${check.limit.toLocaleString('th-TH')}`}</b></p>
          {check.limit !== null && <span aria-hidden className="mt-2 block h-2.5 overflow-hidden rounded-full bg-white"><span className={`block h-full rounded-full ${share >= 0.9 ? 'bg-red-600' : 'bg-brand'}`} style={{ width: `${share * 100}%` }} /></span>}
          {check.limit !== null && check.used >= check.limit && <p className="mt-2 font-semibold text-amber-900">ครบแล้ว ลูกค้าจะไม่ได้แจ้งเตือนจนถึงเดือนหน้า ลิงก์ติดตามยังใช้ได้</p>}
        </div>
      )}
      {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
      {(line.hasSecret || line.hasToken || line.hasLoginId || line.hasLoginSecret) && (
        <div className="flex flex-wrap gap-2">
          {both && <button type="button" className={`${ok ? 'btn-soft' : 'btn-dark'} max-sm:flex-1`} disabled={busy} onClick={() => void look()}>{busy ? 'กำลังตรวจ…' : 'ตรวจการเชื่อมต่อ'}</button>}
          <button type="button" className="btn-soft text-red-700 max-sm:flex-1" disabled={busy} onClick={() => setAsking(true)}>ตัดการเชื่อมต่อ</button>
        </div>
      )}
      {asking && (
        <Dialog title="ตัดการเชื่อมต่อ LINE?" onClose={() => setAsking(false)}>
          <p className="mb-4">รหัสและเมนูใต้แชทจะถูกลบ และลูกค้าที่ขอไว้จะไม่ได้รับแจ้งเตือน เชื่อมใหม่ได้ด้วยการใส่รหัสอีกครั้ง</p>
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1" onClick={() => setAsking(false)}>ไม่ตัด</button>
            <button className="btn-danger min-h-14 flex-1" disabled={busy} onClick={() => void remove()}>ตัดการเชื่อมต่อ</button>
          </div>
        </Dialog>
      )}
    </section>
    <LineMenu settings={settings} state={!both || problem === 'token' ? 'none' : check ? 'ready' : 'checking'} local={problem === 'local'} made={check?.menu ?? false} onChange={look} />
    </>
  );
}

type State = 'on' | 'todo' | 'off';
/** หนึ่งความสามารถต่อหนึ่งการ์ด ป้ายบอกว่าใช้ได้หรือยังโดยไม่ต้องอ่านข้างใน */
function Feature({ title, detail, state, note, children }: { title: string; detail: string; state: State; note: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="card space-y-4 p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 id={id} className="text-xl font-semibold">{title}</h2><p className="text-sm text-stone-600">{detail}</p></div>
        <p role="status" aria-label={`สถานะ${title}`} className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${state === 'on' ? 'bg-mint' : state === 'todo' ? 'bg-amber-100 text-amber-950' : 'bg-white text-stone-700'}`}>{state === 'on' && <Icon name="check" className="size-4" />}{note}</p>
      </div>
      {children}
    </section>
  );
}

type CodeProps = { label: string; has: boolean | undefined; value: string; problem: string | undefined; onChange: (v: string) => void };
/** ใส่แล้วเหลือแถวเดียว กันวางทับโดยไม่ตั้งใจ */
function Code({ label, has, value, problem, onChange }: CodeProps) {
  const [editing, setEditing] = useState(false);
  if (has && !editing && !value) {
    return (
      <div className="flex min-h-16 items-center gap-3 rounded-2xl bg-white py-2 pr-2 pl-4">
        <p className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="flex items-center gap-1.5 text-sm text-stone-600"><Icon name="check" className="size-4" />ใส่แล้ว</span></p>
        <button type="button" aria-label={`เปลี่ยน ${label}`} className="btn-soft shrink-0" onClick={() => setEditing(true)}>เปลี่ยน</button>
      </div>
    );
  }
  return <Field label={label} secret autoFocus={editing} value={value} onChange={onChange} onBlur={() => setEditing(false)} maxLength={500} problem={problem} placeholder="วางรหัสที่นี่" />;
}

/** ขั้นตอนใน LINE เปิดไว้จนกว่าจะใส่รหัสครบ */
function Guide({ title, open, steps }: { title: string; open: boolean; steps: ReactNode[] }) {
  return (
    <details className="group rounded-2xl bg-white" open={open}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">{title}<Icon name="down" className="size-5 transition-transform group-open:rotate-180" /></summary>
      <ol className="space-y-3 px-4 pb-4">
        {steps.map((step, i) => <li key={i} className="flex gap-3"><span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-tint text-sm font-bold">{i + 1}</span><span className="min-w-0 pt-0.5">{step}</span></li>)}
      </ol>
    </details>
  );
}
const Out = ({ href, children }: { href: string; children: string }) => <a className="font-semibold underline" href={href} target="_blank" rel="noreferrer">{children}</a>;

/** ข้อความที่ลูกค้าจะเห็นในแชท พิมพ์แล้วเปลี่ยนตาม */
function Bubble({ line, shop, text, link }: { line: LineSettings; shop: string; text: string; link?: boolean }) {
  return (
    <div aria-hidden className="flex items-start gap-2 rounded-2xl bg-sky p-3">
      <LineAvatar name={line.name} picture={line.picture} className="size-10 bg-brand" />
      <p className="max-w-[80%] rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 leading-snug break-words">{shop} บิล A012<br />{text.trim() || '…'}{link && <><br /><span className="underline">ดูตำแหน่งคนส่ง</span></>}</p>
    </div>
  );
}

type Props = { form: Form; problems: Problems; set: (change: Draft) => void; line: LineSettings | undefined };
export function LineFields({ form, problems, set, line }: Props) {
  const code = (key: 'lineSecret' | 'lineToken' | 'lineLoginId' | 'lineLoginSecret', label: string, has: boolean | undefined) =>
    <Code label={label} has={has} value={form[key]} onChange={(v) => set({ [key]: v })} problem={problems[key]} />;
  const both = line?.hasSecret && line.hasToken;
  const login = line?.hasLoginId && line.hasLoginSecret;
  const wrong = Boolean(problems.lineOutText || problems.lineDoneText);
  return (
    <>
      <Feature title="แจ้งเตือนลูกค้า" detail="บอกลูกค้าเมื่อของเสร็จหรือออกส่ง" state={line?.ready ? 'on' : both ? 'todo' : 'off'} note={line?.ready ? 'ใช้งานได้' : both ? 'ยังใช้ไม่ได้' : 'ยังไม่ได้ใส่รหัส'}>
        <div className="space-y-3">
          {code('lineSecret', 'Channel secret', line?.hasSecret)}
          {code('lineToken', 'Channel access token', line?.hasToken)}
        </div>
        <Guide key={String(both)} title="หารหัสได้จากไหน" open={!both} steps={[
          <>สร้างบัญชีร้านฟรีที่ <Out href="https://manager.line.biz">manager.line.biz</Out></>,
          'เข้าตั้งค่าของบัญชีร้าน แล้วเปิดใช้ Messaging API',
          <>เข้า <Out href="https://developers.line.biz/console">developers.line.biz/console</Out> เลือกร้าน</>,
          <>แท็บ <b>Basic settings</b> คัดลอก Channel secret</>,
          <>แท็บ <b>Messaging API</b> กด Issue ที่ Channel access token แล้วเปิด Use webhook หลังบันทึกหน้านี้</>,
        ]} />
        {/* มีข้อความให้พร้อมใช้แล้ว ก่อนเชื่อมจึงไม่ต้องเห็น */}
        {both && (
          <details className="group rounded-2xl bg-white" open={wrong || undefined}>
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden"><span>ปรับข้อความถึงลูกค้า <span className="block text-sm font-normal text-stone-600">มีข้อความพร้อมใช้อยู่แล้ว</span></span><Icon name="down" className="size-5 transition-transform group-open:rotate-180" /></summary>
            <div className="space-y-3 p-4 pt-1 *:[[role=switch]]:-mx-4 *:[[role=switch]]:w-[calc(100%+2rem)]">
              <ToggleRow label="ออกส่งแล้ว" detail={form.lineOut ? 'ส่งเมื่อกดออกส่ง พร้อมลิงก์ดูตำแหน่งคนส่ง' : 'ไม่ส่ง และลูกค้าจัดส่งไม่เห็นปุ่ม'} checked={form.lineOut} onChange={(lineOut) => set({ lineOut })} />
              {form.lineOut && <><Field label="ข้อความตอนออกส่ง" value={form.lineOutText} onChange={(lineOutText) => set({ lineOutText })} maxLength={LINE_TEXT_MAX} problem={problems.lineOutText} /><Bubble line={line} shop={form.shopName} text={form.lineOutText} link /></>}
              <ToggleRow label="ทำเสร็จแล้ว" detail={form.lineDone ? 'ส่งเมื่อออเดอร์ของโต๊ะทำเสร็จ' : 'ไม่ส่ง และลูกค้าที่โต๊ะไม่เห็นปุ่ม'} checked={form.lineDone} onChange={(lineDone) => set({ lineDone })} />
              {form.lineDone && <><Field label="ข้อความตอนทำเสร็จ" value={form.lineDoneText} onChange={(lineDoneText) => set({ lineDoneText })} maxLength={LINE_TEXT_MAX} problem={problems.lineDoneText} /><Bubble line={line} shop={form.shopName} text={form.lineDoneText} /></>}
            </div>
          </details>
        )}
      </Feature>
      <Feature title="ลูกค้าล็อกอินด้วย LINE" detail="สั่งจาก QR โต๊ะแล้วได้แต้มเอง" state={login ? (line.loginOk ? 'on' : 'todo') : 'off'} note={login ? (line.loginOk ? 'ใช้งานได้' : 'รอลองล็อกอิน') : 'ยังไม่ได้ใส่รหัส'}>
        {login && !line.loginOk && <p className="rounded-2xl bg-amber-100 p-4 font-medium text-amber-950">สแกน QR โต๊ะด้วยมือถือ แล้วลองล็อกอินหนึ่งครั้ง</p>}
        <div className="space-y-3">
          {code('lineLoginId', 'Channel ID (LINE Login)', line?.hasLoginId)}
          {code('lineLoginSecret', 'Channel secret (LINE Login)', line?.hasLoginSecret)}
          <Copy label="Callback URL สำหรับวางใน LINE" text={`${window.location.origin}/api/shop/login/back`} />
        </div>
        <Guide key={String(login)} title="ตั้งค่า LINE Login ยังไง" open={!login && both === true} steps={[
          <>เข้า <Out href="https://developers.line.biz/console">developers.line.biz/console</Out> เลือก <b>Provider เดียวกับ Messaging API</b></>,
          'สร้างช่อง LINE Login เลือกชนิด Web app',
          <>แท็บ <b>Basic settings</b> คัดลอก Channel ID กับ Channel secret และเลือก LINE ร้านที่ Linked LINE Official Account</>,
          <>แท็บ <b>LINE Login</b> วาง Callback URL ด้านบน</>,
          <>กด Developing ให้เป็น <b>Published</b> ไม่อย่างนั้นลูกค้าล็อกอินไม่ได้</>,
        ]} />
      </Feature>
    </>
  );
}
