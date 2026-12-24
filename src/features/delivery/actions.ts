import { getBackend } from '../../backend';
import type { DeliveryRules, DeliveryStatus, MapSettings, RoundState, Spot } from '../../domain/delivery';
import type { Leg } from '../../domain/route';
import { enqueue } from '../../local/outbox';
import { refreshQueue } from '../../local/sync';
import { saveAndRefresh } from '../menu/save';

const base = () => ({ opId: crypto.randomUUID(), at: new Date().toISOString() });

/** ผลของแต่ละจุดเก็บในเครื่องก่อน จึงกดได้แม้เน็ตหลุดระหว่างทาง */
export const setDelivery = (orderId: string, status: DeliveryStatus, reason: string | null = null) => enqueue({ ...base(), kind: 'set_delivery', orderId, status, reason });
export const moveToRound = (orderId: string, to: { day: string; depart: string }) => enqueue({ ...base(), kind: 'set_delivery', orderId, status: 'pending', reason: null, to });
export const moveStop = (orderId: string, position: number) => enqueue({ ...base(), kind: 'move_stop', orderId, position });

export const markStop = (orderId: string, mark: { loaded?: boolean; linkSent?: boolean }) => enqueue({ ...base(), kind: 'mark_stop', orderId, ...mark });
/** ระยะถนนจากร้านถึงบ้าน null คือวัดไม่ได้ */
export const measure = (shop: Spot, home: Spot): Promise<number | null> =>
  getBackend().call<{ legs: Leg[] | null }>('round_way', { points: [shop, home] }).then((r) => r.legs?.[0]?.meters ?? null, () => null);

/** ที่เหลือนี้ทำที่ร้าน จึงต้องต่อเน็ต คืนข้อความเมื่อไม่สำเร็จ */
export const setRound = (day: string, depart: string, state: RoundState) => saveAndRefresh(() => getBackend().call('set_round', { day, depart, state }));
export const removeRound = (day: string, depart: string) => saveAndRefresh(() => getBackend().call('remove_round', { day, depart }));
/** shop เป็น undefined เมื่อตำแหน่งร้านไม่เปลี่ยน */
export const saveDelivery = (rules: DeliveryRules, shop?: Spot | null) => saveAndRefresh(async () => {
  if (shop !== undefined) await getBackend().call('save_map', { shop });
  await getBackend().call('save_delivery_rules', rules);
});
export const saveMap = (map: MapSettings) => saveAndRefresh(() => getBackend().call('save_map', map));
export const setPin = (orderId: string, spot: Spot | null) => saveAndRefresh(async () => {
  await getBackend().call('set_pin', { orderId, spot });
  await refreshQueue(getBackend());
});
