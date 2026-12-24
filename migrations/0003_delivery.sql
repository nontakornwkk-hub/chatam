-- ค่าส่งแยกจากยอดสินค้า เงื่อนไขยอดรวมเปลี่ยน จึงต้องสร้างตารางบิลใหม่แล้วย้ายข้อมูล
CREATE TABLE orders_new (
  id TEXT PRIMARY KEY,
  queue_prefix TEXT NOT NULL,
  queue_seq INTEGER NOT NULL,
  business_day TEXT NOT NULL,
  source TEXT NOT NULL,
  service TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'done', 'cancelled')),
  note TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  discount INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  total INTEGER NOT NULL CHECK (total >= 0 AND total = subtotal - discount + delivery_fee),
  pay_method TEXT NOT NULL CHECK (pay_method IN ('cash', 'promptpay')),
  received INTEGER,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  done_at TEXT,
  cancel_reason TEXT,
  member_id TEXT,
  points_used INTEGER NOT NULL DEFAULT 0,
  points_earned INTEGER NOT NULL DEFAULT 0
);
INSERT INTO orders_new (id, queue_prefix, queue_seq, business_day, source, service, status, note, subtotal, discount, total, pay_method,
    received, device_id, created_at, done_at, cancel_reason, member_id, points_used, points_earned)
  SELECT id, queue_prefix, queue_seq, business_day, source, service, status, note, subtotal, discount, total, pay_method,
    received, device_id, created_at, done_at, cancel_reason, member_id, points_used, points_earned FROM orders;
DROP TABLE orders;
ALTER TABLE orders_new RENAME TO orders;
CREATE INDEX orders_by_day ON orders (business_day, queue_prefix, queue_seq);
CREATE INDEX orders_by_status ON orders (status, done_at);
CREATE INDEX orders_by_member ON orders (member_id);

-- ชื่อ เบอร์ ที่อยู่ และลิงก์แผนที่ถูกล้างหลังวันส่ง 30 วัน
CREATE TABLE deliveries (
  order_id TEXT PRIMARY KEY, day TEXT NOT NULL, depart TEXT NOT NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, map_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  reason TEXT, settled_at TEXT, position REAL NOT NULL
) WITHOUT ROWID;
CREATE INDEX deliveries_by_day ON deliveries (day, depart);
CREATE INDEX deliveries_unsettled ON deliveries (status) WHERE status <> 'delivered';

-- มีเฉพาะรอบพิเศษและรอบที่ออกไปแล้ว รอบประจำอ่านจาก settings
CREATE TABLE delivery_rounds (
  day TEXT NOT NULL, depart TEXT NOT NULL, departed_at TEXT, returned_at TEXT, PRIMARY KEY (day, depart)
) WITHOUT ROWID;

ALTER TABLE settings ADD COLUMN delivery_times TEXT NOT NULL DEFAULT '[]';
ALTER TABLE settings ADD COLUMN delivery_capacity INTEGER NOT NULL DEFAULT 10;
ALTER TABLE settings ADD COLUMN delivery_fee INTEGER NOT NULL DEFAULT 0;
