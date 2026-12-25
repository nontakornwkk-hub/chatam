-- สถานที่บนแผนที่ที่เจ้าของเพิ่มหรือแก้ ข้อมูลตั้งต้นอยู่ใน src/map/places.json ลบแถวคือกลับเป็นข้อมูลเดิม
CREATE TABLE places (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, hidden INTEGER NOT NULL DEFAULT 0);
