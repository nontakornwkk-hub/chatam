import type { Catalog, MenuData } from './api';
import type { CartLine } from './cart';
import type { LineOffer } from './line';
import type { PointRules } from './member';
import type { Satang } from './money';
import { groupsOf, makeLine, missingGroups, optionsOf } from './options';
import type { PayMethod } from './order';
import type { OrderTable } from './table';

/** สิ่งที่มือถือลูกค้าส่งมา ไม่มีราคาต่อรายการ เพราะร้านคิดจากเมนูเอง */
export type WantedLine = { productId: string; optionIds: string[]; qty: number; note: string };
export const MAX_LINES = 30;
export const MAX_QTY = 20;

export type ShopMenu = { open: boolean; shopName: string; table: string; promptpay: boolean; /** ล็อกอินด้วย LINE ได้ */ login: boolean; /** กติกาแต้ม ว่างเมื่อร้านปิดแต้ม */ points: PointRules | null } & MenuData & Pick<Catalog, 'bestSellers'>;

/** ออเดอร์ที่รอเจ้าของยืนยันเงิน claimed คือลูกค้าแจ้งว่าโอนแล้ว */
export type TableOrder = { id: string; table: OrderTable; lines: CartLine[]; note: string; total: Satang; payMethod: PayMethod; claimed: boolean; createdAt: string;
  /** ลูกค้าที่ล็อกอินด้วย LINE waiting คือรอยืนยันเบอร์ */ customer?: { name: string; picture: string; waiting: boolean } | null };

export type CustomerState = 'pay' | 'checking' | 'making' | 'done' | 'cancelled' | 'declined' | 'withdrawn' | 'expired';
export type CustomerOrder = {
  id: string; table: string; lines: CartLine[]; note: string; total: Satang; payMethod: PayMethod; state: CustomerState;
  queueNo: string | null; reason: string | null;
  /** ข้อความใน QR พร้อมเพย์ มีเฉพาะตอนที่ยังต้องจ่าย */
  payload: string | null; line: LineOffer | null;
};
export const isActive = (o: CustomerOrder) => o.state === 'pay' || o.state === 'checking' || o.state === 'making';

/** สร้างรายการจากเมนูปัจจุบัน คืน null ถ้ามีของหมด เลิกขาย หรือเลือกตัวเลือกไม่ถูกต้อง */
export function linesFrom(menu: MenuData, wanted: WantedLine[]): CartLine[] | null {
  const lines: CartLine[] = [];
  for (const w of wanted) {
    const product = menu.products.find((p) => p.id === w.productId && !p.soldOut);
    if (!product) return null;
    const groups = groupsOf(menu, product);
    const picks = groups.map((g) => optionsOf(menu, g).filter((o) => w.optionIds.includes(o.id)));
    if (picks.flat().length !== w.optionIds.length || picks.flat().some((o) => o.soldOut)) return null;
    if (picks.some((p, i) => p.length > groups[i]!.maxSelect) || missingGroups(menu, product, w.optionIds).length > 0) return null;
    lines.push(makeLine(menu, w.productId, w.optionIds, w.qty, w.note));
  }
  return lines;
}
