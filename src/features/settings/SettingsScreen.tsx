import { type FormEvent, lazy, type ReactNode, Suspense, useEffect, useId, useRef, useState } from 'react';
import { getBackend } from '../../backend';
import type { Catalog } from '../../domain/api';
import { formatBaht } from '../../domain/money';
import { useCatalog, useDeviceId } from '../../local/catalog';
import { Dialog } from '../../ui/Dialog';
import { FeeFields, RoundFields, RulesSummary, ShopPin } from '../delivery/DeliveryFields';
import { Field } from '../menu/form-parts';
import { saveAndRefresh } from '../menu/save';
import { PageHeader } from '../shell/PageHeader';
import { readSound, saveSound } from '../tables/chime';
import { MainDevice, SignOut } from './DeviceSection';
import { type Draft, type Form, readPoints, review, savedForm, type SectionId } from './form';
import { OnlineSection } from './OnlineSection';
import { Pick as Choice, Picks } from '../menu/form-parts';
import { LineFields, LineStatus } from './LineSection';
import { Card, ToggleRow } from './parts';
import { ShopCode } from './ShopCode';
import { SoundSection } from './SoundSection';

const PlaceEditor = lazy(() => import('../places/PlaceEditor').then((m) => ({ default: m.PlaceEditor })));
const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));

const SECTIONS: [SectionId, string, string][] = [
  ['shop', 'ร้าน', 'ชื่อ เบอร์ ตำแหน่ง และเวลาเริ่มวันใหม่'],
  ['online', 'สั่งล่วงหน้า', 'หน้าร้านออนไลน์ รอบมารับ โค้ด และป้าย'],
  ['rounds', 'รอบส่ง', 'เวลาออกส่ง วันที่ส่ง และจำนวนบิล'],
  ['points', 'สมาชิกและแต้ม', 'กติกาการให้และแลกแต้ม'],
  ['payment', 'ชำระเงิน', 'พร้อมเพย์ที่ใช้รับเงิน'],
  ['delivery', 'จัดส่ง', 'ค่าส่งและระยะทาง'],
  ['places', 'สถานที่บนแผนที่', 'ร้านและจุดสังเกตที่ช่วยหาบ้าน'],
  ['queue', 'คิว', 'เวลาเตือนเมื่อลูกค้ารอนาน'],
  ['tables', 'โต๊ะ', 'การสั่งจาก QR ประจำโต๊ะ'],
  ['line', 'LINE', 'เชื่อมต่อ LINE OA และข้อความถึงลูกค้า'],
  ['sound', 'เสียง', 'เสียงเตือนของเครื่องนี้'],
  ['device', 'อุปกรณ์', 'ชื่อเครื่อง เครื่องหลัก และรหัสร้าน'],
];

type Props = { /** อยู่นอกหน้านี้ สลับแท็บแล้วสิ่งที่พิมพ์จึงไม่หาย */ draft: Draft; onDraft: (draft: Draft) => void; update: ServiceWorker | null; onTables: () => void };
export function SettingsScreen(props: Props) {
  const catalog = useCatalog();
  const deviceId = useDeviceId();
  return catalog && deviceId ? <Settings {...props} catalog={catalog} deviceId={deviceId} /> : null;
}

