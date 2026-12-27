import { type CartLine, type Discount, lineTotal, priceCart } from './cart';
import { formatBaht, type Satang } from './money';

export type PointMode = 'baht' | 'cup';
/** แบบ baht ซื้อครบ earnPer ได้ 1 แต้ม ใช้ redeemPoints แต้ม ลด redeemValue แบบ cup ได้แก้วละ 1 แต้ม ครบ cups แต้มฟรี 1 แก้ว ข้อมูลร้านที่เก็บไว้จากรุ่นก่อนไม่มีสองช่องท้าย */
export type PointRules = { on: boolean; earnPer: Satang; redeemPoints: number; redeemValue: Satang; mode?: PointMode; cups?: number };
export const modeOf = (rules: PointRules): PointMode => rules.mode ?? 'baht';
/** แต้มที่ต้องมีจึงแลกได้ */
export const needOf = (rules: PointRules) => (rules.mode === 'cup' ? rules.cups ?? 10 : rules.redeemPoints);
export const rewardText = (rules: PointRules) => (rules.mode === 'cup' ? 'ฟรี 1 แก้ว' : `ลด ${formatBaht(rules.redeemValue)} บาท`);
export const earnText = (rules: PointRules) => (rules.mode === 'cup' ? 'เครื่องดื่ม 1 แก้ว ได้ 1 แต้ม' : `ซื้อครบ ${formatBaht(rules.earnPer)} บาท ได้ 1 แต้ม`);
export type Member = { id: string; phone: string; name: string; points: number; bills: number; spent: Satang; joinedAt: string; lastAt: string | null; pinned: boolean; /** บัญชี LINE ที่ผูกไว้ */ line?: { name: string; picture: string } | null; /** ยอดค้าง ติดลบคือจ่ายเกินไว้ */ debt: Satang };
/** เงินที่สมาชิกจ่ายหนี้หนึ่งครั้ง today คือยังยกเลิกได้ */
export type DebtPayment = { id: string; at: string; cash: Satang; promptpay: Satang; today: boolean };
export const MEMBER_SORTS = ['recent', 'points', 'name'] as const;
export type MemberSort = (typeof MEMBER_SORTS)[number];
/** สมาชิกในบิลที่กำลังคีย์ balance เป็น null เมื่อเช็กไม่ได้เพราะไม่มีเน็ต */
export type BillMember = { phone: string; name: string; balance: number | null; /** ยอดค้าง ไม่มีเมื่อเช็กไม่ได้ */ debt?: Satang };
export type OrderMember = { phone: string; name: string; used: number; earned: number; /** ไม่มีคือแบบบาท */ kind?: PointMode };

/** ตัดขีดและเว้นวรรค คืน null ถ้าไม่ใช่เบอร์ไทย */
export function parsePhone(text: string): string | null {
  const digits = text.replace(/[\s\-().]/g, '').replace(/^\+66/, '0');
  return /^0\d{8,9}$/.test(digits) ? digits : null;
}
export const formatPhone = (p: string) => (p.length === 10 ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : `${p.slice(0, 2)}-${p.slice(2, 5)}-${p.slice(5)}`);
export const memberName = (m: { name: string; phone: string }) => m.name || `สมาชิก ${m.phone.slice(-4)}`;

export type SalePrice = { subtotal: Satang; discount: Satang; total: Satang; member: OrderMember | null };
type Bill = { lines: CartLine[]; discount: Discount; member: BillMember | null; usePoints: boolean };

const NO_DRINKS: ReadonlySet<string> = new Set();
/** แก้วที่ถูกที่สุดในบิล ใช้เป็นแก้วฟรี 0 คือไม่มีเครื่องดื่ม */
const freeCup = (lines: CartLine[], drinks: ReadonlySet<string>) => {
  const cups = lines.filter((l) => drinks.has(l.productId)).map((l) => lineTotal({ ...l, qty: 1 }));
  return cups.length > 0 ? Math.min(...cups) : 0;
};
/** แต้มที่ได้จากบิล paid คือเงินค่าสินค้าที่จ่ายจริง free คือได้แก้วฟรีในบิลนี้ */
export const earnedFrom = (rules: PointRules, lines: CartLine[], paid: Satang, drinks: ReadonlySet<string>, free = false) =>
  rules.mode === 'cup' ? Math.max(0, lines.reduce((n, l) => n + (drinks.has(l.productId) ? l.qty : 0), 0) - +free) : Math.floor(paid / rules.earnPer);

export type Redeem = 'ready' | 'offline' | 'points' | 'total';
/** แลกได้บิลละครั้ง และบิลต้องมียอดพอให้ลดได้เต็ม แบบแก้วต้องมีเครื่องดื่มในบิล drinks คือรหัสเมนูที่เป็นเครื่องดื่ม */
export function canRedeem(bill: Omit<Bill, 'usePoints'>, rules: PointRules, drinks = NO_DRINKS): Redeem {
  if (bill.member?.balance == null) return 'offline';
  if (bill.member.balance < needOf(rules)) return 'points';
  const { total } = priceCart(bill.lines, bill.discount);
  if (rules.mode === 'cup') return total > 0 && freeCup(bill.lines, drinks) > 0 ? 'ready' : 'total';
  return total < rules.redeemValue ? 'total' : 'ready';
}

/** ยอดบิลรวมส่วนลดจากแต้ม แต้มใหม่คิดจากเงินที่จ่ายจริง */
export function priceSale(bill: Bill, rules: PointRules, drinks = NO_DRINKS): SalePrice {
  const price = priceCart(bill.lines, bill.discount);
  if (!bill.member || !rules.on) return { ...price, member: null };
  const redeem = bill.usePoints && canRedeem(bill, rules, drinks) === 'ready';
  const reward = !redeem ? 0 : rules.mode === 'cup' ? Math.min(price.total, freeCup(bill.lines, drinks)) : rules.redeemValue;
  const total = price.total - reward;
  return {
    subtotal: price.subtotal, discount: price.discount + reward, total,
    member: { phone: bill.member.phone, name: bill.member.name, used: redeem ? needOf(rules) : 0, earned: earnedFrom(rules, bill.lines, total, drinks, redeem), ...(rules.mode === 'cup' && { kind: 'cup' as const }) },
  };
}
