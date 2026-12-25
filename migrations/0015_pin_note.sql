-- จุดสังเกตที่ลูกค้าพิมพ์ตอนปักหมุด ลบพร้อมที่อยู่
ALTER TABLE deliveries ADD COLUMN pin_note TEXT NOT NULL DEFAULT '';
