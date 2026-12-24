-- เก็บแค่เบอร์กับชื่อเล่น แต้มคิดจากบิล ไม่มียอดแยกให้คลาดเคลื่อน
CREATE TABLE members (
  id TEXT PRIMARY KEY, phone TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', joined_at TEXT NOT NULL, joined_day TEXT NOT NULL
);
CREATE INDEX members_by_day ON members (joined_day);

ALTER TABLE orders ADD COLUMN member_id TEXT;
ALTER TABLE orders ADD COLUMN points_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN points_earned INTEGER NOT NULL DEFAULT 0;
CREATE INDEX orders_by_member ON orders (member_id);

ALTER TABLE settings ADD COLUMN points_on INTEGER NOT NULL DEFAULT 1;
ALTER TABLE settings ADD COLUMN points_earn_per INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE settings ADD COLUMN points_redeem INTEGER NOT NULL DEFAULT 100;
ALTER TABLE settings ADD COLUMN points_value INTEGER NOT NULL DEFAULT 5000;
