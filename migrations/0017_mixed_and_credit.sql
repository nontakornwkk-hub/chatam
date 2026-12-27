-- จ่ายผสมและติดหนี้ ว่างคือจ่ายทางเดียวตาม pay_method บิลจ่ายผสม received คือส่วนที่เป็นเงินสด
ALTER TABLE orders ADD COLUMN pay_kind TEXT CHECK (pay_kind IN ('mixed', 'credit'));

-- บิลเดียวมีได้หลายวิธีจ่าย แถวละวิธี method เป็น cash, promptpay หรือ credit
DROP INDEX one_payment_of_each_kind;
CREATE UNIQUE INDEX one_payment_of_each_method ON payments (order_id, kind, method);

-- เงินที่สมาชิกจ่ายหนี้ ไม่ใช่ยอดขาย ลบสมาชิกแล้ว member_id ว่าง
CREATE TABLE debt_payments (
  id TEXT NOT NULL, method TEXT NOT NULL CHECK (method IN ('cash', 'promptpay')), member_id TEXT,
  amount INTEGER NOT NULL CHECK (amount > 0), at TEXT NOT NULL, business_day TEXT NOT NULL,
  PRIMARY KEY (id, method)
) WITHOUT ROWID;
CREATE INDEX debt_payments_by_member ON debt_payments (member_id);
CREATE INDEX debt_payments_by_day ON debt_payments (business_day);
