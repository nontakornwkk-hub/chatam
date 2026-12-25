import type { LineOffer } from './line';
import type { Satang } from './money';
import type { Order } from './order';
import type { RouteLeft } from './route';

export type Spot = { lat: number; lng: number };
export type DeliveryStatus = 'pending' | 'delivered' | 'failed';
/** สิ่งที่เจ้าของกรอกตอนรับออเดอร์ depart คือเวลาออกของรอบ เช่น 11:30 */
export type DeliveryDraft = { day: string; depart: string; name: string; phone: string; address: string; mapUrl: string; fee: Satang; /** หมุดบ้าน */ pin?: Spot | null; /** ระยะถนนจากร้านตอนคิดเงิน null คือไม่ได้วัด */ meters?: number | null; /** เจ้าของพิมพ์ค่าส่งเอง */ typed?: boolean };
export type Delivery = DeliveryDraft & { status: DeliveryStatus; reason: string | null; settledAt: string | null; /** ลำดับจุดส่งในรอบ น้อยไปก่อน */ position: number; /** รหัสในลิงก์ติดตาม มีเมื่อเซิร์ฟเวอร์รับบิลแล้ว */ code?: string; /** ระยะถนนของหมุดปัจจุบัน ลูกค้าอาจย้ายหมุดหลังจ่าย */ pinMeters?: number | null; /** ของขึ้นรถแล้ว */ loaded?: boolean; linkSent?: boolean; /** จุดสังเกตที่ลูกค้าพิมพ์ตอนปักหมุด */ pinNote?: string };
/** ค่าส่งตามระยะ ราคาเริ่มต้นใช้ fee รวม within กม. แรก เกินแล้วคิดเพิ่ม กม. ละ perKm ส่งไม่เกิน max กม. */
export type KmFee = { within: number; perKm: Satang; max: number };
export type DeliveryRules = { times: string[]; capacity: number; fee: Satang; /** เบอร์ที่ลูกค้ากดโทรหาร้าน */ phone?: string;
  /** วันที่ส่ง 0 คือวันอาทิตย์ */ days?: number[]; /** ปิดรับก่อนออกกี่นาที */ closeMin?: number; /** 0 คือไม่มีส่งฟรี */ freeOver?: Satang; /** null คือราคาเดียว */ km?: KmFee | null };
/** shop คือจุดเริ่มของแผนที่ตอนยังไม่มีหมุด */
export type MapSettings = { shop: Spot | null };
/** at คือเวลาของตำแหน่งที่ลูกค้าเห็นอยู่ */
export type RiderStatus = { at: string | null };
/** held คือรอบกลับร้านแล้วแต่บิลนี้ยังไม่ได้ส่ง */
export type TrackState = 'making' | 'ready' | 'out' | 'held' | 'delivered' | 'failed' | 'cancelled';
/** สิ่งที่ลูกค้าเห็นจากลิงก์ ไม่มีชื่อ เบอร์ หรือที่อยู่ เพราะลิงก์อาจถูกส่งต่อ มีแค่หมุดของบิลนี้ */
export type DeliveryView = {
  shopName: string; phone: string; queueNo: string; total: Satang; depart: string; departAt: string; state: TrackState;
  /** จำนวนจุดก่อนถึงบิลนี้ มีเฉพาะตอนกำลังส่ง */ ahead: number | null;
  settledAt: string | null; items: { name: string; qty: number; options: string[] }[];
  pin: Spot | null; canPin: boolean; /** มีจุดสังเกตแล้ว ไม่ส่งข้อความกลับเพราะลิงก์อาจถูกส่งต่อ */ noted: boolean; /** มีเฉพาะตอนกำลังส่งบิลนี้ */ rider: (Spot & { at: string }) | null;
  /** มีเฉพาะตอนบิลนี้เป็นจุดถัดไปและมีหมุดบ้าน */ route: RouteLeft | null;
  /** เวลาของเซิร์ฟเวอร์ นาฬิกามือถือลูกค้าอาจไม่ตรง */ now: string; map: MapSettings; /** null คือไม่มีแจ้งเตือนให้กด */ line: LineOffer | null;
};
/** อยู่ใต้ /t/ เพราะเป็นเส้นทางที่ลูกค้าเปิดได้โดยไม่ล็อกอิน */
export const TRACK_PATH = '/t/d/';
export const trackPath = (code: string) => TRACK_PATH + code;
/** มีเฉพาะรอบพิเศษและรอบที่ออกไปแล้ว */
export type RoundRow = { day: string; depart: string; departedAt: string | null; returnedAt: string | null };
export type RoundState = 'open' | 'out' | 'back';
export type Stop = Order & { delivery: Delivery };
export type Round = { depart: string; state: RoundState; regular: boolean; departedAt: string | null; returnedAt: string | null; stops: Stop[] };

