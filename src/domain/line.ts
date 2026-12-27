import type { Satang } from './money';
import type { OrderStatus, ServiceType } from './order';
import type { Address } from './shop';

/** สิ่งที่เครื่องของร้านรู้เรื่อง LINE ตัวรหัสไม่เคยส่งกลับมา */
export type LineSettings = { hasSecret: boolean; hasToken: boolean; name: string; picture: string; /** เชื่อมและรับข้อความได้จริง */ ready: boolean; outOn: boolean; doneOn: boolean; outText: string; doneText: string;
  /** ช่อง LINE Login loginOk คือมีคนล็อกอินสำเร็จแล้ว */ hasLoginId: boolean; hasLoginSecret: boolean; loginOk: boolean };
/** token รหัสส่งใช้ไม่ได้ webhook ยังไม่เปิด Use webhook secret รหัสตรวจข้อความไม่ตรง local เปิดจากเครื่องที่ LINE เรียกไม่ถึง */
export type LineCheck = { problem: 'token' | 'webhook' | 'secret' | 'local' | null; used: number; /** null คือไม่จำกัด */ limit: number | null; /** เมนูใต้แชทที่เว็บนี้สร้างไว้ */ menu: boolean };
/** ปุ่มขอแจ้งเตือนฝั่งลูกค้า */
export type LineOffer = { id: string; linked: boolean };

/** ลูกค้าที่ล็อกอินอยู่ waiting คือเบอร์เป็นของสมาชิกเดิม รอเจ้าของยืนยัน points ว่างเมื่อร้านปิดแต้ม */
export type LineCustomer = { /** ชื่อที่ให้ร้านเรียก */ name: string; picture: string; state: 'new' | 'waiting' | 'member'; phone: string | null; points: number | null;
  addresses: Address[]; /** null คือร้านยังส่งแจ้งเตือนไม่ได้ */ alerts: boolean | null };
/** บิลเก่าของสมาชิกที่ลูกค้าเห็น */
export type PastBill = { id: string; queueNo: string; at: string; service: ServiceType; status: OrderStatus; items: string; total: Satang; unpaid: boolean; used: number; earned: number };
export type LineClaim = { userId: string; name: string; picture: string; memberName: string; phone: string };
/** ผลที่ติดมากับลิงก์ตอนกลับจาก LINE again คือกลับมาคนละเบราว์เซอร์ */
export type LoginResult = 'ok' | 'cancelled' | 'again' | 'failed';

export const LINE_TEXT_MAX = 200;
export const isLineSecret = (v: string) => /^[0-9a-f]{32}$/i.test(v);
export const isLoginId = (v: string) => /^\d{8,12}$/.test(v);
export const isLineToken = (v: string) => /^[\w+/=.-]{40,400}$/.test(v);

/** เปิดแชทร้านพร้อมข้อความที่มีรหัสบิล ลูกค้าแค่กดส่ง */
export const lineChatUrl = (lineId: string, code: string) => `https://line.me/R/oaMessage/${encodeURIComponent(lineId)}/?${encodeURIComponent(`รับแจ้งเตือน ${code}`)}`;
export const codeIn = (text: string) => /รับแจ้งเตือน\s+([0-9a-f-]{32,36})/i.exec(text)?.[1]?.toLowerCase() ?? null;
