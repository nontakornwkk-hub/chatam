import type { DeliveryRules, Spot } from '../../domain/delivery';
import { WEEK } from '../../domain/delivery-fee';
import { formatPhone, parsePhone } from '../../domain/member';
import { parseBaht } from '../../domain/money';
import { PRICE_PROBLEM } from '../menu/form-parts';

/** ค่าส่งและรอบส่งตามที่พิมพ์ ใช้ทั้งหน้าตั้งค่าและปุ่มตั้งค่าในหน้าจัดส่ง */
export type DeliveryForm = {
  times: string[]; /** เวลาที่เลือกไว้แต่ยังไม่กดเพิ่ม */ time: string; days: number[]; byKm: boolean; spot: Spot | null;
  capacity: string; close: string; fee: string; free: string; within: string; perKm: string; max: string; phone: string;
};
export type DeliveryProblems = Partial<Record<keyof DeliveryForm, string>>;
export type DeliveryFieldsProps = { form: DeliveryForm; problems: DeliveryProblems; set: (change: Partial<DeliveryForm>) => void };

export const deliveryForm = (rules: DeliveryRules, spot: Spot | null): DeliveryForm => ({
  times: rules.times, time: '', days: [...(rules.days ?? WEEK)].sort(), byKm: !!rules.km, spot,
  capacity: String(rules.capacity), close: String(rules.closeMin ?? 0), fee: String(rules.fee / 100), free: rules.freeOver ? String(rules.freeOver / 100) : '',
  within: String(rules.km?.within ?? 3), perKm: String((rules.km?.perKm ?? 500) / 100), max: String(rules.km?.max ?? 10), phone: rules.phone ? formatPhone(rules.phone) : '',
});

const price = (text: string) => { const v = parseBaht(text); return v !== null && v <= 1_000_000 ? v : null; };
const number = (text: string, min: number, max: number, whole = false) => {
  const v = text.trim();
  return (whole ? /^\d+$/ : /^\d+(\.\d)?$/).test(v) && Number(v) >= min && Number(v) <= max ? Number(v) : null;
};
/** เวลาที่เลือกไว้แต่ลืมกดเพิ่ม นับด้วย */
export const allTimes = ({ times, time }: DeliveryForm) => [...new Set(time ? [...times, time] : times)].sort();

/** rules เป็น null เมื่อมีช่องที่ยังไม่ถูก */
export function readDelivery(form: DeliveryForm): { rules: DeliveryRules | null; problems: DeliveryProblems } {
  const problems: DeliveryProblems = {};
  const need = <T,>(key: keyof DeliveryForm, value: T | null, problem: string) => { if (value === null) problems[key] = problem; return value; };
  const capacity = need('capacity', number(form.capacity, 1, 99, true), 'ใส่จำนวนเต็ม 1 ถึง 99');
  const closeMin = need('close', number(form.close, 0, 720, true), 'ใส่ 0 ถึง 720 นาที');
  const fee = need('fee', price(form.fee), PRICE_PROBLEM);
  const free = form.free.trim() === '' ? 0 : parseBaht(form.free);
  const freeOver = need('free', free !== null && free <= 100_000_000 ? free : null, PRICE_PROBLEM);
  const phone = need('phone', form.phone.trim() === '' ? '' : parsePhone(form.phone), 'ใส่เบอร์ไทย 9 หรือ 10 หลัก');
  if (form.days.length === 0) problems.days = 'เลือกอย่างน้อยหนึ่งวัน';
  let km: DeliveryRules['km'] = null;
  if (form.byKm) {
    const within = need('within', number(form.within, 0, 100), 'ใส่ตัวเลข เช่น 3 หรือ 2.5');
    const perKm = need('perKm', price(form.perKm), PRICE_PROBLEM);
    const max = need('max', number(form.max, 0.1, 200), 'ใส่ตัวเลข เช่น 10');
    if (within !== null && max !== null && max < within) problems.max = 'ต้องไม่น้อยกว่าระยะที่รวมไว้';
    if (!form.spot) problems.spot = 'คิดตามระยะต้องปักหมุดร้านก่อน';
    if (within !== null && perKm !== null && max !== null) km = { within, perKm, max };
  }
  // ยังไม่มีหมุดก็สรุปกติกาให้อ่านได้ แต่ยังบันทึกไม่ได้
  const blocked = Object.keys(problems).some((key) => key !== 'spot');
  return { problems, rules: blocked ? null : { times: allTimes(form), capacity: capacity!, fee: fee!, phone: phone!, days: form.days, closeMin: closeMin!, freeOver: freeOver!, km } };
}
