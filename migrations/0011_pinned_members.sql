-- ลูกค้าประจำที่ปักไว้ เห็นตรงกันทุกเครื่อง
ALTER TABLE members ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
