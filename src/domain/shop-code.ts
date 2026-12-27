export const CODE_MIN = 8;
export const CODE_MAX = 64;
/** ใส่ผิดครบจำนวนนี้ต้องรอ */
export const CODE_TRIES = 5;
export const CODE_WAIT_MIN = 15;

/** ช่องว่างหัวท้ายมากับการวาง ไม่ใช่ส่วนของรหัส */
export const cleanCode = (raw: string) => raw.normalize('NFKC').trim();
const digits = (text: string) => text.replace(/[\s-]/g, '');
/** ตัวอักษรเรียงกันทั้งรหัส เช่น 12345678 หรือ hgfedcba */
const runs = (code: string) => [1, -1].some((step) => [...code].every((c, i, all) => i === 0 || c.codePointAt(0)! - all[i - 1]!.codePointAt(0)! === step || (step === 1 && all[i - 1] === '9' && c === '0')));

/** ข้อความเมื่อรหัสเดาง่าย seen คือเลขที่ลูกค้าเห็นได้ เช่นเบอร์ร้านและพร้อมเพย์ */
export function codeProblem(raw: string, seen: string[] = []): string | null {
  const code = cleanCode(raw);
  if (code.length < CODE_MIN) return `ใส่อย่างน้อย ${CODE_MIN} ตัว`;
  if (code.length > CODE_MAX) return `ยาวได้ไม่เกิน ${CODE_MAX} ตัว`;
  if (new Set(code).size < 4 || runs(code)) return 'รหัสนี้เดาง่ายเกินไป ลองผสมตัวอักษรกับตัวเลข';
  if (seen.some((s) => s !== '' && digits(s) === digits(code))) return 'ห้ามใช้เบอร์ร้านหรือเลขพร้อมเพย์ เพราะลูกค้าเห็นได้';
  return null;
}
