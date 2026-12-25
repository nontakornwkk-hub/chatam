const ZONE = { timeZone: 'Asia/Bangkok' } as const;
export const clock = (at: string | number | Date) => new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', ...ZONE });
const dayKey = (at: string | number | Date) => new Date(at).toLocaleDateString('en-CA', ZONE);
/** วันนี้ พรุ่งนี้ เมื่อวาน หรือวันที่ */
export function dayName(at: string, now: number = Date.now()): string {
  const key = dayKey(at);
  if (key === dayKey(now)) return 'วันนี้';
  if (key === dayKey(now + 86400_000)) return 'พรุ่งนี้';
  if (key === dayKey(now - 86400_000)) return 'เมื่อวาน';
  return new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', ...ZONE });
}
