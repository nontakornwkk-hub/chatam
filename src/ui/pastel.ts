const PASTELS = ['#FBD9BC', '#D3EEDC', '#FFF1B8', '#D5E8F7', '#FDE0D6', '#EADFD6', '#DCD5F5', '#F9D9DE'];

/** สีพื้นประจำเมนู คิดจากรหัส จึงได้สีเดิมทุกหน้าและทุกเครื่อง */
export function pastelOf(id: string): string {
  let sum = 0;
  for (const c of id) sum = (sum * 31 + c.codePointAt(0)!) >>> 0;
  return PASTELS[sum % PASTELS.length]!;
}

/** ใช้เลือกภาพแทนของเมนูที่ยังไม่มีรูป "ขนม" มีคำว่า "นม" อยู่ข้างในจึงต้องตัดออกก่อน */
export const isDrink = (category: string | undefined) => /เครื่องดื่ม|ชา|กาแฟ|นม|โกโก้|ปั่น/.test((category ?? '').replaceAll('ขนม', ''));
