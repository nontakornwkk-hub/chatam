import type { Catalog } from '../../domain/api';
import { NO_DELIVERY } from '../../domain/delivery';
import { isPromptPayId } from '../../domain/promptpay';
import { type DeliveryForm, deliveryForm, readDelivery } from '../delivery/delivery-form';
import { isLineSecret, isLineToken, isLoginId } from '../../domain/line';
import type { PointMode } from '../../domain/member';
import { type Banner, DEFAULT_PICKUP, type PickupRules, type Promo, slotTimes } from '../../domain/shop';
import type { Sound, Tone } from '../tables/chime';

/** id มีไว้ให้หน้าจอจำแถว ไม่ได้ส่งไปเซิร์ฟเวอร์ */
export type PromoForm = { id: string; code: string; kind: Promo['kind']; value: string; min: string; max: string; ends: string };
export type BannerForm = Omit<Banner, 'productId'> & { productId: string };
export const MAX_PROMOS = 50;
export const MAX_BANNERS = 6;
export type SectionId = 'online' | 'shop' | 'rounds' | 'points' | 'payment' | 'delivery' | 'places' | 'queue' | 'tables' | 'line' | 'sound' | 'device';
export type Form = DeliveryForm & {
  shopName: string; promptpayId: string; dayCutoff: string; warnMin: string; lateMin: string;
  pointsOn: boolean; pointsMode: PointMode; cups: string; earn: string; points: string; value: string;
  pickOn: boolean; pickShip: boolean; pickFrom: string; pickTo: string; pickStep: string; pickCap: string; pickMin: string; promos: PromoForm[]; banners: BannerForm[];
  qrOpen: boolean; deviceName: string; soundOn: boolean; volume: number; toneCash: Tone; toneClaim: Tone; toneLate: Tone; repeat: boolean; quiet: boolean; quietFrom: string; quietTo: string;
  lineSecret: string; lineToken: string; lineLoginId: string; lineLoginSecret: string; lineOut: boolean; lineDone: boolean; lineOutText: string; lineDoneText: string;
};
/** เฉพาะช่องที่แก้ ที่เหลือใช้ค่าล่าสุดจากร้านเสมอ */
export type Draft = Partial<Form>;
export type Problems = Partial<Record<keyof Form, string>>;
type Call = [fn: string, args: Record<string, unknown>];

/** ช่องที่เซิร์ฟเวอร์เก็บด้วยกัน */
const SHOP = ['shopName', 'promptpayId', 'dayCutoff', 'warnMin', 'lateMin'] as const;
const POINTS = ['pointsOn', 'pointsMode', 'cups', 'earn', 'points', 'value'] as const;
const PICKUP = ['pickOn', 'pickShip', 'pickFrom', 'pickTo', 'pickStep', 'pickCap', 'pickMin'] as const;
const RULES = ['times', 'time', 'days', 'byKm', 'capacity', 'close', 'fee', 'free', 'within', 'perKm', 'max', 'phone'] as const;
const LINE = ['lineSecret', 'lineToken', 'lineLoginId', 'lineLoginSecret', 'lineOut', 'lineDone', 'lineOutText', 'lineDoneText'] as const;
const SOUND = ['soundOn', 'volume', 'toneCash', 'toneClaim', 'toneLate', 'repeat', 'quiet', 'quietFrom', 'quietTo'] as const;
const SECTION_OF: Record<keyof Form, SectionId> = {
  shopName: 'shop', phone: 'shop', dayCutoff: 'shop', times: 'rounds', time: 'rounds', days: 'rounds', capacity: 'rounds', close: 'rounds',
  pickOn: 'online', pickShip: 'online', pickFrom: 'online', pickTo: 'online', pickStep: 'online', pickCap: 'online', pickMin: 'online', promos: 'online', banners: 'online',
  pointsOn: 'points', pointsMode: 'points', cups: 'points', earn: 'points', points: 'points', value: 'points', promptpayId: 'payment',
  spot: 'delivery', byKm: 'delivery', fee: 'delivery', free: 'delivery', within: 'delivery', perKm: 'delivery', max: 'delivery',
  warnMin: 'queue', lateMin: 'queue', qrOpen: 'tables', soundOn: 'sound', volume: 'sound', deviceName: 'device',
  toneCash: 'sound', toneClaim: 'sound', toneLate: 'sound', repeat: 'sound', quiet: 'sound', quietFrom: 'sound', quietTo: 'sound',
  lineSecret: 'line', lineToken: 'line', lineLoginId: 'line', lineLoginSecret: 'line', lineOut: 'line', lineDone: 'line', lineOutText: 'line', lineDoneText: 'line',
};

