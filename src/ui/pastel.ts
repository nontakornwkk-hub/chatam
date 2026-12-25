const PASTELS = ['#FBD9BC', '#D3EEDC', '#FFF1B8', '#D5E8F7', '#FDE0D6', '#EADFD6', '#DCD5F5', '#F9D9DE'];

/** สีพื้นประจำเมนู คิดจากรหัส จึงได้สีเดิมทุกหน้าและทุกเครื่อง */
export function pastelOf(id: string): string {
  let sum = 0;
  for (const c of id) sum = (sum * 31 + c.codePointAt(0)!) >>> 0;
  return PASTELS[sum % PASTELS.length]!;
}

/** ใช้เลือกภาพแทนของเมนูที่ยังไม่มีรูปด้วย */
export { isDrink } from '../domain/drinks';
