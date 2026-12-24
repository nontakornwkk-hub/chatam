import { useState } from 'react';
import type { DeliveryRules } from '../../domain/delivery';
import { formatPhone, parsePhone } from '../../domain/member';
import { parseBaht } from '../../domain/money';
import { Icon } from '../../ui/Icon';
import { EditDialog, Field, PRICE_PROBLEM } from '../menu/form-parts';
import { saveRules } from './actions';

/** รอบประจำทุกวัน จำนวนต่อรอบ ค่าส่ง และเบอร์ร้าน */
export function RoundsDialog({ rules, onClose }: { rules: DeliveryRules; onClose: () => void }) {
  const [times, setTimes] = useState(rules.times);
  const [time, setTime] = useState('');
  const [capacityText, setCapacity] = useState(String(rules.capacity));
  const [feeText, setFee] = useState(String(rules.fee / 100));
  const [phoneText, setPhone] = useState(rules.phone ? formatPhone(rules.phone) : '');
  const phone = phoneText.trim() === '' ? '' : parsePhone(phoneText);
  const capacity = /^\d{1,2}$/.test(capacityText.trim()) && Number(capacityText) >= 1 ? Number(capacityText) : null;
  const fee = parseBaht(feeText);
  const feeOk = fee !== null && fee <= 1_000_000;
  // เวลาที่เลือกไว้แต่ลืมกดเพิ่ม ให้นับตอนบันทึกด้วย
  const all = [...new Set(time ? [...times, time] : times)].sort();
  return (
    <EditDialog title="ตั้งรอบส่ง" values={[all, capacityText, feeText, phoneText]} valid={capacity !== null && feeOk && phone !== null} onSave={() => saveRules({ times: all, capacity: capacity!, fee: fee!, phone: phone! })} onClose={onClose}>
      <fieldset className="space-y-2"><legend className="mb-2 font-semibold">เวลาออกส่งทุกวัน</legend>
        {times.length === 0 && <p className="text-stone-600">ยังไม่มีเวลาประจำ</p>}
        <ul className="flex flex-wrap gap-2">
          {times.map((t) => (
            <li key={t} className="flex items-center rounded-[1.25rem] bg-brand-soft pl-5 text-lg font-semibold tabular-nums">{t}
              <button type="button" aria-label={`ลบรอบ ${t}`} className="btn px-3 active:bg-brand-tint" onClick={() => setTimes(times.filter((x) => x !== t))}><Icon name="close" className="size-5" /></button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input type="time" aria-label="เวลาออกส่งที่จะเพิ่ม" className="field flex-1" value={time} onChange={(e) => setTime(e.target.value)} />
          <button type="button" className="btn-soft shrink-0" disabled={!time || times.length >= 24} onClick={() => { setTimes(all); setTime(''); }}><Icon name="plus" className="size-5" />เพิ่ม</button>
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="รับได้กี่ออเดอร์ต่อรอบ" value={capacityText} numeric onChange={setCapacity} problem={capacity === null && 'ใส่จำนวนเต็ม 1 ถึง 99'} />
        <Field label="ค่าส่งปกติ" value={feeText} numeric prefix="฿" onChange={setFee} problem={!feeOk && PRICE_PROBLEM} />
      </div>
      <Field label="เบอร์ร้าน ให้ลูกค้ากดโทรจากลิงก์ติดตาม" value={phoneText} numeric onChange={setPhone} problem={phone === null && 'ใส่เบอร์ไทย 9 หรือ 10 หลัก'} />
    </EditDialog>
  );
}
