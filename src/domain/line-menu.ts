import type { Settings } from './api';
import { SHOP_CODE } from './shop';

/** ขนาดรูปที่ LINE รับ แบบเตี้ย เหลือที่ให้แชท */
export const MENU_SIZE = { width: 2500, height: 843 };
export const MENU_BAR = 'เมนูร้าน';
export const MENU_IMAGE_MAX = 1_000_000;
/** หน้าที่เปิดจากปุ่มใน LINE ได้ */
export const OPENS = ['orders', 'points'] as const;
export type Opens = (typeof OPENS)[number];

export type MenuTile = { key: 'order' | Opens; label: string; /** ข้อความในรูป ตัดบรรทัดเองเพราะปุ่มแคบ */ lines: string[]; hint: string; icon: 'menu' | 'receipt' | 'star'; tone: 'brand' | 'butter' | 'sky'; path: string; x: number; y: number; width: number; height: number };

/** แต้มใช้ได้เมื่อเปิดระบบแต้มและลูกค้าเข้าด้วย LINE ได้ ปุ่มที่กดแล้วไม่มีอะไรจึงไม่ขึ้น */
export const menuHasPoints = (s: Pick<Settings, 'points' | 'line'>) => s.points.on && !!s.line?.hasLoginId && !!s.line.hasLoginSecret;

/** รูปกับพื้นที่กดใช้ตารางเดียวกัน จึงไม่มีทางเหลื่อมกัน สั่งอาหารกว้างครึ่งหนึ่งเสมอ */
export function menuTiles(points: boolean): MenuTile[] {
  const home = `/t/${SHOP_CODE}`;
  const half = MENU_SIZE.width / 2;
  const rest = [
    { key: 'orders', label: 'ออเดอร์ของฉัน', lines: ['ออเดอร์', 'ของฉัน'], hint: '', icon: 'receipt', tone: 'butter', path: `${home}?open=orders` },
    ...(points ? [{ key: 'points', label: 'แต้มสะสม', lines: ['แต้ม', 'สะสม'], hint: '', icon: 'star', tone: 'sky', path: `${home}?open=points` } as const] : []),
  ] as const;
  const width = half / rest.length;
  return [
    { key: 'order', label: 'สั่งอาหาร', lines: ['สั่งอาหาร'], hint: 'สั่งล่วงหน้า เลือกเวลาได้', icon: 'menu', tone: 'brand', path: home, x: 0, y: 0, width: half, height: MENU_SIZE.height },
    ...rest.map((t, i) => ({ ...t, lines: [...t.lines], x: half + i * width, y: 0, width, height: MENU_SIZE.height })),
  ];
}
