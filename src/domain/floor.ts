import type { ShopTable } from './table';

/** จุดกลางโต๊ะบนพื้นร้าน x วัดจากกลางร้าน z วัดจากขอบหลังร้านที่มีเคาน์เตอร์ */
export type Spot = { x: number; z: number };
export type Floor = { spots: Map<string, Spot>; width: number; depth: number };

const GAP = { x: 4.55, z: 3.95 };
const FIRST_Z = 4.575;
/** ระยะที่เก้าอี้ของสองโต๊ะไม่ซ้อนกัน */
const APART = { x: 3.7, z: 2.8 };
const LIMIT = { x: 12, minZ: 3.4, maxZ: 22 };

const clash = (a: Spot, b: Spot) => ((a.x - b.x) / APART.x) ** 2 + ((a.z - b.z) / APART.z) ** 2 < 0.99;

export function floorSize(spots: Iterable<Spot>): { width: number; depth: number } {
  let [side, front] = [GAP.x / 2, FIRST_Z];
  for (const s of spots) [side, front] = [Math.max(side, Math.abs(s.x)), Math.max(front, s.z)];
  return { width: side * 2 + 5.55, depth: front + 2.575 };
}

/** ยังไม่เคยย้ายเลยให้เรียงตามรูปจอ ถ้าเคยย้ายแล้วใช้ตำแหน่งนั้นทุกเครื่อง โต๊ะใหม่ลงช่องว่างช่องแรก */
export function placeTables(tables: ShopTable[], cols: number): Floor {
  const spots = new Map<string, Spot>();
  for (const t of tables) if (typeof t.x === 'number' && typeof t.z === 'number') spots.set(t.id, { x: t.x, z: t.z });
  if (spots.size === 0) {
    tables.forEach((t, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, tables.length - row * cols);
      spots.set(t.id, { x: (i % cols - (inRow - 1) / 2) * GAP.x, z: FIRST_Z + row * GAP.z });
    });
  } else {
    for (const t of tables) {
      for (let i = 0; !spots.has(t.id); i++) {
        const spot = { x: (i % 3 - 1) * GAP.x, z: FIRST_Z + Math.floor(i / 3) * GAP.z };
        if (![...spots.values()].some((s) => clash(s, spot))) spots.set(t.id, spot);
      }
    }
  }
  return { spots, ...floorSize(spots.values()) };
}

/** ที่ใกล้ที่สุดที่วางได้โดยไม่ทับโต๊ะอื่น null คือไม่มีที่ */
export function settle(want: Spot, others: Spot[]): Spot | null {
  const inside = (s: Spot): Spot => ({ x: Math.min(LIMIT.x, Math.max(-LIMIT.x, s.x)), z: Math.min(LIMIT.maxZ, Math.max(LIMIT.minZ, s.z)) });
  let spot = inside(want);
  for (let i = 0; i < 10; i++) {
    const other = others.find((o) => clash(o, spot));
    if (!other) return { x: Math.round(spot.x * 100) / 100, z: Math.round(spot.z * 100) / 100 };
    const [dx, dz] = [(spot.x - other.x) / APART.x, (spot.z - other.z) / APART.z];
    const length = Math.hypot(dx, dz);
    const [ux, uz] = length < 0.01 ? [1, 0] : [dx / length, dz / length];
    spot = inside({ x: other.x + ux * APART.x, z: other.z + uz * APART.z });
  }
  return null;
}
