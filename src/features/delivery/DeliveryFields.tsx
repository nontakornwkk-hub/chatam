import type { DeliveryRules } from '../../domain/delivery';
import { DAY_NAMES, rulesText, WEEK } from '../../domain/delivery-fee';
import { Icon } from '../../ui/Icon';
import { Field, Pick as Choice, Picks } from '../menu/form-parts';
import { allTimes, type DeliveryFieldsProps } from './delivery-form';

export function RoundFields({ form, problems, set }: DeliveryFieldsProps) {
  const { times, time, days } = form;
  return (
    <>
      <fieldset className="space-y-2"><legend className="mb-2 font-semibold">เวลาออกส่ง</legend>
        {times.length === 0 && <p className="text-stone-600">ยังไม่มีเวลาประจำ</p>}
        <ul className="flex flex-wrap gap-2 empty:hidden">
          {times.map((t) => (
            <li key={t} className="flex items-center rounded-[1.25rem] bg-brand-tint pl-5 text-lg font-semibold tabular-nums">{t}
              <button type="button" aria-label={`ลบรอบ ${t}`} className="btn px-3 active:bg-brand" onClick={() => set({ times: times.filter((x) => x !== t) })}><Icon name="close" className="size-5" /></button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input type="time" aria-label="เวลาออกส่งที่จะเพิ่ม" className="field flex-1" value={time} onChange={(e) => set({ time: e.target.value })} />
          <button type="button" className="btn-soft shrink-0" disabled={!time || times.length >= 24} onClick={() => set({ times: allTimes(form), time: '' })}><Icon name="plus" className="size-5" />เพิ่ม</button>
        </div>
      </fieldset>
      <div>
        <Picks legend="วันที่ส่ง">{WEEK.map((d) => <Choice key={d} label={DAY_NAMES[d]!} checked={days.includes(d)} onChange={(on) => set({ days: on ? [...days, d].sort() : days.filter((x) => x !== d) })} />)}</Picks>
        {problems.days && <p className="mt-1 text-sm font-semibold text-amber-900">{problems.days}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="รับได้กี่บิลต่อรอบ" value={form.capacity} numeric onChange={(capacity) => set({ capacity })} problem={problems.capacity} />
        <Field label="ปิดรับก่อนออกกี่นาที" value={form.close} numeric onChange={(close) => set({ close })} problem={problems.close} />
      </div>
    </>
  );
}

export function FeeFields({ form, problems, set }: DeliveryFieldsProps) {
  const { byKm } = form;
  return (
    <>
      <Picks legend="คิดค่าส่งแบบไหน">
        <Choice group="fee" label="ราคาเดียว" checked={!byKm} onChange={() => set({ byKm: false })} />
        <Choice group="fee" label="ตามระยะ กม." checked={byKm} onChange={() => set({ byKm: true })} />
      </Picks>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={byKm ? 'ราคาเริ่มต้น' : 'ค่าส่ง'} value={form.fee} numeric prefix="฿" onChange={(fee) => set({ fee })} problem={problems.fee} />
        {byKm && (
          <>
            <Field label="รวมกี่ กม. แรก" value={form.within} numeric onChange={(within) => set({ within })} problem={problems.within} />
            <Field label="เกินแล้วคิดเพิ่ม กม. ละ" value={form.perKm} numeric prefix="฿" onChange={(perKm) => set({ perKm })} problem={problems.perKm} />
            <Field label="ส่งไกลสุดกี่ กม." value={form.max} numeric onChange={(max) => set({ max })} problem={problems.max} />
          </>
        )}
        <Field label="ส่งฟรีเมื่อซื้อครบ เว้นว่างได้" value={form.free} numeric prefix="฿" onChange={(free) => set({ free })} problem={problems.free} />
      </div>
      {byKm && <p className="text-sm text-stone-600">วัดตามถนนจริงจากร้านถึงบ้าน เศษของ กม. ปัดขึ้น บ้านที่ไม่มีหมุดใช้ราคาเริ่มต้น</p>}
    </>
  );
}

export function ShopPin({ form, problems, onPlace }: Pick<DeliveryFieldsProps, 'form' | 'problems'> & { onPlace: () => void }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1"><span className="block font-semibold">ตำแหน่งร้าน</span><span className="text-sm text-stone-600">{form.spot ? 'ปักหมุดแล้ว' : 'ยังไม่ได้ปักหมุด'}</span></p>
        <button type="button" className="btn-soft shrink-0" onClick={onPlace}><Icon name="locate" className="size-5" />{form.spot ? 'แก้หมุดร้าน' : 'ปักหมุดร้าน'}</button>
      </div>
      {problems.spot && <p className="mt-1 text-sm font-semibold text-amber-900">{problems.spot}</p>}
    </div>
  );
}

/** กติกาทั้งหมดเป็นประโยค ให้ตรวจก่อนบันทึก */
export const RulesSummary = ({ rules }: { rules: DeliveryRules | null }) => (
  <p role="status" className="rounded-2xl bg-mint px-4 py-2.5 text-sm leading-relaxed">{rules ? rulesText(rules) : 'แก้ช่องที่มีคำเตือนก่อน จึงจะเห็นสรุป'}</p>
);
