import { lazy, type ReactNode, Suspense, useId, useState } from 'react';
import type { DeliveryRules, Spot } from '../../domain/delivery';
import { DAY_NAMES, rulesText, WEEK } from '../../domain/delivery-fee';
import { formatPhone, parsePhone } from '../../domain/member';
import { parseBaht } from '../../domain/money';
import { Icon } from '../../ui/Icon';
import { EditDialog, Field, Pick, Picks, PRICE_PROBLEM } from '../menu/form-parts';
import { saveDelivery } from './actions';

const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));

const price = (text: string) => { const v = parseBaht(text); return v !== null && v <= 1_000_000 ? v : null; };
const number = (text: string, min: number, max: number, whole = false) => {
  const v = text.trim();
  return (whole ? /^\d+$/ : /^\d+(\.\d)?$/).test(v) && Number(v) >= min && Number(v) <= max ? Number(v) : null;
};

/** ทุกอย่างของการจัดส่งอยู่ที่เดียว ล่างสุดสรุปเป็นประโยคให้ตรวจก่อนบันทึก */
export function DeliverySettings({ rules, shop, onClose }: { rules: DeliveryRules; shop: Spot | null; onClose: () => void }) {
  const [times, setTimes] = useState(rules.times);
  const [time, setTime] = useState('');
  const [days, setDays] = useState(rules.days ?? WEEK);
  const [byKm, setByKm] = useState(!!rules.km);
  const [spot, setSpot] = useState(shop);
  const [placing, setPlacing] = useState(false);
  const [form, setForm] = useState({
    capacity: String(rules.capacity), close: String(rules.closeMin ?? 0), fee: String(rules.fee / 100), free: rules.freeOver ? String(rules.freeOver / 100) : '',
    within: String(rules.km?.within ?? 3), perKm: String((rules.km?.perKm ?? 500) / 100), max: String(rules.km?.max ?? 10), phone: rules.phone ? formatPhone(rules.phone) : '',
  });
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  // เวลาที่เลือกไว้แต่ลืมกดเพิ่ม ให้นับตอนบันทึกด้วย
  const all = [...new Set(time ? [...times, time] : times)].sort();
  const [capacity, closeMin, fee] = [number(form.capacity, 1, 99, true), number(form.close, 0, 720, true), price(form.fee)];
  const [within, perKm, max] = [number(form.within, 0, 100), price(form.perKm), number(form.max, 0.1, 200)];
  const free = form.free.trim() === '' ? 0 : parseBaht(form.free);
  const freeOver = free !== null && free <= 100_000_000 ? free : null;
  const phone = form.phone.trim() === '' ? '' : parsePhone(form.phone);
  const km = !byKm ? null : within !== null && perKm !== null && max !== null && max >= within ? { within, perKm, max } : undefined;
  const next: DeliveryRules | null = capacity === null || closeMin === null || fee === null || freeOver === null || phone === null || km === undefined || days.length === 0
    ? null : { times: all, capacity, fee, phone, days: [...days].sort(), closeMin, freeOver, km };

  return (
    <>
      <EditDialog title="ตั้งค่าส่ง" values={[all, [...days].sort(), byKm, spot, form]} valid={next !== null && (!byKm || spot !== null)} onClose={onClose}
        onSave={() => saveDelivery(next!, JSON.stringify(spot) === JSON.stringify(shop) ? undefined : spot)}
        footer={<p role="status" className="rounded-2xl bg-mint px-4 py-2.5 text-sm leading-relaxed">{next ? rulesText(next) : 'แก้ช่องที่มีคำเตือนก่อน จึงจะเห็นสรุป'}</p>}>
        <Group title="รอบส่ง">
          <fieldset className="space-y-2"><legend className="mb-2 font-semibold">เวลาออกส่ง</legend>
            {times.length === 0 && <p className="text-stone-600">ยังไม่มีเวลาประจำ</p>}
            <ul className="flex flex-wrap gap-2 empty:hidden">
              {times.map((t) => (
                <li key={t} className="flex items-center rounded-[1.25rem] bg-brand-tint pl-5 text-lg font-semibold tabular-nums">{t}
                  <button type="button" aria-label={`ลบรอบ ${t}`} className="btn px-3 active:bg-brand" onClick={() => setTimes(times.filter((x) => x !== t))}><Icon name="close" className="size-5" /></button>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <input type="time" aria-label="เวลาออกส่งที่จะเพิ่ม" className="field flex-1" value={time} onChange={(e) => setTime(e.target.value)} />
              <button type="button" className="btn-soft shrink-0" disabled={!time || times.length >= 24} onClick={() => { setTimes(all); setTime(''); }}><Icon name="plus" className="size-5" />เพิ่ม</button>
            </div>
          </fieldset>
          <div>
            <Picks legend="วันที่ส่ง">{WEEK.map((d) => <Pick key={d} label={DAY_NAMES[d]!} checked={days.includes(d)} onChange={(on) => setDays(on ? [...days, d] : days.filter((x) => x !== d))} />)}</Picks>
            {days.length === 0 && <p className="mt-1 text-sm font-semibold text-amber-900">เลือกอย่างน้อยหนึ่งวัน</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="รับได้กี่บิลต่อรอบ" value={form.capacity} numeric onChange={set('capacity')} problem={capacity === null && 'ใส่จำนวนเต็ม 1 ถึง 99'} />
            <Field label="ปิดรับก่อนออกกี่นาที" value={form.close} numeric onChange={set('close')} problem={closeMin === null && 'ใส่ 0 ถึง 720 นาที'} />
          </div>
        </Group>
        <Group title="ค่าส่ง">
          <Picks legend="คิดค่าส่งแบบไหน">
            <Pick group="fee" label="ราคาเดียว" checked={!byKm} onChange={() => setByKm(false)} />
            <Pick group="fee" label="ตามระยะ กม." checked={byKm} onChange={() => setByKm(true)} />
          </Picks>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={byKm ? 'ราคาเริ่มต้น' : 'ค่าส่ง'} value={form.fee} numeric prefix="฿" onChange={set('fee')} problem={fee === null && PRICE_PROBLEM} />
            {byKm && (
              <>
                <Field label="รวมกี่ กม. แรก" value={form.within} numeric onChange={set('within')} problem={within === null && 'ใส่ตัวเลข เช่น 3 หรือ 2.5'} />
                <Field label="เกินแล้วคิดเพิ่ม กม. ละ" value={form.perKm} numeric prefix="฿" onChange={set('perKm')} problem={perKm === null && PRICE_PROBLEM} />
                <Field label="ส่งไกลสุดกี่ กม." value={form.max} numeric onChange={set('max')} problem={max === null ? 'ใส่ตัวเลข เช่น 10' : within !== null && max < within && 'ต้องไม่น้อยกว่าระยะที่รวมไว้'} />
              </>
            )}
            <Field label="ส่งฟรีเมื่อซื้อครบ เว้นว่างได้" value={form.free} numeric prefix="฿" onChange={set('free')} problem={freeOver === null && PRICE_PROBLEM} />
          </div>
          {byKm && <p className="text-sm text-stone-600">วัดตามถนนจริงจากร้านถึงบ้าน เศษของ กม. ปัดขึ้น บ้านที่ไม่มีหมุดใช้ราคาเริ่มต้น</p>}
        </Group>
        <Group title="ร้าน">
          <div>
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1"><span className="block font-semibold">ตำแหน่งร้าน</span><span className="text-sm text-stone-600">{spot ? 'ปักหมุดแล้ว' : 'ยังไม่ได้ปักหมุด'}</span></p>
              <button type="button" className="btn-soft shrink-0" onClick={() => setPlacing(true)}><Icon name="locate" className="size-5" />{spot ? 'แก้หมุดร้าน' : 'ปักหมุดร้าน'}</button>
            </div>
            {byKm && !spot && <p className="mt-1 text-sm font-semibold text-amber-900">คิดตามระยะต้องปักหมุดร้านก่อน</p>}
          </div>
          <Field label="เบอร์ร้าน ให้ลูกค้ากดโทรจากลิงก์ติดตาม" value={form.phone} numeric onChange={set('phone')} problem={phone === null && 'ใส่เบอร์ไทย 9 หรือ 10 หลัก'} />
        </Group>
      </EditDialog>
      {placing && <Suspense><PinPicker title="ตำแหน่งร้าน" confirm="ใช้ตำแหน่งนี้" spot={spot} shop={null} onSave={(s) => { setSpot(s); return Promise.resolve(null); }} onClose={() => setPlacing(false)} /></Suspense>}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="card space-y-4 p-4"><h3 id={id} className="text-lg font-bold">{title}</h3>{children}</section>;
}
