-- บิลที่ยังไม่ได้รับเงินไม่มีแถวใน payments จนกว่าจะรับเงิน
ALTER TABLE orders ADD COLUMN unpaid INTEGER NOT NULL DEFAULT 0;
-- ลูกค้านัดมารับเอง ชื่อและเบอร์ล้างหลัง 30 วัน
ALTER TABLE orders ADD COLUMN pickup_at TEXT;
ALTER TABLE orders ADD COLUMN pickup_name TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN pickup_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN promo TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN slip_id TEXT;
-- แต้มสองแบบแยกยอดกัน baht คิดจากเงิน cup คิดจากจำนวนแก้ว
ALTER TABLE orders ADD COLUMN points_kind TEXT NOT NULL DEFAULT 'baht';
CREATE INDEX orders_unpaid ON orders (unpaid) WHERE unpaid = 1;
CREATE INDEX orders_by_promo ON orders (promo) WHERE promo <> '';
ALTER TABLE settings ADD COLUMN points_mode TEXT NOT NULL DEFAULT 'baht';
ALTER TABLE settings ADD COLUMN points_cups INTEGER NOT NULL DEFAULT 10;

-- ออเดอร์จากร้านออนไลน์ใช้ตารางเดียวกับโต๊ะ table_id และ table_name ว่าง
ALTER TABLE table_orders ADD COLUMN kind TEXT NOT NULL DEFAULT 'table';
-- เวลานัดรับหรือเวลาออกส่ง
ALTER TABLE table_orders ADD COLUMN slot_at TEXT;
ALTER TABLE table_orders ADD COLUMN slot_day TEXT;
ALTER TABLE table_orders ADD COLUMN slot_time TEXT;
ALTER TABLE table_orders ADD COLUMN pieces INTEGER NOT NULL DEFAULT 0;
-- JSON ชื่อ เบอร์ ที่อยู่ หมุด
ALTER TABLE table_orders ADD COLUMN contact TEXT NOT NULL DEFAULT '{}';
ALTER TABLE table_orders ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE table_orders ADD COLUMN discount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE table_orders ADD COLUMN fee INTEGER NOT NULL DEFAULT 0;
ALTER TABLE table_orders ADD COLUMN promo TEXT NOT NULL DEFAULT '';
ALTER TABLE table_orders ADD COLUMN points_used INTEGER NOT NULL DEFAULT 0;
CREATE INDEX table_orders_by_slot ON table_orders (kind, slot_at);

-- เห็นได้เฉพาะเจ้าของ id ตรงกับออเดอร์หรือคำขอเช็คบิล
CREATE TABLE slips (id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, at TEXT NOT NULL);
-- เรียกพนักงาน ขอเช็คบิล จ่ายที่เคาน์เตอร์ และส่งสลิปของทั้งโต๊ะ
CREATE TABLE table_asks (
  id TEXT PRIMARY KEY, table_id TEXT NOT NULL, table_name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('staff', 'bill', 'counter', 'slip')),
  bills TEXT NOT NULL DEFAULT '[]', total INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'refused'))
);
CREATE UNIQUE INDEX one_open_ask ON table_asks (table_id, kind) WHERE status = 'open';

-- ระยะถนนของหมุดที่เคยวัดแล้ว ไม่ต้องใช้โควตาซ้ำ
CREATE TABLE road_cache (key TEXT PRIMARY KEY, meters INTEGER NOT NULL, at TEXT NOT NULL);

ALTER TABLE settings ADD COLUMN pickup TEXT NOT NULL DEFAULT '{"on":true,"ship":true,"from":"10:00","to":"20:00","step":30,"capacity":10,"pieceMin":2}';
ALTER TABLE settings ADD COLUMN promos TEXT NOT NULL DEFAULT '[]';
ALTER TABLE settings ADD COLUMN banners TEXT NOT NULL DEFAULT '[]';
ALTER TABLE products ADD COLUMN detail TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN badge TEXT NOT NULL DEFAULT '';

-- ชื่อที่ให้ร้านเรียก สวิตช์แจ้งเตือน และที่อยู่ที่บันทึกไว้
ALTER TABLE line_customers ADD COLUMN nick TEXT NOT NULL DEFAULT '';
ALTER TABLE line_customers ADD COLUMN alerts INTEGER NOT NULL DEFAULT 1;
ALTER TABLE line_customers ADD COLUMN addresses TEXT NOT NULL DEFAULT '[]';
