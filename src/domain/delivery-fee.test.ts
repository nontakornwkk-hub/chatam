import { describe, expect, it } from 'vitest';
import type { DeliveryRules, Stop } from './delivery';
import { feeFor, feeNote, feeShort, rulesText } from './delivery-fee';

const flat: DeliveryRules = { times: ['11:30', '17:00'], capacity: 10, fee: 2000 };
const km: DeliveryRules = { ...flat, km: { within: 3, perKm: 500, max: 10 } };

describe('working out the fee', () => {
  it('charges one price whatever the distance', () => expect(feeFor(flat, 10000, 9000)).toEqual({ fee: 2000, why: 'flat', far: false }));
  it('adds a full price for every started kilometre past the first ones', () => {
    for (const [meters, fee] of [[0, 2000], [3000, 2000], [3001, 2500], [4000, 2500], [4200, 3000]] as const) expect(feeFor(km, 0, meters).fee).toBe(fee);
  });
  it('uses the starting price until the distance is known', () => expect(feeFor(km, 0, null)).toEqual({ fee: 2000, why: 'unknown', far: false }));
  it('says when a home is too far but still gives a price', () => expect(feeFor(km, 0, 10_001)).toEqual({ fee: 6000, why: 'km', far: true }));
  it('is free from the chosen amount in both ways of charging', () => {
    for (const rules of [flat, km]) {
      expect(feeFor({ ...rules, freeOver: 30000 }, 29999, 5000).fee).toBeGreaterThan(0);
      expect(feeFor({ ...rules, freeOver: 30000 }, 30000, 5000)).toMatchObject({ fee: 0, why: 'free' });
    }
    expect(feeFor({ ...flat, freeOver: 0 }, 0, null).fee).toBe(2000);
  });
});

it('explains where the price comes from', () => {
  const note = (rules: DeliveryRules, goods: number, meters: number | null) => feeNote(rules, feeFor(rules, goods, meters), meters);
  expect(note(flat, 0, 5000)).toBeNull();
  expect(note(km, 0, null)).toBe('ยังไม่ได้คิดตามระยะ ใช้ราคาเริ่มต้น');
  expect(note(km, 0, 12_340)).toBe('คิดจาก 12.3 กม. · ไกลเกิน 10 กม. ที่ตั้งไว้');
  expect(note({ ...km, freeOver: 100 }, 100, 1000)).toBe('ซื้อครบ 1 บาท ส่งฟรี');
});

describe('a pin that moves after the sale', () => {
  const stop = (fee: number, meters: number | null, pinMeters: number | null) => ({ total: 10000 + fee, delivery: { fee, meters, pinMeters } }) as Stop;
  it('reports what is missing only when the new home costs more', () => {
    expect(feeShort(stop(2000, 2000, 6000), km)).toBe(1500);
    expect(feeShort(stop(2000, 2000, 2900), km)).toBe(0);
    expect(feeShort(stop(2000, null, 6000), km)).toBe(1500);
    expect(feeShort(stop(2000, 2000, null), km)).toBe(0);
    expect(feeShort(stop(2000, 2000, 6000), flat)).toBe(0);
  });
  it('respects a price the owner chose for the same home', () => expect(feeShort(stop(1000, 6000, 6000), km)).toBe(0));
  it('stays quiet when the bill is large enough to go free', () => expect(feeShort(stop(0, 2000, 6000), { ...km, freeOver: 10000 })).toBe(0));
});

it('sums up the rules in one line', () => {
  expect(rulesText(flat)).toBe('ส่งทุกวัน รอบ 11:30, 17:00 รอบละไม่เกิน 10 บิล ค่าส่ง 20 บาท');
  expect(rulesText({ ...km, days: [0, 6], closeMin: 45, freeOver: 30000 }))
    .toBe('ส่งวันเสาร์ อาทิตย์ รอบ 11:30, 17:00 สั่งได้ถึง 10:45, 16:15 รอบละไม่เกิน 10 บิล ค่าส่ง 20 บาท รวม 3 กม. แรก เกินแล้วคิดเพิ่ม กม. ละ 5 บาท ไกลสุด 10 กม. ซื้อครบ 300 บาทส่งฟรี');
  expect(rulesText({ times: [], capacity: 1, fee: 0 })).toBe('ส่งทุกวัน ยังไม่มีเวลาประจำ รอบละไม่เกิน 1 บิล ส่งฟรีทุกบิล');
});
