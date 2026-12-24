-- เงินทุกช่องเป็นสตางค์ (จำนวนเต็ม) เวลาเป็น ISO 8601 UTC
CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  shop_name TEXT NOT NULL DEFAULT 'ChaTam',
  promptpay_id TEXT NOT NULL DEFAULT '',
  day_cutoff TEXT NOT NULL DEFAULT '04:00',
  warn_min INTEGER NOT NULL DEFAULT 5,
  late_min INTEGER NOT NULL DEFAULT 10,
  queue_version INTEGER NOT NULL DEFAULT 0,
  catalog_version INTEGER NOT NULL DEFAULT 0
);
INSERT INTO settings (id) VALUES (1);

CREATE TABLE devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, is_main INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX one_main_device ON devices (is_main) WHERE is_main = 1;

CREATE TABLE categories (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE products (
  id TEXT PRIMARY KEY, category_id TEXT NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL CHECK (price >= 0),
  sold_out INTEGER NOT NULL DEFAULT 0, image_id TEXT, sort INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE option_groups (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, required INTEGER NOT NULL DEFAULT 0, max_select INTEGER NOT NULL DEFAULT 1,
  default_option_ids TEXT NOT NULL DEFAULT '[]', sort INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE options (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL, name TEXT NOT NULL, price_delta INTEGER NOT NULL DEFAULT 0 CHECK (price_delta >= 0),
  sold_out INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE product_option_groups (
  product_id TEXT NOT NULL, group_id TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (product_id, group_id)
);
CREATE TABLE images (id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL);

CREATE TABLE orders (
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
  total INTEGER NOT NULL CHECK (total >= 0 AND total = subtotal - discount),
  pay_method TEXT NOT NULL CHECK (pay_method IN ('cash', 'promptpay')),
  received INTEGER,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  done_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX orders_by_day ON orders (business_day, queue_prefix, queue_seq);
CREATE INDEX orders_by_status ON orders (status, done_at);

-- ชื่อและราคาเก็บ ณ เวลาขาย ไม่อ้างอิงเมนูปัจจุบัน
CREATE TABLE order_items (
  order_id TEXT NOT NULL, position INTEGER NOT NULL, line_id TEXT NOT NULL, product_id TEXT NOT NULL, name TEXT NOT NULL,
  unit_price INTEGER NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0), note TEXT NOT NULL, amount INTEGER NOT NULL,
  PRIMARY KEY (order_id, position)
) WITHOUT ROWID;
CREATE TABLE order_item_options (
  order_id TEXT NOT NULL, item_position INTEGER NOT NULL, position INTEGER NOT NULL, option_id TEXT NOT NULL,
  group_name TEXT NOT NULL, name TEXT NOT NULL, price_delta INTEGER NOT NULL,
  PRIMARY KEY (order_id, item_position, position)
) WITHOUT ROWID;

CREATE TABLE payments (
  id INTEGER PRIMARY KEY, order_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('sale', 'refund')),
  method TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount >= 0), at TEXT NOT NULL, business_day TEXT NOT NULL
);
CREATE UNIQUE INDEX one_payment_of_each_kind ON payments (order_id, kind);
CREATE INDEX payments_by_day ON payments (business_day);

CREATE TABLE applied_ops (op_id TEXT PRIMARY KEY, order_id TEXT NOT NULL, at TEXT NOT NULL) WITHOUT ROWID;
