/** ติดต่อเซิร์ฟเวอร์ไม่ได้ชั่วคราว ลองใหม่ได้ */
export class OfflineError extends Error {}
/** ยังไม่ล็อกอินหรือล็อกอินหมดอายุ */
export class AuthError extends Error {
  /** access คือติดหน้าล็อกอินของ Cloudflare ก่อนถึงร้าน code คือต้องใส่รหัสร้าน */
  constructor(message: string, readonly by: 'access' | 'code' = 'code') {
    super(message);
  }
}
/** เซิร์ฟเวอร์ไม่รับข้อมูลนี้ ส่งซ้ำก็ไม่ผ่าน */
export class RejectedError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export type Change = { queue: boolean; catalog: boolean };
export type Connection = 'online' | 'offline' | 'login';

export interface Backend {
  call<T>(fn: string, args?: Record<string, unknown>): Promise<T>;
  uploadImage(id: string, file: Blob): Promise<void>;
  onQueueChange(cb: (change: Change) => void | Promise<void>, onConnection?: (c: Connection) => void): () => void;
  signIn(): void;
  /** ใส่รหัสร้านให้เครื่องนี้ */
  enter(code: string): Promise<void>;
  /** ออกจากบัญชีที่เข้าร้านไม่ได้ แล้วเลือกใหม่ */
  switchAccount(): void;
  signOut(): Promise<void>;
}
