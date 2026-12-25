-- รูปบัญชี LINE ของร้าน และช่อง LINE Login รหัสลับห้ามส่งออกจากเซิร์ฟเวอร์
ALTER TABLE settings ADD COLUMN line_picture TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN line_login_id TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN line_login_secret TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN line_login_ok INTEGER NOT NULL DEFAULT 0;
-- ลูกค้าที่ล็อกอินด้วย LINE claim_phone คือเบอร์ของสมาชิกเดิมที่รอเจ้าของยืนยัน
CREATE TABLE line_customers (user_id TEXT PRIMARY KEY, name TEXT NOT NULL, picture TEXT NOT NULL, member_id TEXT UNIQUE, claim_phone TEXT);
-- token เป็นค่าแฮช ฐานข้อมูลหลุดก็ใช้ล็อกอินแทนลูกค้าไม่ได้
CREATE TABLE line_sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE INDEX line_sessions_by_user ON line_sessions (user_id);
ALTER TABLE table_orders ADD COLUMN line_user TEXT;