/** ข้อมูลร้านที่เก็บไว้จากรุ่นก่อนยังไม่มีเรื่องจัดส่ง */
export const NO_DELIVERY: DeliveryRules = { times: [], capacity: 10, fee: 0 };
export const isDepart = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** เวลาออกจริง รอบที่เวลาก่อนเวลาตัดวันเป็นของคืนถัดไปในวันขายเดียวกัน */
export function departAt(day: string, depart: string, cutoff: string): Date {
  const at = Date.parse(`${day}T${depart}:00+07:00`);
  return new Date(depart < cutoff ? at + 86400000 : at);
}

export const isStop = (o: Order): o is Stop => o.delivery != null && o.status !== 'cancelled';

/** รอบประจำออกในวันนี้หรือไม่ */
export const runsOn = (rules: DeliveryRules, day: string) => rules.days?.includes(new Date(day).getUTCDay()) ?? true;

export function roundsOf(day: string, rules: DeliveryRules, rows: RoundRow[], orders: Order[], cutoff: string): Round[] {
  const today = rows.filter((r) => r.day === day);
  const stops = orders.filter(isStop).filter((o) => o.delivery.day === day);
  const regular = runsOn(rules, day) ? rules.times : [];
  const times = new Set([...regular, ...today.map((r) => r.depart), ...stops.map((o) => o.delivery.depart)]);
  return [...times]
    .sort((a, b) => departAt(day, a, cutoff).getTime() - departAt(day, b, cutoff).getTime())
    .map((depart) => {
      const row = today.find((r) => r.depart === depart);
      return {
        depart, regular: regular.includes(depart), departedAt: row?.departedAt ?? null, returnedAt: row?.returnedAt ?? null,
        state: row?.returnedAt ? 'back' : row?.departedAt ? 'out' : 'open',
        stops: stops.filter((o) => o.delivery.depart === depart).sort((a, b) => a.delivery.position - b.delivery.position),
      };
    });
}

export type RoundBlock = 'gone' | 'full' | 'past';
/** เหตุผลที่ใส่ออเดอร์ในรอบนี้ไม่ได้ รอบที่เลยเวลาแต่มีของรออยู่ยังเพิ่มได้ เพราะเจ้าของยังไม่ออก */
export function roundBlock(round: Round, day: string, capacity: number, cutoff: string, now: Date): RoundBlock | null {
  if (round.state !== 'open') return 'gone';
  if (round.stops.length >= capacity) return 'full';
  return round.stops.length === 0 && departAt(day, round.depart, cutoff) < now ? 'past' : null;
}

/** เลยเวลาปิดรับของรอบประจำ เจ้าของยังเพิ่มบิลเองได้ */
export const isClosed = (round: Round, day: string, closeMin: number, cutoff: string, now: Date) =>
  closeMin > 0 && round.regular && round.state === 'open' && now.getTime() >= departAt(day, round.depart, cutoff).getTime() - closeMin * 60_000;

/** ตำแหน่งใหม่เมื่อเลื่อนจุดที่ index ขึ้นหนึ่งขั้น */
export function positionAbove(stops: Stop[], index: number): number {
  const above = stops[index - 1]!.delivery.position;
  const before = stops[index - 2]?.delivery.position;
  return before === undefined ? above - 60000 : (before + above) / 2;
}

/** หมุดแม่นที่สุด รองลงมาคือลิงก์ที่ลูกค้าส่งมา */
export const navigateUrl = (d: Pick<Delivery, 'mapUrl' | 'address' | 'pin'>) =>
  d.pin ? `https://www.google.com/maps/dir/?api=1&destination=${d.pin.lat},${d.pin.lng}` : d.mapUrl || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}`;

/** รับเฉพาะลิงก์ https คืน null ถ้าไม่ใช่ */
export function parseMapUrl(text: string): string | null {
  const url = URL.parse(text.trim());
  return url?.protocol === 'https:' ? url.href : null;
}
