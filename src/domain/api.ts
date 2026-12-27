import type { DeliveryRules, MapSettings, RoundRow } from './delivery';
import type { LineSettings } from './line';
import type { PointRules } from './member';
import type { Satang } from './money';
import type { ServiceType } from './order';
import type { Banner, PickupRules, Promo } from './shop';
import type { ShopTable } from './table';

/** รูปแบบข้อมูลที่เว็บและเซิร์ฟเวอร์ใช้ร่วมกัน */
export type Settings = { shopName: string; promptpayId: string; dayCutoff: string; warnMin: number; lateMin: number; points: PointRules; delivery?: DeliveryRules; map?: MapSettings; /** รับออเดอร์จากลูกค้าที่สแกน QR */ qrOpen?: boolean; line?: LineSettings; pickup?: PickupRules; promos?: Promo[]; banners?: Banner[] };
export type Device = { id: string; name: string; isMain: boolean };
export type Category = { id: string; name: string; sort: number };
export type Product = {
  id: string;
  categoryId: string;
  name: string;
  price: Satang;
  soldOut: boolean;
  imageId: string | null;
  sort: number;
  optionGroupIds: string[];
  /** คำอธิบายและป้ายที่ลูกค้าเห็น */
  detail?: string;
  badge?: ProductBadge;
};
export const BADGES = { new: 'ใหม่', value: 'คุ้ม' } as const;
export type ProductBadge = keyof typeof BADGES | '';
export type OptionGroup = {
  id: string;
  name: string;
  required: boolean;
  maxSelect: number;
  defaultOptionIds: string[];
  sort: number;
};
export type Option = { id: string; groupId: string; name: string; priceDelta: Satang; soldOut: boolean; sort: number };

export type Catalog = {
  settings: Settings;
  devices: Device[];
  categories: Category[];
  products: Product[];
  optionGroups: OptionGroup[];
  options: Option[];
  bestSellers: string[];
  /** ข้อมูลร้านที่เก็บไว้จากรุ่นก่อนไม่มีช่องนี้ */
  tables?: ShopTable[];
  /** รอบส่งพิเศษและรอบที่ออกแล้ว */
  rounds?: RoundRow[];
};
/** ส่วนของเมนูที่ใช้เลือกสินค้า ใช้ได้ทั้งหน้าขายและหน้าลูกค้า */
export type MenuData = Pick<Catalog, 'categories' | 'products' | 'optionGroups' | 'options'>;
export type Bootstrap = Catalog & { serverNow: string };
export type CatalogRow =
  | { entity: 'category'; row: Category & { archived?: boolean } }
  | { entity: 'product'; row: Product & { archived?: boolean } }
  | { entity: 'optionGroup'; row: OptionGroup & { archived?: boolean } }
  | { entity: 'option'; row: Option & { archived?: boolean } }
  | { entity: 'table'; row: ShopTable & { archived?: boolean } }
  | { entity: 'tableLayout'; row: { spots: { id: string; x: number; z: number }[] } };

export type OpResult = { applied: boolean; duplicate: boolean; queueNo: string; businessDay: string };
export type QueueVersion = { version: number; catalogVersion: number };
export type SalesReport = {
  net: Satang;
  bills: number;
  cash: Satang;
  promptpay: Satang;
  /** ขายแล้วแต่ลูกค้าติดหนี้ไว้ นับอยู่ใน net */
  credit: Satang;
  /** เงินที่รับชำระหนี้ในช่วงนี้ ไม่นับอยู่ใน net */
  debtPaid: { cash: Satang; promptpay: Satang };
  discounts: Satang;
  refunds: Satang;
  products: { name: string; qty: number; amount: Satang }[];
  options: { group: string; name: string; qty: number; amount: Satang }[];
  /** ยอดขายก่อนหักเงินคืน การคืนเงินไม่เกี่ยวกับว่าช่วงไหนขายดี */
  hours: { hour: number; amount: Satang }[];
  refundBills: number;
  services: { service: ServiceType; amount: Satang }[];
  members: { joined: number; net: Satang; top: { id: string; name: string; phone: string; bills: number; amount: Satang }[] };
  /** ยอดสุทธิของช่วงที่ใช้เทียบ */
  previousNet: Satang | null;
};
