const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000; // ไทยไม่มีการปรับเวลาตามฤดู

/** วันขายตามเวลาไทย ยอดก่อนเวลาตัดวันนับเป็นของวันก่อนหน้า */
export function businessDay(at: Date, cutoff: string): string {
  const [h = 0, m = 0] = cutoff.split(':').map(Number);
  return new Date(at.getTime() + BANGKOK_OFFSET_MS - (h * 60 + m) * 60000).toISOString().slice(0, 10);
}
