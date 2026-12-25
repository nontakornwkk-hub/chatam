# ร้านในสะเดาบนแผนที่ Implementation Plan

> ทำในเซสชันเดียวตามลำดับ (superpowers:executing-plans) เจ้าของสั่งให้ทำต่อได้เลย

**Goal:** แสดงร้านและสถานที่ในสะเดาบนแผนที่ของระบบ และให้เจ้าของแก้เองได้

**Architecture:** สคริปต์คัด Overture เป็นไฟล์ JSON ที่ Vite แจกแบบ asset ฝั่งเว็บรวมไฟล์นี้กับรายการที่เจ้าของแก้ (ตาราง `places`) แล้วส่งเข้าชั้น GeoJSON ของ MapLibre ที่ใส่ไว้ใน style ตั้งแต่แรก แบบเดียวกับชั้นเส้นทาง

**Tech Stack:** MapLibre GL 6, React 19, Hono, D1, Zod, Vitest, Playwright ไม่เพิ่ม dependency

**Spec:** `docs/superpowers/specs/2026-12-25-sadao-places-design.md`

## Global Constraints

- ข้อความบนจอเป็นภาษาไทย ใช้ class กลางตาม `docs/ui-style.md` ปุ่มสูงอย่างน้อย 48px
- repo เป็นสาธารณะ ห้ามมีข้อมูลลูกค้าหรือตำแหน่งร้านจริงในไฟล์
- ชนิดสถานที่: `food cafe shop stay health school faith office car fun service`
- ห้ามทับงานที่ยังไม่ commit ในหน้าจัดส่งและหน้าลูกค้า

## Review Focus

- โหลดรายการที่แก้ไม่ได้ (เน็ตหลุด) → ยังเห็นข้อมูลตั้งต้น (Task 3)
- แก้ชื่ออย่างเดียวแล้วซูม → พิกัดเดิมต้องไม่ขยับ (Task 4)
- สถานที่ที่ซ่อนไว้ → ต้องหาเจอในหน้าแก้และเอากลับได้ (Task 4)
- ข้อมูลตั้งต้นรอบใหม่ไม่มี id ที่เคยแก้ → ยังแสดงของที่แก้ ไม่พัง (Task 1)
- ชื่อมีช่องว่างล้วนหรือยาวเกิน พิกัดนอกไทย → เซิร์ฟเวอร์ปฏิเสธ (Task 2)

### Task 1: ข้อมูลตั้งต้นและการรวมรายการ

**Files:** Create `src/domain/place.ts`, `src/domain/place.test.ts`, `scripts/places.mjs`, `src/map/places.json`, `docs/places-data.md`

**Produces:**
- `type PlaceKind`, `PLACE_KINDS: readonly PlaceKind[]`
- `type Place = Spot & { id: string; name: string; kind: PlaceKind; rank: 1 | 2 | 3 }`
- `type PlaceEdit = Spot & { id: string; name: string; kind: PlaceKind; hidden: boolean }`
- `type PlaceRow = [id, name, kindIndex, rank, lat, lng]`, `readPlaces(rows): Place[]`
- `mergePlaces(base: Place[], edits: PlaceEdit[]): Place[]` แก้ทับด้วย id, ตัด hidden, id ใหม่มาก่อนด้วย rank 1 เพื่อไม่ให้ร้านข้าง ๆ บัง
- `findPlaces(places, query, limit)` ไม่สนตัวพิมพ์และช่องว่าง ชื่อที่ขึ้นต้นตรงมาก่อน

- [ ] เทสต์ `mergePlaces` (ทับ, ซ่อน, เพิ่ม, id ที่ไม่มีในตั้งต้น), `findPlaces`, และตรวจไฟล์จริง: id ไม่ซ้ำ ชื่อไม่ว่าง พิกัดอยู่ในกรอบ kind ถูกต้อง
- [ ] เขียนสคริปต์และรัน แล้วเทสต์ผ่าน

### Task 2: เก็บรายการที่แก้

**Files:** Create `migrations/0012_places.sql`, `worker/places.ts`, `tests/worker/places.test.ts`; Modify `worker/index.ts`

**Produces:** `POST /api/shop/places {}` → `PlaceEdit[]` (สาธารณะ), `/api/rpc/save_place PlaceEdit` และ `/api/rpc/remove_place {id}` (เจ้าของ) → `{ ok: true }`

- [ ] เทสต์: บันทึกแล้วอ่านได้โดยไม่ล็อกอิน, บันทึกซ้ำ id เดิมคือแก้, ลบแล้วหาย, ค่าผิดได้ 400, คนไม่ล็อกอินแก้ไม่ได้ (401)
- [ ] ทำแล้วผ่าน

### Task 3: ชั้นสถานที่บนแผนที่

**Files:** Create `src/map/place-layer.ts`, `src/map/place-layer.test.ts`, `src/map/use-places.ts`; Modify `src/map/style.ts`, `src/map/use-map.ts`, `src/map/PinPicker.tsx`, `src/map/RoundMap.tsx`, `e2e/fake-maps.ts`

**Produces:**
- `withPlaces(style, look: 'clear' | 'faint')` เพิ่ม source `places` และชั้น `places-3`, `places-2`, `places-1` ใต้ชื่อถนนและใต้เส้นทาง และซ่อน `poi_r*` เฉพาะในกรอบข้อมูล
- `useMap({ …, places?: 'clear' | 'faint' })`, `usePlaces(on)` → `{ base, edits, places, reload }`, `usePlaceLayer(map, places)`

- [ ] เทสต์ลำดับชั้น, ความจาง, และโหลดรายการแก้ไม่ได้ยังได้ข้อมูลตั้งต้น
- [ ] ทำแล้วผ่าน ดูจอจริงที่ร้านตัวอย่าง

### Task 4: หน้าแก้สถานที่

**Files:** Create `src/map/PlaceEditor.tsx`, `src/map/PlaceForm.tsx`, `e2e/places.spec.ts`; Modify `src/features/settings/SettingsScreen.tsx`, `form.ts`, `SettingsScreen.test.tsx`, `docs/ui-style.md`

- [ ] เทสต์หน้าตั้งค่ามีหมวด "สถานที่บนแผนที่" และ e2e: เพิ่ม, เปลี่ยนชื่อโดยพิกัดไม่ขยับ, ซ่อน, เอากลับ, ลบ
- [ ] ทำแล้วผ่าน ดูจอกว้างและมือถือ
