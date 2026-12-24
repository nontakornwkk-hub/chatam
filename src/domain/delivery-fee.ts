import type { DeliveryRules, Stop } from './delivery';
import { formatBaht, type Satang } from './money';

export type FeeQuote = {
  fee: Satang;
  /** unknown คือคิดตามระยะแต่ยังไม่รู้ระยะ จึงใช้ราคาเริ่มต้น */ why: 'flat' | 'km' | 'unknown' | 'free';
  /** ไกลเกินที่ตั้งไว้ */ far: boolean;
};

/** ค่าส่งของบิล goods คือยอดสินค้าหลังหักส่วนลด meters คือระยะถนนจากร้าน */
export function feeFor(rules: DeliveryRules, goods: Satang, meters: number | null): FeeQuote {
  const { km, fee, freeOver } = rules;
  const far = !!km && meters !== null && meters > km.max * 1000;
  if (freeOver && goods >= freeOver) return { fee: 0, why: 'free', far };
  if (!km) return { fee, why: 'flat', far };
  if (meters === null) return { fee, why: 'unknown', far };
  const over = Math.max(0, Math.ceil((meters - km.within * 1000) / 1000));
  return { fee: fee + over * km.perKm, why: 'km', far };
}

/** ที่มาของราคา ให้เจ้าของบอกลูกค้าได้ */
export function feeNote(rules: DeliveryRules, quote: FeeQuote, meters: number | null): string | null {
  const why = quote.why === 'free' ? `ซื้อครบ ${formatBaht(rules.freeOver!)} บาท ส่งฟรี` : quote.why === 'unknown' ? 'ยังไม่ได้คิดตามระยะ ใช้ราคาเริ่มต้น' : quote.why === 'km' ? `คิดจาก ${kmText(meters!)}` : null;
  return quote.far ? [why, `ไกลเกิน ${rules.km!.max} กม. ที่ตั้งไว้`].filter(Boolean).join(' · ') : why;
}

/** หมุดเปลี่ยนหลังจ่ายจนค่าส่งควรสูงกว่าที่เก็บ คืนส่วนที่ขาด 0 คือไม่ขาด */
export function feeShort(stop: Stop, rules: DeliveryRules): Satang {
  const { fee, meters = null, pinMeters = null } = stop.delivery;
  if (!rules.km || pinMeters === null) return 0;
  const goods = stop.total - fee;
  const now = feeFor(rules, goods, pinMeters).fee;
  // เจ้าของอาจตั้งใจคิดถูกกว่าตอนขาย จึงเตือนเมื่อราคาของหมุดใหม่แพงกว่าหมุดเดิมด้วย
  return now > feeFor(rules, goods, meters).fee ? Math.max(0, now - fee) : 0;
}

export const DAY_NAMES = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
/** สัปดาห์เริ่มวันจันทร์ */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export const kmText = (meters: number) => `${(meters / 1000).toFixed(1)} กม.`;

const before = (time: string, minutes: number) => {
  const at = (Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) - minutes + 1440) % 1440;
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
};

/** สรุปกติกาทั้งหมดเป็นประโยค ให้เจ้าของตรวจก่อนบันทึก */
export function rulesText({ times, capacity, fee, days, closeMin = 0, freeOver = 0, km }: DeliveryRules): string {
  const on = WEEK.filter((d) => days?.includes(d) ?? true);
  const when = on.length === 7 ? 'ส่งทุกวัน' : `ส่งวัน${on.map((d) => DAY_NAMES[d]).join(' ')}`;
  const rounds = times.length === 0 ? 'ยังไม่มีเวลาประจำ' : `รอบ ${times.join(', ')}${closeMin ? ` สั่งได้ถึง ${times.map((t) => before(t, closeMin)).join(', ')}` : ''}`;
  const price = fee ? `ค่าส่ง ${formatBaht(fee)} บาท` : km ? 'ค่าส่งเริ่มที่ 0 บาท' : 'ส่งฟรีทุกบิล';
  const far = km ? ` ${km.within ? `รวม ${km.within} กม. แรก เกินแล้ว` : ''}คิดเพิ่ม กม. ละ ${formatBaht(km.perKm)} บาท ไกลสุด ${km.max} กม.` : '';
  const free = freeOver && (fee || km) ? ` ซื้อครบ ${formatBaht(freeOver)} บาทส่งฟรี` : '';
  return `${when} ${rounds} รอบละไม่เกิน ${capacity} บิล ${price}${far}${free}`;
}
