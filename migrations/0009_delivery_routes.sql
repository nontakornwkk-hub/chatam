-- เส้นทางถึงบ้านที่เป็นจุดถัดไป เก็บไว้ใช้ซ้ำระหว่างทาง ลบเมื่อกลับถึงร้าน
CREATE TABLE delivery_routes (order_id TEXT PRIMARY KEY, asked_at TEXT NOT NULL, made_at TEXT, pin_lat REAL, pin_lng REAL, seconds REAL, path TEXT);

-- นับจำนวนครั้งที่ขอเส้นทางวันนี้ กันเกินโควตาฟรี
CREATE TABLE route_usage (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL, n INTEGER NOT NULL);
INSERT INTO route_usage (id, day, n) VALUES (1, '', 0);
