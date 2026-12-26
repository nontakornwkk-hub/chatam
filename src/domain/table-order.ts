import type { Catalog, MenuData } from './api';
import type { CartLine } from './cart';
import type { LineOffer } from './line';
import type { PointRules } from './member';
import type { Satang } from './money';
import { groupsOf, makeLine, missingGroups, optionsOf } from './options';
import type { PayMethod } from './order';
import type { MapSettings } from './delivery';
import type { AskKind, Banner, Contact, OrderKind, PickupRules, Slots } from './shop';
import type { OrderTable } from './table';

/** สิ่งที่มือถือลูกค้าส่งมา ไม่มีราคาต่อรายการ เพราะร้านคิดจากเมนูเอง */
export type WantedLine = { productId: string; optionIds: string[]; qty: number; note: string };
export const MAX_LINES = 30;
export const MAX_QTY = 20;

export type ShopMenu = { open: boolean; shopName: string; phone: string; /** ว่างคือร้านออนไลน์ */ table: string; seats: number; promptpay: boolean; /** ล็อกอินด้วย LINE ได้ */ login: boolean; /** กติกาแต้ม ว่างเมื่อร้านปิดแต้ม */ points: PointRules | null;
  /** มีเฉพาะร้านออนไลน์ */ online: OnlineShop | null } & MenuData & Pick<Catalog, 'bestSellers'>;
export type OnlineShop = { slots: Slots; pickup: PickupRules; /** ค่าส่งเริ่มต้น */ fee: Satang; freeOver: Satang; byKm: boolean; banners: Banner[]; /** มีโค้ดส่วนลดที่ยังไม่หมดอายุ */ promo: boolean; map: MapSettings };

/** ออเดอร์ที่รอเจ้าของกดรับ claimed คือลูกค้าแนบสลิปแล้ว */
export type TableOrder = { id: string; kind: OrderKind; table: OrderTable; lines: CartLine[]; note: string; discount: Satang; fee: Satang; total: Satang; payMethod: PayMethod; claimed: boolean; createdAt: string;
  contact: Contact | null; slot: { day: string; time: string; at: string } | null; promo: string; pointsUsed: number;
  /** ลูกค้าที่ล็อกอินด้วย LINE waiting คือรอยืนยันเบอร์ */ customer?: { name: string; picture: string; waiting: boolean } | null };

export type CustomerState = 'checking' | 'making' | 'done' | 'cancelled' | 'declined' | 'withdrawn' | 'expired';
export type CustomerOrder = {
  id: string; kind: OrderKind; table: string; lines: CartLine[]; note: string; discount: Satang; fee: Satang; total: Satang; payMethod: PayMethod; state: CustomerState;
  queueNo: string | null; reason: string | null; createdAt: string; doneAt: string | null; paid: boolean; /** แนบสลิปแล้ว */ slip: boolean;
  slot: { time: string; at: string } | null;
  /** งานที่อยู่ก่อนหน้าและเวลาที่น่าจะได้ มีเฉพาะมารับเองที่ยังไม่เสร็จ */ ahead: number | null; readyAt: string | null;
  /** รหัสติดตามการส่ง มีเมื่อร้านรับแล้ว */ track: string | null;
  line: LineOffer | null;
};
export const isActive = (o: CustomerOrder) => o.state === 'checking' || o.state === 'making';

/** ทุกออเดอร์ของโต๊ะที่ยังไม่จ่าย และที่มือถือเครื่องนี้สั่ง */
export type TableView = {
  orders: CustomerOrder[]; /** เฉพาะที่ร้านรับแล้วและยังไม่จ่าย */ total: Satang; earned: number; payload: string | null;
  /** คำขอที่ร้านยังไม่ได้จัดการ */ asks: AskKind[]; /** ร้านเช็กแล้วยังไม่เห็นเงินจากสลิปล่าสุด */ refused: boolean;
};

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
