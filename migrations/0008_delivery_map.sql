-- หมุดบ้านที่ลูกค้าหรือเจ้าของปัก ลบพร้อมข้อมูลติดต่อหลัง 30 วัน
ALTER TABLE deliveries ADD COLUMN pin_lat REAL;
ALTER TABLE deliveries ADD COLUMN pin_lng REAL;

-- มือถือที่ส่งตำแหน่งคนส่ง มีแถวเดียว เก็บแค่ตำแหน่งล่าสุดระหว่างออกส่ง
CREATE TABLE rider (id INTEGER PRIMARY KEY CHECK (id = 1), key TEXT NOT NULL, seen_at TEXT, lat REAL, lng REAL, at TEXT);
INSERT INTO rider (id, key) VALUES (1, lower(hex(randomblob(16))));

-- คีย์สำหรับหน้าเว็บ ลูกค้าเห็นได้ จึงต้องจำกัดที่อยู่เว็บใน Google Cloud
ALTER TABLE settings ADD COLUMN maps_key TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN shop_lat REAL;
ALTER TABLE settings ADD COLUMN shop_lng REAL;
