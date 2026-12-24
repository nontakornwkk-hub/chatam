-- รหัสใน QR ของแต่ละโต๊ะ เปลี่ยนใหม่ได้ถ้ารหัสหลุด
CREATE TABLE table_links (table_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE);

-- ออเดอร์จากลูกค้าที่รอร้านยืนยันเงิน เมื่อรับแล้วเกิดบิลใน orders ด้วยรหัสเดียวกัน
CREATE TABLE table_orders (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  lines TEXT NOT NULL,
  note TEXT NOT NULL,
  total INTEGER NOT NULL CHECK (total >= 0),
  pay_method TEXT NOT NULL CHECK (pay_method IN ('cash', 'promptpay')),
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'accepted', 'declined', 'withdrawn')),
  reason TEXT,
  created_at TEXT NOT NULL,
  claimed_at TEXT
);
CREATE INDEX table_orders_by_status ON table_orders (status, created_at);
CREATE INDEX table_orders_by_table ON table_orders (table_id, created_at);

ALTER TABLE settings ADD COLUMN qr_open INTEGER NOT NULL DEFAULT 1;
