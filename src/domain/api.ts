import type { Satang } from './money';

/** รูปแบบข้อมูลที่เว็บและเซิร์ฟเวอร์ใช้ร่วมกัน */
export type Settings = { shopName: string; promptpayId: string; dayCutoff: string; warnMin: number; lateMin: number };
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
};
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
};
export type Bootstrap = Catalog & { serverNow: string };
export type CatalogRow =
  | { entity: 'category'; row: Category & { archived?: boolean } }
  | { entity: 'product'; row: Product & { archived?: boolean } }
  | { entity: 'optionGroup'; row: OptionGroup & { archived?: boolean } }
  | { entity: 'option'; row: Option & { archived?: boolean } };

export type OpResult = { applied: boolean; duplicate: boolean; queueNo: string; businessDay: string };
export type QueueVersion = { version: number; catalogVersion: number };
export type SalesReport = {
  net: Satang;
  bills: number;
  cash: Satang;
  promptpay: Satang;
  discounts: Satang;
  refunds: Satang;
  products: { name: string; qty: number; amount: Satang }[];
  hours: { hour: number; amount: Satang }[];
};