export function savedForm({ settings: s, devices }: Catalog, deviceId: string, sound: Sound): Form {
  const pick = s.pickup ?? DEFAULT_PICKUP;
  const some = (v: number) => (v ? String(v) : '');
  return {
    pointsMode: s.points.mode ?? 'baht', cups: String(s.points.cups ?? 10),
    pickOn: pick.on, pickShip: pick.ship, pickFrom: pick.from, pickTo: pick.to, pickStep: String(pick.step), pickCap: String(pick.capacity), pickMin: String(pick.pieceMin),
    promos: (s.promos ?? []).map((p) => ({ id: p.code, code: p.code, kind: p.kind, value: String(p.kind === 'baht' ? p.value / 100 : p.value), min: some(p.min / 100), max: some(p.max), ends: p.ends })),
    banners: (s.banners ?? []).map((b) => ({ ...b, productId: b.productId ?? '' })),
    ...deliveryForm(s.delivery ?? NO_DELIVERY, s.map?.shop ?? null),
    shopName: s.shopName, promptpayId: s.promptpayId, dayCutoff: s.dayCutoff, warnMin: String(s.warnMin), lateMin: String(s.lateMin),
    pointsOn: s.points.on, earn: String(s.points.earnPer / 100), points: String(s.points.redeemPoints), value: String(s.points.redeemValue / 100),
    qrOpen: s.qrOpen !== false, deviceName: devices.find((d) => d.id === deviceId)?.name ?? '', soundOn: sound.on, volume: sound.volume,
    toneCash: sound.cash, toneClaim: sound.claim, toneLate: sound.late, repeat: sound.repeat, quiet: sound.quiet, quietFrom: sound.from, quietTo: sound.to,
    lineSecret: '', lineToken: '', lineLoginId: '', lineLoginSecret: '', lineOut: s.line?.outOn ?? true, lineDone: s.line?.doneOn ?? true, lineOutText: s.line?.outText ?? '', lineDoneText: s.line?.doneText ?? '',
  };
}

const whole = (text: string, max: number) => (/^\d{1,6}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= max ? Number(text) : null);

/** null คือยังมีช่องที่ไม่ถูก */
function readPromo(p: PromoForm): Promo | null {
  const empty = (text: string, read: number | null) => (text.trim() === '' ? 0 : read);
  const [value, min, max] = [whole(p.value, p.kind === 'baht' ? 10_000 : 100), empty(p.min, whole(p.min, 100_000)), empty(p.max, whole(p.max, 100_000))];
  const code = p.code.trim().toUpperCase();
  if (value === null || min === null || max === null || !/^[A-Z0-9ก-๙]{2,20}$/.test(code)) return null;
  return { code, kind: p.kind, value: p.kind === 'baht' ? value * 100 : value, min: min * 100, max, ends: p.ends };
}
function readPickup(form: Form, cutoff: string): { rules: PickupRules | null; problems: Problems } {
  const problems: Problems = {};
  const [step, capacity] = [whole(form.pickStep, 240), whole(form.pickCap, 500)];
  const pieceMin = /^\d{1,2}(\.\d)?$/.test(form.pickMin.trim()) && Number(form.pickMin) <= 60 ? Number(form.pickMin) : null;
  if (step === null || step < 5) problems.pickStep = 'ใส่ 5 ถึง 240 นาที';
  if (capacity === null) problems.pickCap = 'ใส่ 1 ถึง 500 ชิ้น';
  if (pieceMin === null) problems.pickMin = 'ใส่ 0 ถึง 60 นาที เช่น 2 หรือ 1.5';
  const rules = { on: true, ship: form.pickShip, from: form.pickFrom, to: form.pickTo, step: step ?? 30, capacity: capacity ?? 1, pieceMin: pieceMin ?? 0 };
  if (!form.pickFrom || !form.pickTo) problems.pickTo = 'ใส่เวลารอบแรกและรอบสุดท้าย';
  // วันขายเริ่มที่เวลาเริ่มวันใหม่ ช่วงที่คร่อมเวลานั้นจะไม่มีรอบเลย
  else if (slotTimes(rules, '2026-01-01', cutoff).length === 0) problems.pickTo = `รอบสุดท้ายต้องมาหลังรอบแรก และไม่ข้ามเวลาเริ่มวันใหม่ ${cutoff}`;
  const good = Object.keys(problems).length === 0;
  return { problems, rules: good ? { ...rules, on: form.pickOn } : null };
}

