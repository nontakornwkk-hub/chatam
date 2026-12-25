/** สิ่งที่เครื่องของร้านรู้เรื่อง LINE ตัวรหัสไม่เคยส่งกลับมา */
export type LineSettings = { hasSecret: boolean; hasToken: boolean; name: string; /** เชื่อมและรับข้อความได้จริง */ ready: boolean; outOn: boolean; doneOn: boolean; outText: string; doneText: string };
/** token รหัสส่งใช้ไม่ได้ webhook ยังไม่เปิด Use webhook secret รหัสตรวจข้อความไม่ตรง */
export type LineCheck = { problem: 'token' | 'webhook' | 'secret' | null; used: number; /** null คือไม่จำกัด */ limit: number | null };
/** ปุ่มขอแจ้งเตือนฝั่งลูกค้า */
export type LineOffer = { id: string; linked: boolean };

export const LINE_TEXT_MAX = 200;
export const isLineSecret = (v: string) => /^[0-9a-f]{32}$/i.test(v);
export const isLineToken = (v: string) => /^[\w+/=.-]{40,400}$/.test(v);

/** เปิดแชทร้านพร้อมข้อความที่มีรหัสบิล ลูกค้าแค่กดส่ง */
export const lineChatUrl = (lineId: string, code: string) => `https://line.me/R/oaMessage/${encodeURIComponent(lineId)}/?${encodeURIComponent(`รับแจ้งเตือน ${code}`)}`;
export const codeIn = (text: string) => /รับแจ้งเตือน\s+([0-9a-f-]{32,36})/i.exec(text)?.[1]?.toLowerCase() ?? null;
