/** จำนวนเงินเป็นสตางค์ จำนวนเต็มเสมอ */
export type Satang = number;

export function formatBaht(v: Satang): string {
  const digits = v % 100 === 0 ? 0 : 2;
  return (v / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** มีเครื่องหมายบาทและทศนิยมสองตำแหน่งเสมอ ใช้ในหน้าชำระเงินที่ตัวเลขเปลี่ยนตลอด */
export const bahtExact = (v: Satang) => `฿${(v / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** อ่านจำนวนบาทที่พิมพ์ คืน null ถ้าไม่ใช่จำนวนเงิน */
export function parseBaht(text: string): Satang | null {
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text.trim().replaceAll(',', ''));
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}