/** กติกาแต้มที่พิมพ์ null คือช่องที่ยังไม่ถูก */
export const readPoints = (form: Form) => ({ cups: whole(form.cups, 1000), earn: whole(form.earn, 10_000), points: whole(form.points, 100_000), value: whole(form.value, 10_000) });

/** ตรวจและแยกว่าต้องส่งอะไรบ้าง ส่งเฉพาะกลุ่มที่แก้ */
export function review(form: Form, saved: Form, catalog: Catalog, deviceId: string) {
  const changed = (keys: readonly (keyof Form)[]) => keys.some((k) => JSON.stringify(form[k]) !== JSON.stringify(saved[k]));
  const [warn, late] = [whole(form.warnMin, 240), whole(form.lateMin, 240)];
  const p = readPoints(form);
  const delivery = readDelivery(form);
  const problems: Problems = { ...delivery.problems };
  if (!form.shopName.trim()) problems.shopName = 'ใส่ชื่อร้าน';
  if (!form.deviceName.trim()) problems.deviceName = 'ใส่ชื่อเครื่อง';
  if (!form.dayCutoff) problems.dayCutoff = 'ใส่เวลา เช่น 04:00';
  if (form.promptpayId.trim() && !isPromptPayId(form.promptpayId)) problems.promptpayId = 'ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก';
  if (warn === null) problems.warnMin = 'ใส่ 1 ถึง 240 นาที';
  if (late === null) problems.lateMin = 'ใส่ 1 ถึง 240 นาที';
  else if (warn !== null && warn >= late) problems.lateMin = 'สีแดงต้องมาหลังสีเหลือง';
  if (form.pointsOn) for (const key of form.pointsMode === 'cup' ? ['cups'] as const : ['earn', 'points', 'value'] as const) if (p[key] === null) problems[key] = 'ใส่ตัวเลขเต็มตั้งแต่ 1 ขึ้นไป';

  const pickup = readPickup(form, form.dayCutoff || catalog.settings.dayCutoff);
  if (form.pickOn) Object.assign(problems, pickup.problems);
  const promos = form.promos.map(readPromo);
  if (promos.includes(null)) problems.promos = 'ใส่โค้ดและส่วนลดให้ครบทุกแถว โค้ดใช้ตัวอักษรกับตัวเลข 2 ตัวขึ้นไป ไม่มีเว้นวรรค ตัวเลขเป็นจำนวนเต็ม';
  else if (new Set(promos.map((x) => x!.code)).size < promos.length) problems.promos = 'มีโค้ดซ้ำกัน';
  if (form.banners.some((b) => !b.title.trim())) problems.banners = 'ใส่ข้อความใหญ่ให้ครบทุกป้าย';

  const [secret, token] = [form.lineSecret.trim(), form.lineToken.trim()];
  if (secret && !isLineSecret(secret)) problems.lineSecret = 'ต้องเป็นตัวเลขกับ a ถึง f รวม 32 ตัว';
  if (token && !isLineToken(token)) problems.lineToken = 'รหัสไม่ครบ คัดลอกใหม่ทั้งบรรทัด';
  const [loginId, loginSecret, line] = [form.lineLoginId.trim(), form.lineLoginSecret.trim(), catalog.settings.line];
  if (loginId ? !isLoginId(loginId) : loginSecret && !line?.hasLoginId) problems.lineLoginId = 'ใส่ Channel ID เป็นตัวเลข เช่น 1234567890';
  if (loginSecret ? !isLineSecret(loginSecret) : loginId && !line?.hasLoginSecret) problems.lineLoginSecret = 'ต้องเป็นตัวเลขกับ a ถึง f รวม 32 ตัว';
  if (loginSecret && loginSecret === secret) problems.lineLoginSecret = 'รหัสนี้เป็นของ Messaging API ใช้ของช่อง LINE Login';
  for (const key of ['lineOutText', 'lineDoneText'] as const) if (!form[key].trim()) problems[key] = 'ใส่ข้อความ';
  if (form.quiet) for (const key of ['quietFrom', 'quietTo'] as const) if (!form[key]) problems[key] = 'ใส่เวลา';

  const old = catalog.settings.points;
  const calls: Call[] = [];
  if (changed(SHOP)) calls.push(['save_settings', { shopName: form.shopName.trim(), promptpayId: form.promptpayId.trim(), dayCutoff: form.dayCutoff, warnMin: warn, lateMin: late }]);
  // ปิดแต้มแล้วช่องกติกาถูกซ่อน ช่องที่พิมพ์ผิดค้างไว้จึงใช้กติกาเดิม
  if (changed(POINTS)) calls.push(['save_point_rules', { on: form.pointsOn, earnPer: p.earn === null ? old.earnPer : p.earn * 100, redeemPoints: p.points ?? old.redeemPoints, redeemValue: p.value === null ? old.redeemValue : p.value * 100, mode: form.pointsMode, cups: p.cups ?? old.cups ?? 10 }]);
  // ปิดรอบมารับแล้วช่องถูกซ่อน ใช้เวลาเดิม
  if (changed(PICKUP)) calls.push(['save_pickup', { ...(pickup.rules ?? { ...(catalog.settings.pickup ?? DEFAULT_PICKUP), on: form.pickOn, ship: form.pickShip }) }]);
  if (changed(['promos'])) calls.push(['save_promos', { promos }]);
  if (changed(['banners'])) calls.push(['save_banners', { banners: form.banners.map((b) => ({ ...b, title: b.title.trim(), productId: b.productId || null })) }]);
  if (changed(['spot'])) calls.push(['save_map', { shop: form.spot }]);
  if (changed(RULES)) calls.push(['save_delivery_rules', { ...delivery.rules }]);
  if (changed(['qrOpen'])) calls.push(['set_qr_open', { open: form.qrOpen }]);
  if (changed(['deviceName'])) calls.push(['register_device', { id: deviceId, name: form.deviceName.trim() }]);
  // ไว้ท้ายสุด LINE ไม่รับรหัสแล้วหมวดอื่นยังบันทึกได้
  if (changed(LINE)) calls.push(['save_line', { ...(secret && { secret }), ...(token && { token }), ...(loginId && { loginId }), ...(loginSecret && { loginSecret }), outOn: form.lineOut, doneOn: form.lineDone, outText: form.lineOutText.trim(), doneText: form.lineDoneText.trim() }]);
  const sound: Sound | null = changed(SOUND) ? { on: form.soundOn, volume: form.volume, cash: form.toneCash, claim: form.toneClaim, late: form.toneLate, repeat: form.repeat, quiet: form.quiet, from: form.quietFrom, to: form.quietTo } : null;
  // ช่องผิดที่กันการบันทึก นับเฉพาะกลุ่มที่แก้
  const touched = [SHOP, POINTS, PICKUP, ['promos'], ['banners'], [...RULES, 'spot'], ['deviceName'], LINE, SOUND] as (keyof Form)[][];
  const wrong = touched.filter(changed).flat().find((key) => problems[key]);
  return { problems, rules: delivery.rules, calls, sound, dirty: calls.length > 0 || sound !== null, wrong: wrong ? SECTION_OF[wrong] : null };
}