function Settings({ draft, onDraft, update, onTables, catalog, deviceId }: Props & { catalog: Catalog; deviceId: string }) {
  const [picked, setPicked] = useState<SectionId>('shop');
  const [sound, setSound] = useState(readSound);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [mapping, setMapping] = useState(false);
  const formId = useId();
  const nav = useRef<HTMLElement>(null);
  // จอแคบแถบหมวดยาวเกินจอ หมวดที่เปิดอยู่ต้องเห็นเสมอ
  useEffect(() => { nav.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }, [picked]);
  const saved = savedForm(catalog, deviceId, sound);
  const form: Form = { ...saved, ...draft };
  const { problems, rules, calls, sound: newSound, dirty, wrong } = review(form, saved, catalog, deviceId);
  const set = (change: Draft) => { onDraft({ ...draft, ...change }); setMessage(null); };
  const text = (key: { [K in keyof Form]: Form[K] extends string ? K : never }[keyof Form], label: string, rest: { numeric?: boolean; maxLength?: number } = {}) =>
    <Field label={label} value={form[key]} onChange={(v) => set({ [key]: v })} problem={problems[key]} {...rest} />;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!dirty || busy) return;
    if (wrong) {
      setPicked(wrong);
      return setMessage({ ok: false, text: 'ยังไม่ได้บันทึก แก้ช่องที่มีคำเตือนในหมวดนี้ก่อน' });
    }
    setBusy(true);
    const failed = calls.length === 0 ? null : await saveAndRefresh(async () => { for (const [fn, args] of calls) await getBackend().call(fn, args); });
    setBusy(false);
    if (failed) return setMessage({ ok: false, text: failed });
    if (newSound) { saveSound(newSound); setSound(newSound); }
    onDraft({});
    setMessage({ ok: true, text: 'บันทึกแล้ว' });
  };

  const parts = { form, problems, set };
  const pin = <ShopPin {...parts} onPlace={() => setPlacing(true)} />;
  const content: Record<SectionId, ReactNode> = {
    shop: (
      <>
        <Card title="ข้อมูลร้าน" detail="ชื่อร้านขึ้นบนใบเสร็จและหน้าลูกค้า">
          <div className="grid gap-3 sm:grid-cols-2">{text('shopName', 'ชื่อร้าน')}{text('phone', 'เบอร์ร้าน', { numeric: true })}</div>
          <p className="text-sm text-stone-600">ลูกค้ากดโทรหาเบอร์นี้ได้จากลิงก์ติดตามการส่ง เว้นว่างได้</p>
          <div className="rounded-2xl bg-white p-4">{pin}</div>
        </Card>
        <Card title="เวลาเริ่มวันใหม่" detail="บิลก่อนเวลานี้นับเป็นยอดขายของเมื่อวาน">
          <label className="block"><span className="mb-1 block font-semibold">เริ่มนับวันใหม่เวลา</span>
            <input type="time" className="field text-lg" value={form.dayCutoff} onChange={(e) => set({ dayCutoff: e.target.value })} /></label>
          {problems.dayCutoff && <p className="text-sm font-semibold text-amber-900">{problems.dayCutoff}</p>}
        </Card>
      </>
    ),
    rounds: <Card title="รอบส่งประจำ" detail="รอบพิเศษเฉพาะวันเพิ่มได้ในหน้าจัดส่ง"><RoundFields {...parts} /><RulesSummary rules={rules} /></Card>,
    online: <OnlineSection {...parts} catalog={catalog} />,
    points: <Points {...parts} text={text} />,
    payment: (
      <Card title="พร้อมเพย์" detail="ใช้สร้าง QR ตามยอดบิล ทั้งหน้าขายและหน้าลูกค้า">
        {text('promptpayId', 'หมายเลขพร้อมเพย์', { numeric: true })}
        {!form.promptpayId.trim() && <p className="rounded-2xl bg-amber-100 p-3 font-semibold text-amber-950">ยังไม่ได้ใส่หมายเลข ตอนนี้รับได้แค่เงินสด</p>}
      </Card>
    ),
    delivery: <Card title="ค่าส่ง"><FeeFields {...parts} />{form.byKm && <div className="rounded-2xl bg-white p-4">{pin}</div>}<RulesSummary rules={rules} /></Card>,
    places: (
      <Card title="ร้านและจุดสังเกต" detail="เห็นตอนปักหมุดบ้านทั้งฝั่งร้านและลูกค้า และเห็นจาง ๆ ในหน้าจัดส่ง">
        <div className="flex items-center gap-3 rounded-2xl bg-white p-4 max-sm:flex-col max-sm:items-stretch">
          <p className="min-w-0 flex-1 font-semibold">แก้แผนที่เอง<span className="block text-sm font-normal text-stone-600">เพิ่มร้านที่ขาด ย้ายจุดที่ผิด เปลี่ยนชื่อ หรือซ่อนร้านที่ปิดไปแล้ว</span></p>
          <button type="button" className="btn-dark shrink-0" onClick={() => setMapping(true)}>เปิดแผนที่</button>
        </div>
        <p className="text-sm text-stone-600">รายชื่อตั้งต้นในอำเภอสะเดามาจาก <a className="underline" href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">Overture Maps</a> (Meta และ AllThePlaces) บางร้านอาจผิดที่หรือปิดไปแล้ว</p>
      </Card>
    ),
    queue: (
      <Card title="เตือนเมื่อรอนาน" detail="สีของการ์ดในหน้าคิว">
        <div className="grid gap-3 sm:grid-cols-2">{text('warnMin', 'เป็นสีเหลืองเมื่อรอเกิน (นาที)', { numeric: true })}{text('lateMin', 'เป็นสีแดงเมื่อรอเกิน (นาที)', { numeric: true })}</div>
      </Card>
    ),
    tables: (
      <Card title="สั่งจาก QR ประจำโต๊ะ">
        <ToggleRow label="รับออเดอร์จากมือถือลูกค้า" detail={form.qrOpen ? 'เปิดรับอยู่ ลูกค้าสแกนแล้วสั่งได้' : 'พักรับ ลูกค้าสแกนแล้วยังสั่งไม่ได้'} checked={form.qrOpen} onChange={(qrOpen) => set({ qrOpen })} />
        <div className="flex items-center gap-3 rounded-2xl bg-white p-4">
          <p className="min-w-0 flex-1 font-semibold">{catalog.tables?.length ? `มี ${catalog.tables.length} โต๊ะ` : 'ยังไม่มีโต๊ะ'}<span className="block text-sm font-normal text-stone-600">เพิ่มโต๊ะ ย้ายที่ และพิมพ์ QR</span></p>
          <button type="button" className="btn-soft shrink-0" onClick={onTables}>ไปจัดโต๊ะ</button>
        </div>
      </Card>
    ),
    sound: <SoundSection {...parts} />,
    line: <LineFields {...parts} line={catalog.settings.line} />,
    device: <Card title="เครื่องนี้">{text('deviceName', 'ชื่อเครื่อง', { maxLength: 60 })}</Card>,
  };
  const [, title, detail] = SECTIONS.find(([id]) => id === picked)!;

  return (
    <div className="grid h-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:grid-rows-[auto_minmax(0,1fr)]">
      <PageHeader tab="settings" update={update} title={`ตั้งค่า · ${title}`} detail={detail} />
      <div className={`flex items-center gap-2 max-md:row-start-3 md:col-start-2 md:row-start-1 ${dirty ? '' : 'max-md:hidden'}`}>
        <button type="button" className="btn-soft" disabled={!dirty || busy} onClick={() => setAsking(true)}>ยกเลิก</button>
        <button form={formId} className="btn-main max-md:min-h-14 max-md:flex-1" disabled={!dirty || busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกการเปลี่ยนแปลง'}</button>
      </div>
      <div className="flex min-h-0 flex-col gap-3 md:col-span-2 lg:flex-row lg:items-start">
        <nav ref={nav} aria-label="หมวดตั้งค่า" className="flex shrink-0 gap-2 overflow-x-auto max-lg:[scrollbar-width:none] lg:max-h-full lg:w-60 lg:flex-col lg:gap-0.5 lg:overflow-y-auto lg:rounded-[1.75rem] lg:bg-panel lg:p-2.5">
          {SECTIONS.map(([id, name]) => (
            <button key={id} type="button" aria-current={picked === id ? 'page' : undefined} className="chip aria-[current=page]:bg-ink aria-[current=page]:font-semibold aria-[current=page]:text-white lg:justify-start"
              onClick={() => { setPicked(id); setMessage(null); }}>{name}</button>
          ))}
        </nav>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 lg:h-full">
          {message && <p role={message.ok ? 'status' : 'alert'} aria-label={message.ok ? 'ผลการบันทึก' : undefined} className={`shrink-0 rounded-2xl p-3 font-semibold ${message.ok ? 'bg-mint' : 'bg-red-100 text-red-900'}`}>{message.text}</p>}
          <div key={picked} className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            {picked === 'line' && catalog.settings.line && <LineStatus key={message?.ok ? 'saved' : 'open'} line={catalog.settings.line} settings={catalog.settings} onGone={() => set({ lineSecret: '', lineToken: '', lineLoginId: '', lineLoginSecret: '' })} />}
            <form id={formId} noValidate onSubmit={(e) => void save(e)} className="space-y-3">{content[picked]}</form>
            {picked === 'device' && <><MainDevice catalog={catalog} deviceId={deviceId} /><ShopCode settings={catalog.settings} /><SignOut /></>}
          </div>
        </div>
      </div>
      {asking && (
        <Dialog title="ทิ้งสิ่งที่แก้ไว้?" onClose={() => setAsking(false)}>
          <p className="mb-4">ทุกหมวดที่แก้และยังไม่บันทึกจะกลับเป็นค่าเดิม</p>
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1 text-red-700" onClick={() => { onDraft({}); setMessage(null); setAsking(false); }}>ทิ้งที่แก้ไว้</button>
            <button className="btn-main min-h-14 flex-1" onClick={() => setAsking(false)}>แก้ต่อ</button>
          </div>
        </Dialog>
      )}
      {mapping && <Suspense><PlaceEditor shop={catalog.settings.map?.shop ?? null} onClose={() => setMapping(false)} /></Suspense>}
      {placing && <Suspense><PinPicker title="ตำแหน่งร้าน" confirm="ใช้ตำแหน่งนี้" spot={form.spot} shop={null} onSave={(spot) => { set({ spot }); return Promise.resolve(null); }} onClose={() => setPlacing(false)} /></Suspense>}
    </div>
  );
}

