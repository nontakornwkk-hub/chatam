const PASTELS = ['#FBD9BC', '#D3EEDC', '#FFF1B8', '#D5E8F7', '#FDE0D6', '#EADFD6', '#DCD5F5', '#F9D9DE'];

/** สีแก้วและฝาที่เข้ากับพื้นแต่ละสี ลำดับเดียวกับ PASTELS */
const CUPS = [['#E8772E', '#5A3A22'], ['#4E9A5B', '#2C3A2A'], ['#E8772E', '#5A3A22'], ['#2F66A8', '#1C2B3F'], ['#D9604C', '#4A2320'], ['#8A5A3C', '#3B2618'], ['#6B4FC0', '#2B2340'], ['#CF5B7E', '#4A2030']] as const;
function indexOf(id: string): number {
  let sum = 0;
  for (const c of id) sum = (sum * 31 + c.codePointAt(0)!) >>> 0;
  return sum % PASTELS.length;
}
/** สีพื้นประจำเมนู คิดจากรหัส จึงได้สีเดิมทุกหน้าและทุกเครื่อง */
export const pastelOf = (id: string): string => PASTELS[indexOf(id)]!;
export const cupOf = (id: string) => CUPS[indexOf(id)]!;

/** ใช้เลือกภาพแทนของเมนูที่ยังไม่มีรูปด้วย */
export { isDrink } from '../domain/drinks';
