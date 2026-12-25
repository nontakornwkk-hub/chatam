-- เชื่อม LINE Official Account ของร้าน รหัสสองตัวแรกห้ามส่งออกจากเซิร์ฟเวอร์
ALTER TABLE settings ADD COLUMN line_secret TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN line_token TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN line_name TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN line_id TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN line_ready INTEGER NOT NULL DEFAULT 0;
ALTER TABLE settings ADD COLUMN line_out INTEGER NOT NULL DEFAULT 1;
ALTER TABLE settings ADD COLUMN line_done INTEGER NOT NULL DEFAULT 1;
ALTER TABLE settings ADD COLUMN line_out_text TEXT NOT NULL DEFAULT 'ออกจากร้านแล้ว กำลังไปส่งให้คุณ';
ALTER TABLE settings ADD COLUMN line_done_text TEXT NOT NULL DEFAULT 'ทำเสร็จแล้ว';
-- ลูกค้าที่ขอรับแจ้งเตือนของบิล order_id เป็นรหัสออเดอร์จากโต๊ะได้ก่อนที่บิลจะเกิด
CREATE TABLE line_links (order_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at TEXT NOT NULL, sent_at TEXT);
