/** จำนวนเงินเป็นสตางค์ จำนวนเต็มเสมอ */
export type Satang = number;

export function formatBaht(v: Satang): string {
  const digits = v % 100 === 0 ? 0 : 2;
  return (v / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
