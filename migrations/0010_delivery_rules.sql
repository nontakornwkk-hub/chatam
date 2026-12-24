-- วันที่ส่ง 0 คือวันอาทิตย์
ALTER TABLE settings ADD COLUMN delivery_days TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]';
ALTER TABLE settings ADD COLUMN delivery_close_min INTEGER NOT NULL DEFAULT 0;
-- 0 คือไม่มีส่งฟรี
ALTER TABLE settings ADD COLUMN delivery_free_over INTEGER NOT NULL DEFAULT 0;
-- ค่าส่งตามระยะเป็น JSON ว่างคือราคาเดียว
ALTER TABLE settings ADD COLUMN delivery_km TEXT NOT NULL DEFAULT '';

-- ระยะถนนจากร้านตอนคิดเงิน และของหมุดปัจจุบัน ใช้เตือนเมื่อบ้านไกลขึ้นหลังจ่ายแล้ว
ALTER TABLE deliveries ADD COLUMN sold_meters INTEGER;
ALTER TABLE deliveries ADD COLUMN pin_meters INTEGER;
ALTER TABLE deliveries ADD COLUMN loaded INTEGER NOT NULL DEFAULT 0;
ALTER TABLE deliveries ADD COLUMN link_sent INTEGER NOT NULL DEFAULT 0;
