import { type CartLine, type Discount, priceCart } from './cart';
import type { Satang } from './money';

/** ซื้อครบ earnPer ได้ 1 แต้ม ใช้ redeemPoints แต้ม ลด redeemValue */
export type PointRules = { on: boolean; earnPer: Satang; redeemPoints: number; redeemValue: Satang };
export type Member = { id: string; phone: string; name: string; points: number; bills: number; spent: Satang; joinedAt: string; lastAt: string | null; pinned: boolean; /** บัญชี LINE ที่ผูกไว้ */ line?: { name: string; picture: string } | null };
export const MEMBER_SORTS = ['recent', 'points', 'name'] as const;
export type MemberSort = (typeof MEMBER_SORTS)[number];
/** สมาชิกในบิลที่กำลังคีย์ balance เป็น null เมื่อเช็กไม่ได้เพราะไม่มีเน็ต */
export type BillMember = { phone: string; name: string; balance: number | null };
export type OrderMember = { phone: string; name: string; used: number; earned: number };

/** ตัดขีดและเว้นวรรค คืน null ถ้าไม่ใช่เบอร์ไทย */
export function parsePhone(text: string): string | null {
  const digits = text.replace(/[\s\-().]/g, '').replace(/^\+66/, '0');
  return /^0\d{8,9}$/.test(digits) ? digits : null;
}
export const formatPhone = (p: string) => (p.length === 10 ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : `${p.slice(0, 2)}-${p.slice(2, 5)}-${p.slice(5)}`);
export const memberName = (m: { name: string; phone: string }) => m.name || `สมาชิก ${m.phone.slice(-4)}`;

export type SalePrice = { subtotal: Satang; discount: Satang; total: Satang; member: OrderMember | null };
type Bill = { lines: CartLine[]; discount: Discount; member: BillMember | null; usePoints: boolean };

export type Redeem = 'ready' | 'offline' | 'points' | 'total';
/** แลกได้บิลละครั้ง และบิลต้องมียอดพอให้ลดได้เต็ม */
export function canRedeem(bill: Omit<Bill, 'usePoints'>, rules: PointRules): Redeem {
  if (bill.member?.balance == null) return 'offline';
  if (bill.member.balance < rules.redeemPoints) return 'points';
  return priceCart(bill.lines, bill.discount).total < rules.redeemValue ? 'total' : 'ready';
}

/** ยอดบิลรวมส่วนลดจากแต้ม แต้มใหม่คิดจากเงินที่จ่ายจริง */
export function priceSale(bill: Bill, rules: PointRules): SalePrice {
  const price = priceCart(bill.lines, bill.discount);
  if (!bill.member || !rules.on) return { ...price, member: null };
  const redeem = bill.usePoints && canRedeem(bill, rules) === 'ready';
  const reward = redeem ? rules.redeemValue : 0;
  const total = price.total - reward;
  return {
    subtotal: price.subtotal, discount: price.discount + reward, total,
    member: { phone: bill.member.phone, name: bill.member.name, used: redeem ? rules.redeemPoints : 0, earned: Math.floor(total / rules.earnPer) },
  };
}
