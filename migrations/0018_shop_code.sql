-- รหัสร้านที่เจ้าของใช้เข้าร้าน เก็บเฉพาะค่าแฮช มีแถวเดียว
CREATE TABLE shop_code (id INTEGER PRIMARY KEY CHECK (id = 1), hash TEXT NOT NULL, salt TEXT NOT NULL);
-- เครื่องที่ใส่รหัสแล้ว token เป็นค่าแฮช ฐานข้อมูลหลุดก็ใช้เข้าร้านแทนไม่ได้
CREATE TABLE owner_sessions (token TEXT PRIMARY KEY, expires_at TEXT NOT NULL) WITHOUT ROWID;
-- จำนวนครั้งที่ลองใส่รหัส who คือเครือข่ายที่ลอง หรือ all คือรวมทุกที่
CREATE TABLE code_tries (who TEXT PRIMARY KEY, tries INTEGER NOT NULL, until TEXT NOT NULL) WITHOUT ROWID;
