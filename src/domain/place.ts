import type { Spot } from './delivery';

/** ชนิดสถานที่บนแผนที่ ลำดับนี้ใช้เป็นเลขในไฟล์ places.json ห้ามสลับ เพิ่มต่อท้ายได้ */
export const PLACE_KINDS = ['food', 'cafe', 'shop', 'stay', 'health', 'school', 'faith', 'office', 'car', 'fun', 'service'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];
/** rank 1 เห็นตั้งแต่ซูมไกล 3 เห็นเมื่อซูมใกล้ */
export type Place = Spot & { id: string; name: string; kind: PlaceKind; rank: 1 | 2 | 3 };
/** สิ่งที่เจ้าของเพิ่มหรือแก้ id ตรงกับข้อมูลตั้งต้นคือแก้ทับ */
export type PlaceEdit = Spot & { id: string; name: string; kind: PlaceKind; hidden: boolean };
export type PlaceRow = [id: string, name: string, kind: number, rank: number, lat: number, lng: number];
/** กรอบของข้อมูลตั้งต้น คลุมอำเภอสะเดา */
export const PLACES_AREA = { south: 6.45, west: 100.28, north: 6.85, east: 100.56 };

export const readPlaces = (rows: PlaceRow[]): Place[] =>
  rows.map(([id, name, kind, rank, lat, lng]) => ({ id, name, kind: PLACE_KINDS[kind]!, rank: rank as Place['rank'], lat, lng }));

/** ที่เจ้าของเพิ่มเองอยู่ก่อนและสำคัญที่สุด ร้านข้าง ๆ จะได้ไม่บัง */
export function mergePlaces(base: Place[], edits: PlaceEdit[]): Place[] {
  const changed = new Map(edits.map((e) => [e.id, e]));
  const known = new Set(base.map((p) => p.id));
  const apply = ({ hidden, ...e }: PlaceEdit, rank: Place['rank']): Place[] => (hidden ? [] : [{ ...e, rank }]);
  return [
    ...edits.filter((e) => !known.has(e.id)).flatMap((e) => apply(e, 1)),
    ...base.flatMap((p) => { const e = changed.get(p.id); return e ? apply(e, p.rank) : [p]; }),
  ];
}

/** สิ่งที่ต้องส่งเมื่อบันทึก แก้จนเหมือนข้อมูลตั้งต้นคือเลิกแก้ */
export function placeCall(base: Place | undefined, next: PlaceEdit): ['remove_place', { id: string }] | ['save_place', PlaceEdit] {
  const same = base && !next.hidden && (['name', 'kind', 'lat', 'lng'] as const).every((k) => base[k] === next[k]);
  return same ? ['remove_place', { id: next.id }] : ['save_place', next];
}

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, '');
/** ชื่อที่ขึ้นต้นตรงกับคำค้นมาก่อน */
export function findPlaces<T extends { name: string }>(places: T[], query: string, limit: number): T[] {
  const q = plain(query);
  if (!q) return [];
  const hits = places.map((p) => ({ p, at: plain(p.name).indexOf(q) })).filter((h) => h.at >= 0);
  return hits.sort((a, b) => Math.min(a.at, 1) - Math.min(b.at, 1) || a.p.name.localeCompare(b.p.name, 'th')).slice(0, limit).map((h) => h.p);
}
