export const CODE_MIN = 6;
export const CODE_MAX = 64;
/** ใส่ผิดครบจำนวนนี้ต้องรอ */
export const CODE_TRIES = 5;
export const CODE_WAIT_MIN = 15;

/** ช่องว่างหัวท้ายมากับการวาง ไม่ใช่ส่วนของรหัส */
export const cleanCode = (raw: string) => raw.normalize('NFKC').trim();
const digits = (text: string) => text.replace(/[\s-]/g, '');
/** ตัวเลขเรียงกันทั้งรหัส เช่น 12345678 หรือ 9876543210 */
const runs = (code: string) => ['01234567890', '9876543210'].some((row) => row.repeat(2).includes(code) || row.includes(code));

/** รหัสใหม่เป็นตัวเลขล้วนเพราะหน้าเข้าร้านเป็นแป้นตัวเลข seen คือเลขที่ลูกค้าเห็นได้ เช่นเบอร์ร้านและพร้อมเพย์ */
export function codeProblem(raw: string, seen: string[] = []): string | null {
  const code = cleanCode(raw);
  if (/\D/.test(code)) return 'ใช้ตัวเลขเท่านั้น';
  if (code.length < CODE_MIN) return `ใส่อย่างน้อย ${CODE_MIN} ตัว`;
  if (code.length > CODE_MAX) return `ยาวได้ไม่เกิน ${CODE_MAX} ตัว`;
  if (new Set(code).size < 4 || runs(code)) return 'รหัสนี้เดาง่ายเกินไป ลองเลขที่ไม่เรียงและไม่ซ้ำกัน';
  if (seen.some((s) => s !== '' && digits(s) === digits(code))) return 'ห้ามใช้เบอร์ร้านหรือเลขพร้อมเพย์ เพราะลูกค้าเห็นได้';
  return null;
}
