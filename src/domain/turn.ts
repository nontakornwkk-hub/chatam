import type { Spot } from './delivery';
import { type Leg, metersBetween, type Path } from './route';

export type TurnKind = 'left' | 'right' | 'slight-left' | 'slight-right' | 'uturn' | 'roundabout';
/** จุดเลี้ยว at คือลำดับจุดบนเส้นของช่วงนั้น */
export type Turn = { at: number; kind: TurnKind; street: string };

const KINDS: Record<string, TurnKind> = {
  Left: 'left', SharpLeft: 'left', SlightLeft: 'slight-left', StayLeft: 'slight-left', ExitLeft: 'slight-left',
  Right: 'right', SharpRight: 'right', SlightRight: 'slight-right', StayRight: 'slight-right', ExitRight: 'slight-right',
  TurnAroundLeft: 'uturn', TurnAroundRight: 'uturn', Roundabout: 'roundabout',
};
/** ชื่อของ Geoapify ที่ไม่ต้องเลี้ยวคืน null */
export const turnKind = (type: string): TurnKind | null => KINDS[type] ?? null;

const WORDS: Record<TurnKind, string> = { left: 'เลี้ยวซ้าย', right: 'เลี้ยวขวา', 'slight-left': 'เบี่ยงซ้าย', 'slight-right': 'เบี่ยงขวา', uturn: 'กลับรถ', roundabout: 'เข้าวงเวียน' };
export const turnText = (t: Turn) => `${WORDS[t.kind]}${t.street && t.kind !== 'uturn' ? ` เข้า ${t.street}` : ''}`;
export const turnDistance = (meters: number) => (meters < 25 ? 'ตอนนี้' : meters < 950 ? `อีก ${Math.round(meters / 10) * 10} เมตร` : `อีก ${(meters / 1000).toFixed(1)} กม.`);

const spot = ([lng, lat]: [number, number]): Spot => ({ lat, lng });
/** จุดเลี้ยวข้างหน้าสองจุดแรก พร้อมระยะจากต้นเส้น */
export function turnsAhead(leg: Pick<Leg, 'path' | 'turns'>): (Turn & { meters: number; spot: Spot })[] {
  return (leg.turns ?? []).filter((t) => t.at > 0 && t.at < leg.path.length).slice(0, 2).map((t) => {
    let meters = 0;
    for (let i = 0; i < t.at; i++) meters += metersBetween(spot(leg.path[i]!), spot(leg.path[i + 1]!));
    return { ...t, meters, spot: spot(leg.path[t.at]!) };
  });
}

const LOOK_M = 25;
/** ทิศที่กำลังไป เป็นองศาจากทิศเหนือ มองไปข้างหน้าเล็กน้อยให้ไม่แกว่งตามเส้นหยัก */
export function headingOf(path: Path): number | null {
  const start = path[0];
  const end = path.find((p) => metersBetween(spot(start!), spot(p)) > LOOK_M) ?? path.at(-1);
  if (!start || !end || metersBetween(spot(start), spot(end)) < 3) return null;
  const east = (end[0] - start[0]) * Math.cos((start[1] * Math.PI) / 180);
  return (Math.atan2(east, end[1] - start[1]) * 180 / Math.PI + 360) % 360;
}
