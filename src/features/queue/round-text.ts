const ZONE = { timeZone: 'Asia/Bangkok' } as const;
const dayOf = (at: string | number) => new Date(at).toLocaleDateString('en-CA', ZONE);
/** เวลาของรอบ ใส่วันที่เมื่อไม่ใช่วันนี้ */
export function roundText(at: string, now = Date.now()): string {
  const time = new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', ...ZONE });
  if (dayOf(at) === dayOf(now)) return time;
  return `${dayOf(at) === dayOf(now + 86400_000) ? 'พรุ่งนี้' : new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', ...ZONE })} ${time}`;
}
