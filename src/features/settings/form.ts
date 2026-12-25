import type { Catalog } from '../../domain/api';
import { NO_DELIVERY } from '../../domain/delivery';
import { isPromptPayId } from '../../domain/promptpay';
import { type DeliveryForm, deliveryForm, readDelivery } from '../delivery/delivery-form';
import { isLineSecret, isLineToken, isLoginId } from '../../domain/line';
import type { Sound, Tone } from '../tables/chime';

export type SectionId = 'shop' | 'rounds' | 'points' | 'payment' | 'delivery' | 'places' | 'queue' | 'tables' | 'line' | 'sound' | 'device';
export type Form = DeliveryForm & {
  shopName: string; promptpayId: string; dayCutoff: string; warnMin: string; lateMin: string;
  pointsOn: boolean; earn: string; points: string; value: string;
  qrOpen: boolean; deviceName: string; soundOn: boolean; volume: number; toneCash: Tone; toneClaim: Tone; toneLate: Tone; repeat: boolean; quiet: boolean; quietFrom: string; quietTo: string;
  lineSecret: string; lineToken: string; lineLoginId: string; lineLoginSecret: string; lineOut: boolean; lineDone: boolean; lineOutText: string; lineDoneText: string;
};
/** เฉพาะช่องที่แก้ ที่เหลือใช้ค่าล่าสุดจากร้านเสมอ */
export type Draft = Partial<Form>;
export type Problems = Partial<Record<keyof Form, string>>;
type Call = [fn: string, args: Record<string, unknown>];

/** ช่องที่เซิร์ฟเวอร์เก็บด้วยกัน */
const SHOP = ['shopName', 'promptpayId', 'dayCutoff', 'warnMin', 'lateMin'] as const;
const POINTS = ['pointsOn', 'earn', 'points', 'value'] as const;
const RULES = ['times', 'time', 'days', 'byKm', 'capacity', 'close', 'fee', 'free', 'within', 'perKm', 'max', 'phone'] as const;
const LINE = ['lineSecret', 'lineToken', 'lineLoginId', 'lineLoginSecret', 'lineOut', 'lineDone', 'lineOutText', 'lineDoneText'] as const;
const SOUND = ['soundOn', 'volume', 'toneCash', 'toneClaim', 'toneLate', 'repeat', 'quiet', 'quietFrom', 'quietTo'] as const;
const SECTION_OF: Record<keyof Form, SectionId> = {
  shopName: 'shop', phone: 'shop', dayCutoff: 'shop', times: 'rounds', time: 'rounds', days: 'rounds', capacity: 'rounds', close: 'rounds',
  pointsOn: 'points', earn: 'points', points: 'points', value: 'points', promptpayId: 'payment',
  spot: 'delivery', byKm: 'delivery', fee: 'delivery', free: 'delivery', within: 'delivery', perKm: 'delivery', max: 'delivery',
  warnMin: 'queue', lateMin: 'queue', qrOpen: 'tables', soundOn: 'sound', volume: 'sound', deviceName: 'device',
  toneCash: 'sound', toneClaim: 'sound', toneLate: 'sound', repeat: 'sound', quiet: 'sound', quietFrom: 'sound', quietTo: 'sound',
  lineSecret: 'line', lineToken: 'line', lineLoginId: 'line', lineLoginSecret: 'line', lineOut: 'line', lineDone: 'line', lineOutText: 'line', lineDoneText: 'line',
};

export function savedForm({ settings: s, devices }: Catalog, deviceId: string, sound: Sound): Form {
  return {
    ...deliveryForm(s.delivery ?? NO_DELIVERY, s.map?.shop ?? null),
    shopName: s.shopName, promptpayId: s.promptpayId, dayCutoff: s.dayCutoff, warnMin: String(s.warnMin), lateMin: String(s.lateMin),
    pointsOn: s.points.on, earn: String(s.points.earnPer / 100), points: String(s.points.redeemPoints), value: String(s.points.redeemValue / 100),
    qrOpen: s.qrOpen !== false, deviceName: devices.find((d) => d.id === deviceId)?.name ?? '', soundOn: sound.on, volume: sound.volume,
    toneCash: sound.cash, toneClaim: sound.claim, toneLate: sound.late, repeat: sound.repeat, quiet: sound.quiet, quietFrom: sound.from, quietTo: sound.to,
    lineSecret: '', lineToken: '', lineLoginId: '', lineLoginSecret: '', lineOut: s.line?.outOn ?? true, lineDone: s.line?.doneOn ?? true, lineOutText: s.line?.outText ?? '', lineDoneText: s.line?.doneText ?? '',
  };
}

const whole = (text: string, max: number) => (/^\d{1,6}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= max ? Number(text) : null);

/** กติกาแต้มที่พิมพ์ null คือช่องที่ยังไม่ถูก */
export const readPoints = (form: Form) => ({ earn: whole(form.earn, 10_000), points: whole(form.points, 100_000), value: whole(form.value, 10_000) });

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
  if (form.pointsOn) for (const key of ['earn', 'points', 'value'] as const) if (p[key] === null) problems[key] = 'ใส่ตัวเลขเต็มตั้งแต่ 1 ขึ้นไป';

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
  if (changed(POINTS)) calls.push(['save_point_rules', { on: form.pointsOn, earnPer: p.earn === null ? old.earnPer : p.earn * 100, redeemPoints: p.points ?? old.redeemPoints, redeemValue: p.value === null ? old.redeemValue : p.value * 100 }]);
  if (changed(['spot'])) calls.push(['save_map', { shop: form.spot }]);
  if (changed(RULES)) calls.push(['save_delivery_rules', { ...delivery.rules }]);
  if (changed(['qrOpen'])) calls.push(['set_qr_open', { open: form.qrOpen }]);
  if (changed(['deviceName'])) calls.push(['register_device', { id: deviceId, name: form.deviceName.trim() }]);
  // ไว้ท้ายสุด LINE ไม่รับรหัสแล้วหมวดอื่นยังบันทึกได้
  if (changed(LINE)) calls.push(['save_line', { ...(secret && { secret }), ...(token && { token }), ...(loginId && { loginId }), ...(loginSecret && { loginSecret }), outOn: form.lineOut, doneOn: form.lineDone, outText: form.lineOutText.trim(), doneText: form.lineDoneText.trim() }]);
  const sound: Sound | null = changed(SOUND) ? { on: form.soundOn, volume: form.volume, cash: form.toneCash, claim: form.toneClaim, late: form.toneLate, repeat: form.repeat, quiet: form.quiet, from: form.quietFrom, to: form.quietTo } : null;
  // ช่องผิดที่กันการบันทึก นับเฉพาะกลุ่มที่แก้
  const touched = [SHOP, POINTS, [...RULES, 'spot'], ['deviceName'], LINE, SOUND] as (keyof Form)[][];
  const wrong = touched.filter(changed).flat().find((key) => problems[key]);
  return { problems, rules: delivery.rules, calls, sound, dirty: calls.length > 0 || sound !== null, wrong: wrong ? SECTION_OF[wrong] : null };
}
