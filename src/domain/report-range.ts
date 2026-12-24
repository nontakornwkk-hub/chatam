export type Range = { from: string; to: string };
export type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

const DAY = 86400000;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

export function presetRange(preset: Exclude<Preset, 'custom'>, today: string): Range {
  if (preset === 'yesterday') return { from: addDays(today, -1), to: addDays(today, -1) };
  return { from: preset === 'week' ? addDays(today, -6) : preset === 'month' ? `${today.slice(0, 8)}01` : today, to: today };
}

/** ช่วงก่อนหน้าที่ยาวเท่ากัน ถ้าวันสุดท้ายยังไม่จบ ให้ตัดที่เวลาเดียวกัน */
export function previousRange(range: Range, preset: Preset, today: string, now: Date): { fromDay: string; toDay: string; until?: string; label: string } {
  const length = daysBetween(range.from, range.to) + 1;
  let from = addDays(range.from, -length);
  let to = addDays(range.to, -length);
  if (preset === 'month') {
    const lastOfPrevious = addDays(range.from, -1);
    from = `${lastOfPrevious.slice(0, 8)}01`;
    const sameDay = addDays(from, length - 1);
    to = sameDay < lastOfPrevious ? sameDay : lastOfPrevious;
  }
  const label = preset === 'today' ? 'เมื่อวานเวลาเดียวกัน' : preset === 'month' ? 'เดือนก่อนช่วงเดียวกัน' : length === 1 ? 'วันก่อนหน้า' : `${length} วันก่อนหน้า`;
  return { fromDay: from, toDay: to, ...(range.to === today ? { until: new Date(now.getTime() - daysBetween(to, range.to) * DAY).toISOString() } : {}), label };
}

/** เรียงตั้งแต่เวลาเริ่มวัน และเติมชั่วโมงที่ไม่มียอดระหว่างนั้น */
export function fillHours(hours: { hour: number; amount: number }[], cutoff: string): { hour: number; amount: number }[] {
  if (hours.length === 0) return [];
  const start = Number(cutoff.slice(0, 2));
  const at = new Map(hours.map((h) => [(h.hour - start + 24) % 24, h.amount]));
  const [first, last] = [Math.min(...at.keys()), Math.max(...at.keys())];
  return Array.from({ length: last - first + 1 }, (_, i) => ({ hour: (first + i + start) % 24, amount: at.get(first + i) ?? 0 }));
}
