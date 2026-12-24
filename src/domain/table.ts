/** จำนวนที่นั่งมากสุดของโต๊ะแต่ละแบบ */
export const TABLE_KINDS = {
  camp: { name: 'แคมป์ปิ้ง', max: 6 },
  cafe: { name: 'กลมคาเฟ่', max: 5 },
  square: { name: 'ไม้สี่เหลี่ยม', max: 4 },
  bar: { name: 'บาร์สูง', max: 4 },
  picnic: { name: 'ม้านั่งยาว', max: 6 },
} as const;
export type TableKind = keyof typeof TABLE_KINDS;
export type ShopTable = { id: string; name: string; kind: TableKind; seats: number; sort: number; /** ตำแหน่งบนพื้นร้าน ไม่มีคือยังไม่เคยย้าย */ x?: number | null; z?: number | null };
/** ชื่อโต๊ะตอนขาย เก็บไว้กับบิล */
export type OrderTable = Pick<ShopTable, 'id' | 'name'>;

export const MAX_TABLES = 12;
export const tableLabel = (t: { name: string }) => `โต๊ะ ${t.name}`;
export const withKind = (t: ShopTable, kind: TableKind): ShopTable => ({ ...t, kind, seats: Math.min(t.seats, TABLE_KINDS[kind].max) });

/** โต๊ะใหม่ได้เลขว่างตัวแรก และใช้แบบเดียวกับโต๊ะล่าสุด */
export function newTable(tables: ShopTable[], id: string): ShopTable {
  const last = tables.at(-1);
  const names = new Set(tables.map((t) => t.name));
  let n = 1;
  while (names.has(String(n))) n++;
  return { id, name: String(n), kind: last?.kind ?? 'camp', seats: last?.seats ?? 4, sort: Math.max(-1, ...tables.map((t) => t.sort)) + 1 };
}
