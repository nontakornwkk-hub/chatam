import { OfflineError, RejectedError, request } from '../backend';

export const shopCall = <T>(fn: string, args: object) =>
  request(`/api/shop/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) }) as Promise<T>;

const PROBLEMS: Record<string, string> = {
  MENU_CHANGED: 'เมนูหรือราคาเพิ่งเปลี่ยน ดูรายการอีกครั้งก่อนสั่ง',
  PRICE_CHANGED: 'ยอดเพิ่งเปลี่ยน ดูยอดใหม่แล้วสั่งอีกครั้ง',
  CLOSED: 'ร้านพักรับออเดอร์จากมือถืออยู่ สั่งที่เคาน์เตอร์ได้',
  TOO_MANY: 'มีออเดอร์ที่ร้านยังไม่ได้รับหลายรายการ รอสักครู่หรือแจ้งร้านได้เลย',
  NO_PROMPTPAY: 'ตอนนี้จ่ายพร้อมเพย์ไม่ได้ เลือกจ่ายที่ร้านแทน',
  SLOT_FULL: 'รอบนี้เพิ่งเต็ม เลือกรอบอื่นได้เลย',
  SLOT_GONE: 'รอบนี้ปิดรับแล้ว เลือกรอบอื่นได้เลย',
  NEED_PIN: 'ปักหมุดที่ส่งก่อน ร้านจะได้คิดค่าส่งถูก',
  TOO_FAR: 'ที่อยู่นี้ไกลเกินระยะที่ร้านส่ง',
  BAD_IMAGE: 'เปิดรูปนี้ไม่ได้ เลือกรูปอื่น',
  NOTHING_DUE: 'โต๊ะนี้ไม่มียอดค้างแล้ว',
  SLIP_WAITING: 'ร้านกำลังเช็กสลิปก่อนหน้านี้อยู่',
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
