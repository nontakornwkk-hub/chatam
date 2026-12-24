CREATE TABLE shop_tables (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, seats INTEGER NOT NULL CHECK (seats > 0),
  sort INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0
);

-- เก็บชื่อโต๊ะตอนขายไว้กับบิล เปลี่ยนชื่อโต๊ะภายหลังบิลเก่าจึงไม่เปลี่ยน
CREATE TABLE order_tables (order_id TEXT PRIMARY KEY, table_id TEXT NOT NULL, name TEXT NOT NULL) WITHOUT ROWID;
