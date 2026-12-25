# ข้อมูลร้านและสถานที่บนแผนที่

`src/map/places.json` สร้างจาก [Overture Maps](https://docs.overturemaps.org/guides/places) ชุด Places รุ่น 2026-12-16.0 หนึ่งแถวคือ `[id, ชื่อ, เลขประเภท, ความสำคัญ, ละติจูด, ลองจิจูด]` เลขประเภทคือลำดับใน `PLACE_KINDS` (`src/domain/place.ts`)

## อัปเดต

```powershell
node scripts/places.mjs
```

ใช้เวลาราว 10 วินาที สคริปต์ใช้รุ่นล่าสุดเอง กติกาการคัดอยู่ในสคริปต์ รันแล้วดูจำนวนที่พิมพ์ออกมาและ `git diff` ก่อน แล้วรัน `npm run check` สิ่งที่เจ้าของเพิ่มหรือแก้อยู่ในตาราง `places` จึงไม่หาย

ห้ามใส่ข้อมูลจาก Google Maps ลงไฟล์นี้ เพราะ[เงื่อนไขของ Google](https://cloud.google.com/maps-platform/terms) ห้ามเก็บชื่อร้านและห้ามแสดงบนแผนที่เจ้าอื่น และไม่รวมข้อมูล OpenStreetMap เข้ามา เพราะสัญญาอนุญาตต่างกัน

## ที่มาและสัญญาอนุญาต

- Data from Meta. Available under [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/).
- Data from AllThePlaces. Available under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

ข้อมูลถูกคัด ตั้งประเภทใหม่ และปัดพิกัดเหลือ 5 ตำแหน่ง
