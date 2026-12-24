export type Env = { DB: D1Database; OWNER_EMAIL?: string; /** ชื่อทีมและรหัสแอปใน Cloudflare Access */ ACCESS_TEAM?: string; ACCESS_AUD?: string; DEV_OWNER_EMAIL?: string };

/** ข้อมูลที่เซิร์ฟเวอร์ไม่รับ เครื่องลูกข่ายไม่ควรส่งซ้ำ */
export class Refused extends Error {
  constructor(readonly code: string, readonly status: 400 | 409 = 409) {
    super(code);
  }
}
