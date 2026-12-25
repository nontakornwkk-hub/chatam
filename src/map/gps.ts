import type { Spot } from '../domain/delivery';

export type Fix = Spot & { /** อาจคลาดได้กี่เมตร */ accuracy: number };
export type GpsEnd = 'done' | 'denied' | 'lost';
/** แม่นเท่านี้ไม่ต้องรอต่อ */
const GOOD_M = 10;
/** ค่าแรกของมือถือมักหยาบ รอให้นิ่งอีกเท่านี้ */
const SETTLE_MS = 5000;
const GIVE_UP_MS = 15_000;
/** ตำแหน่งที่เครื่องเพิ่งหาไว้ใช้เป็นค่าแรกได้ ไม่ต้องรอดาวเทียม */
const RECENT_MS = 15_000;

/** อ่านตำแหน่งต่อเนื่อง ส่งต่อเฉพาะค่าที่แม่นขึ้น แล้วหยุดเอง คืนฟังก์ชันหยุดก่อนเวลา ซึ่งจะไม่เรียก onEnd */
export function watchBest(gps: Pick<Geolocation, 'getCurrentPosition' | 'watchPosition' | 'clearWatch'>, onFix: (fix: Fix) => void, onEnd: (end: GpsEnd) => void): () => void {
  let best = Infinity;
  let over = false;
  let watch: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    over = true;
    clearTimeout(timer);
    if (watch !== null) gps.clearWatch(watch);
  };
  const end = (why: GpsEnd) => { if (!over) { stop(); onEnd(why); } };
  timer = setTimeout(() => end('lost'), GIVE_UP_MS);
  const take = ({ coords: c }: GeolocationPosition) => {
    if (over || c.accuracy >= best) return;
    if (best === Infinity) { clearTimeout(timer); timer = setTimeout(() => end('done'), SETTLE_MS); }
    best = c.accuracy;
    onFix({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy });
    if (best <= GOOD_M) end('done');
  };
  // จาก Wi-Fi และเสาสัญญาณ หยาบกว่าแต่มาเร็ว พลาดก็รอ GPS ต่อ
  gps.getCurrentPosition(take, () => undefined, { enableHighAccuracy: false, timeout: GIVE_UP_MS, maximumAge: RECENT_MS });
  watch = gps.watchPosition(take, (e) => {
    if (e.code === 1) end('denied');
    else if (best === Infinity) end('lost');
  }, { enableHighAccuracy: true, timeout: GIVE_UP_MS, maximumAge: 0 });
  if (over) gps.clearWatch(watch); // จบไปแล้วตั้งแต่ก่อนได้เลข
  return stop;
}

/** รัศมีเป็นพิกเซลของระยะเมตรที่ซูมนี้ (แผนที่ใช้ภาพ 512) */
export const pixelsOf = (meters: number, lat: number, zoom: number) => (meters * 2 ** zoom) / (78271.517 * Math.cos((lat * Math.PI) / 180));
