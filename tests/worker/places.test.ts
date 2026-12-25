import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import type { PlaceEdit } from '../../src/domain/place';
import { post, rpc, send } from './helpers';

const PLACE: PlaceEdit = { id: '1f4cec23-25f0-428c-8a5a-41401772f650', name: 'ร้านทดลอง', kind: 'shop', lat: 6.64, lng: 100.42, hidden: false };
/** ลูกค้าไม่ได้ล็อกอิน */
const seen = async () => {
  const res = await send('/api/shop/places', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, { DB: env.DB });
  expect(res.status).toBe(200);
  return (await res.json()) as PlaceEdit[];
};

beforeEach(async () => { await env.DB.exec('DELETE FROM places'); });

it('shows the owner\'s places on the customer map too', async () => {
  expect(await seen()).toEqual([]);
  await rpc('save_place', PLACE);
  expect(await seen()).toEqual([PLACE]);
});
it('changes, hides and removes a place', async () => {
  await rpc('save_place', PLACE);
  await rpc('save_place', { ...PLACE, name: '  ชื่อใหม่ ', kind: 'cafe', lat: 6.65, hidden: true });
  expect(await seen()).toEqual([{ ...PLACE, name: 'ชื่อใหม่', kind: 'cafe', lat: 6.65, hidden: true }]);
  await rpc('remove_place', { id: PLACE.id });
  await rpc('remove_place', { id: PLACE.id }); // กดซ้ำไม่พัง
  expect(await seen()).toEqual([]);
});
it('refuses a place that cannot be right', async () => {
  for (const wrong of [{ name: '   ' }, { name: 'ก'.repeat(81) }, { kind: 'castle' }, { lat: 51.5, lng: -0.1 }, { id: '' }, { hidden: 'yes' }])
    expect((await post('save_place', { ...PLACE, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
  expect(await seen()).toEqual([]);
});
it('lets only the owner change places', async () => {
  expect((await post('save_place', PLACE, { DB: env.DB })).status).toBe(401);
  expect((await post('remove_place', { id: PLACE.id }, { DB: env.DB })).status).toBe(401);
  for (const fn of ['save_place', 'remove_place'])
    expect((await send(`/api/shop/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(PLACE) }, { DB: env.DB })).status).toBe(404);
});