type PointsProps = { form: Form; set: (change: Draft) => void; text: (key: 'earn' | 'points' | 'value' | 'cups', label: string, rest: { numeric: boolean }) => ReactNode };
function Points({ form, set, text }: PointsProps) {
  const { earn, points, value } = readPoints(form);
  return (
    <Card title="แต้มสมาชิก">
      <ToggleRow label="สะสมแต้มตอนขาย" detail={form.pointsOn ? 'เปิดอยู่ ใช้กับบิลต่อไป' : 'ปิดอยู่ ปุ่มสมาชิกหายจากหน้าขาย แต้มเดิมยังอยู่ครบ'} checked={form.pointsOn} onChange={(pointsOn) => set({ pointsOn })} />
      {form.pointsOn && (
        <Picks legend="ให้แต้มแบบไหน">
          <Choice group="points" label="ตามยอดซื้อ" checked={form.pointsMode === 'baht'} onChange={() => set({ pointsMode: 'baht' })} />
          <Choice group="points" label="แก้วละ 1 แต้ม" checked={form.pointsMode === 'cup'} onChange={() => set({ pointsMode: 'cup' })} />
        </Picks>
      )}
      {form.pointsOn && <p className="text-sm text-stone-600">แต้มของสองแบบแยกกัน สลับแบบแล้วแต้มเดิมยังอยู่และกลับมาเมื่อสลับกลับ</p>}
      {form.pointsOn && form.pointsMode === 'cup' && (
        <>
          {text('cups', 'ครบกี่แต้มได้ฟรี 1 แก้ว', { numeric: true })}
          <p className="rounded-2xl bg-white p-4"><b className="font-semibold">นับเฉพาะเครื่องดื่ม</b> ดูจากชื่อหมวดที่มีคำว่า เครื่องดื่ม ชา กาแฟ นม โกโก้ หรือปั่น แก้วฟรีคือแก้วที่ถูกที่สุดในบิล</p>
        </>
      )}
      {form.pointsOn && form.pointsMode === 'baht' && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">{text('earn', 'ได้ 1 แต้มทุก (บาท)', { numeric: true })}{text('points', 'แลกครั้งละ (แต้ม)', { numeric: true })}{text('value', 'ลดให้ (บาท)', { numeric: true })}</div>
          {earn !== null && points !== null && value !== null && (
            <div className="flex items-center gap-4 rounded-2xl bg-white p-4">
              <span className="grid size-18 shrink-0 place-items-center rounded-full bg-brand text-xl font-bold tabular-nums">{Number(((value / (earn * points)) * 100).toFixed(1))}%</span>
              <p className="text-lg leading-snug"><span className="font-semibold">ซื้อครบ {formatBaht(earn * points * 100)} บาท ได้ลด {formatBaht(value * 100)} บาท</span><span className="block text-base text-stone-600">เท่ากับที่ร้านลดให้ลูกค้าประจำ</span></p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
