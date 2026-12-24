-- รหัสในลิงก์ติดตามของแต่ละบิลจัดส่ง สุ่มยาวพอที่จะเดาไม่ได้ จึงใช้แทนการล็อกอิน
ALTER TABLE deliveries ADD COLUMN code TEXT;
UPDATE deliveries SET code = lower(hex(randomblob(16)));
CREATE UNIQUE INDEX deliveries_by_code ON deliveries (code);

-- เบอร์ที่ลูกค้าจัดส่งกดโทรหาร้าน
ALTER TABLE settings ADD COLUMN delivery_phone TEXT NOT NULL DEFAULT '';
