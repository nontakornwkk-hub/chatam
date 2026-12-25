import { OfflineError, RejectedError, request } from '../backend';

export const shopCall = <T>(fn: string, args: object) =>
  request(`/api/shop/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) }) as Promise<T>;

const PROBLEMS: Record<string, string> = {
  MENU_CHANGED: 'เมนูหรือราคาเพิ่งเปลี่ยน ดูรายการอีกครั้งก่อนสั่ง',
  CLOSED: 'ร้านพักรับออเดอร์จากมือถืออยู่ สั่งที่เคาน์เตอร์ได้',
  TOO_MANY: 'โต๊ะนี้มีออเดอร์ที่ยังไม่จ่ายหลายรายการ แจ้งที่เคาน์เตอร์ได้เลย',
  NO_PROMPTPAY: 'ตอนนี้จ่ายพร้อมเพย์ไม่ได้ เลือกเงินสดแทน',
  BAD_LINK: 'QR นี้ใช้ไม่ได้แล้ว ขอ QR ใหม่จากร้าน',
  LINK_EXPIRED: 'ลิงก์นี้ใช้ไม่ได้แล้ว ขอลิงก์ใหม่จากร้านได้',
  PIN_LOCKED: 'คนส่งออกจากร้านแล้ว เปลี่ยนหมุดไม่ได้ โทรบอกร้านแทนได้',
  INVALID: 'จุดนี้ใช้ไม่ได้ เลือกจุดในประเทศไทย',
  LOGIN: 'เข้าสู่ระบบด้วย LINE ใหม่อีกครั้ง',
  NOT_OPEN: 'ร้านรับเรื่องออเดอร์นี้ไปแล้ว',
};
export const codeOf = (e: unknown) => (e instanceof RejectedError ? e.message : null);
export const problemOf = (e: unknown) =>
  PROBLEMS[codeOf(e) ?? ''] ?? (e instanceof OfflineError ? 'ต่อเน็ตไม่ได้ เช็กเน็ตแล้วลองอีกครั้ง' : 'ทำรายการไม่สำเร็จ ลองอีกครั้ง');
