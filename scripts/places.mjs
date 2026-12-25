// สร้าง src/map/places.json จากข้อมูลเปิดของ Overture Maps วิธีใช้และที่มาอยู่ใน docs/places-data.md
// รัน: node scripts/places.mjs
import { writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import * as pbf from 'pbf';

const Reader = pbf.PbfReader ?? pbf.default;
const AREA = { south: 6.45, west: 100.28, north: 6.85, east: 100.56 }; // ตรงกับ PLACES_AREA ใน src/domain/place.ts
const KINDS = ['food', 'cafe', 'shop', 'stay', 'health', 'school', 'faith', 'office', 'car', 'fun', 'service'];
const SOURCES = ['meta', 'AllThePlaces'];
/** ตรวจแล้วว่าตำแหน่งในข้อมูลผิดไปไกล */
const WRONG_SPOT = [/^HOCO Café/];

const { latest } = await (await fetch('https://stac.overturemaps.org/catalog.json')).json();
const url = `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/${latest}/places.pmtiles`;

// อ่าน PMTiles เฉพาะช่วงที่ต้องใช้ ไฟล์เต็มใหญ่กว่า 20 GB
const parts = new Map();
const read = (from, length) => {
  const key = `${from}:${length}`;
  if (!parts.has(key)) parts.set(key, fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` } }).then(async (r) => {
    if (r.status !== 206) throw new Error(`อ่านข้อมูลไม่ได้ HTTP ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }));
  return parts.get(key);
};
const head = await read(0, 127);
const at = (o) => Number(head.readBigUInt64LE(o));
const unzip = (bytes, how) => (how === 2 ? gunzipSync(bytes) : bytes);
const zoom = head[101];

function directory(bytes) {
  let p = 0;
  const int = () => { let value = 0, scale = 1, b; do { b = bytes[p++]; value += (b & 127) * scale; scale *= 128; } while (b & 128); return value; };
  const list = Array.from({ length: int() }, () => ({}));
  let id = 0;
  for (const e of list) e.id = id += int();
  for (const e of list) e.run = int();
  for (const e of list) e.length = int();
  list.forEach((e, i) => { const o = int(); e.offset = o === 0 && i ? list[i - 1].offset + list[i - 1].length : o - 1; });
  return list;
}
/** ลำดับช่องแผนที่ตามเส้นโค้งฮิลเบิร์ต */
function tileId(z, x, y) {
  let id = (4 ** z - 1) / 3;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = x & s ? 1 : 0, ry = y & s ? 1 : 0;
    id += s * s * ((3 * rx) ^ ry);
    x &= s - 1; y &= s - 1;
    if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; }
  }
  return id;
}
async function tile(x, y) {
  const id = tileId(zoom, x, y);
  let list = directory(unzip(await read(at(8), at(16)), head[97]));
  for (;;) {
    const e = list.findLast((q) => q.id <= id);
    if (!e) return null;
    if (e.run > 0) return id < e.id + e.run ? unzip(await read(at(56) + e.offset, e.length), head[98]) : null;
    list = directory(unzip(await read(at(40) + e.offset, e.length), head[97]));
  }
}
const column = (lng) => Math.floor(((lng + 180) / 360) * 2 ** zoom);
const line = (lat) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** zoom);

/** เครื่องหมายคำพูดที่ไม่ครบคู่คือชื่อที่ถูกตัดมา */
function cleanName(raw) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim();
  return (name.split('"').length % 2 ? name : name.replaceAll('"', '')).trim();
}

const jobs = [];
for (let x = column(AREA.west); x <= column(AREA.east); x++) for (let y = line(AREA.north); y <= line(AREA.south); y++) jobs.push([x, y]);
const found = new Map();
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let job; (job = jobs.pop()); ) {
    const [x, y] = job;
    const bytes = await tile(x, y);
    const layer = bytes && new VectorTile(new Reader(bytes)).layers.place;
    for (let i = 0; i < (layer?.length ?? 0); i++) {
      const f = layer.feature(i);
      const [lng, lat] = f.toGeoJSON(x, y, zoom).geometry.coordinates;
      if (lat <= AREA.south || lat >= AREA.north || lng <= AREA.west || lng >= AREA.east) continue;
      const p = f.properties;
      const json = (v, or) => (v ? JSON.parse(v) : or);
      found.set(p.id, {
        id: p.id, name: cleanName(p['@name']), lat, lng, sure: p.confidence ?? 0, basic: p.basic_category, closed: p.operating_status === 'permanently_closed',
        top: json(p.taxonomy, {}).hierarchy?.[0], country: json(p.addresses, [])[0]?.country, source: json(p.sources, []).find((s) => !s.property)?.dataset,
      });
    }
  }
}));

