export type Env = { DB: D1Database; OWNER_EMAIL?: string; /** ชื่อทีมและรหัสแอปใน Cloudflare Access */ ACCESS_TEAM?: string; ACCESS_AUD?: string; DEV_OWNER_EMAIL?: string;
  /** คีย์คำนวณเส้นทาง เป็น secret เท่านั้น ไม่มีก็ใช้แผนที่ได้แต่ไม่มีเส้นทาง */ GEOAPIFY_KEY?: string; /** ใช้ในเทสต์ */ ROUTE_URL?: string; LINE_URL?: string };
/** ที่อยู่ของเว็บที่ถูกเรียก และงานที่ทำต่อหลังตอบแล้ว */
export type Call = Env & { origin: string; /** คุกกี้ของลูกค้าที่ล็อกอินด้วย LINE */ session?: string; later: (work: Promise<unknown>) => void };

/** ข้อมูลที่เซิร์ฟเวอร์ไม่รับ เครื่องลูกข่ายไม่ควรส่งซ้ำ */
export class Refused extends Error {
  constructor(readonly code: string, readonly status: 400 | 409 = 409) {
    super(code);
  }
}