const TOP = { food_and_drink: 'food', shopping: 'shop', lodging: 'stay', health_care: 'health', education: 'school', community_and_government: 'office', sports_and_recreation: 'fun', arts_and_entertainment: 'fun', services_and_business: 'service', lifestyle_services: 'service', travel_and_transportation: 'car' };
const BASIC = { coffee_shop: 'cafe', cafe: 'cafe', non_alcoholic_beverage_venue: 'cafe', smoothie_juice_bar: 'cafe', pharmacy_and_drug_store: 'health', bank_or_credit_union: 'office', atm: 'office',
  auto_dealer: 'car', vehicle_dealer: 'car', vehicle_parts_store: 'car', buddhist_place_of_worship: 'faith', muslim_place_of_worship: 'faith', christian_place_of_worship: 'faith', hindu_place_of_worship: 'faith', religious_organization: 'faith' };
/** ชื่อบอกชนิดได้แม่นกว่าประเภทในข้อมูล ซึ่งมาจากเพจที่เจ้าของเพจเลือกเอง */
const NAMED = [[/^(โรงเรียน|รร\.|วิทยาลัย|ศูนย์พัฒนาเด็กเล็ก)/, 'school'], [/^(โรงพยาบาล|รพ\.|รพสต|คลินิก|คลีนิค|สถานีอนามัย)/, 'health'], [/^(วัด|มัสยิด|masjid|ศาลเจ้า)/i, 'faith'],
  [/^(สถานีตำรวจ|สภ\.|อบต|องค์การบริหารส่วนตำบล|เทศบาล|ที่ว่าการ|ที่ทำการไปรษณีย์|ไปรษณีย์|ธนาคาร|การไฟฟ้า|การประปา)/, 'office'], [/^(ปั๊ม|ปั้ม|ptt station|esso$|อู่)/i, 'car']];
const SKIP = new Set(['airport', 'adult_entertainment_venue', 'historic_site', 'bridge']);
const BIG = new Set(['gas_station', 'fueling_station', 'department_store', 'superstore', 'shopping_mall', 'convenience_store', 'police_station', 'train_station']);
const kindOf = (p) => NAMED.find(([name]) => name.test(p.name))?.[1] ?? BASIC[p.basic] ?? TOP[p.top];
const rankOf = (p, kind) => (BIG.has(p.basic) || (kind === 'school' && NAMED[0][0].test(p.name)) || kind === 'faith' || (kind === 'health' && /^(โรงพยาบาล|รพ|Sadao Hospital)/.test(p.name)) || (kind === 'office' && /^(สถานีตำรวจ|สภ\.|อบต|เทศบาล|ที่ว่าการ|ที่ทำการไปรษณีย์|ไปรษณีย์)/.test(p.name)) ? 1 : p.sure >= 0.9 || kind === 'office' ? 2 : 3);

const thai = [...found.values()].filter((p) => p.country === 'TH');
const spotKey = (p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
const crowd = Map.groupBy(thai, spotKey);
const meters = (a, b) => Math.hypot((a.lat - b.lat) * 110574, (a.lng - b.lng) * 110574);
const same = (p) => p.name.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');
const kept = [];
for (const p of thai.sort((a, b) => b.sure - a.sure || a.id.localeCompare(b.id))) {
  const kind = p.basic && !SKIP.has(p.basic) && kindOf(p);
  if (!kind || p.closed || p.sure < 0.7 || !SOURCES.includes(p.source) || crowd.get(spotKey(p)).length > 3) continue; // จุดที่กองกันคือที่อยู่ระดับตำบล ไม่ใช่ตัวร้าน
  if (!p.name || /\d{9}/.test(p.name.replace(/[- ]/g, '')) || WRONG_SPOT.some((w) => w.test(p.name))) continue;
  if (kept.some((k) => same(k) === same(p) && meters(k, p) < 300)) continue;
  kept.push({ ...p, kind });
}
const rows = kept.sort((a, b) => a.id.localeCompare(b.id)).map((p) => [p.id, p.name, KINDS.indexOf(p.kind), rankOf(p, p.kind), +p.lat.toFixed(5), +p.lng.toFixed(5)]);
writeFileSync('src/map/places.json', `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
console.log(`รุ่น ${latest} อ่าน ${found.size} แห่ง เก็บ ${rows.length} แห่ง`);
console.log(Object.fromEntries(KINDS.map((k) => [k, kept.filter((p) => p.kind === k).length])), 'rank', [1, 2, 3].map((r) => rows.filter((x) => x[3] === r).length));
