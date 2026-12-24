import { expect, it } from 'vitest';
import { distanceText, etaText, type Path, roughLeft, routeLeft } from './route';

// ไปทางตะวันออกราว 1,081 เมตร แล้วขึ้นเหนือราว 1,113 เมตร
const PATH: Path = [[100.5, 13.75], [100.51, 13.75], [100.51, 13.76]];

it('keeps the whole way at the start', () => {
  const r = routeLeft(PATH, 600, { lat: 13.75, lng: 100.5 });
  expect(r).toMatchObject({ path: PATH, seconds: 600, off: 0 });
  expect(r.meters).toBeGreaterThan(2150);
  expect(r.meters).toBeLessThan(2250);
});
it('drops what the rider has passed, and the time with it', () => {
  const r = routeLeft(PATH, 600, { lat: 13.755, lng: 100.5101 });
  expect(r.path).toHaveLength(2);
  expect(r.path[0]![1]).toBeCloseTo(13.755, 4);
  expect(r.seconds).toBeGreaterThan(140);
  expect(r.seconds).toBeLessThan(160);
  expect(r.off).toBeLessThan(15);
});
it('says how far the rider has left the way', () => {
  expect(routeLeft(PATH, 600, { lat: 13.745, lng: 100.505 }).off).toBeGreaterThan(500);
});
it('estimates from the straight line when there is no route', () => {
  const r = roughLeft({ lat: 13.75, lng: 100.5 }, { lat: 13.76, lng: 100.5 });
  expect(r).toMatchObject({ path: [], rough: true, meters: 1558 });
  expect(r.seconds).toBe(224);
  expect(etaText(r)).toBe('ถึงในราว 5 นาที');
  expect(etaText({ ...r, seconds: 301 })).toBe('ถึงในราว 10 นาที');
});
it('writes time and distance plainly', () => {
  const at = (meters: number, seconds: number) => ({ path: PATH, meters, seconds });
  expect(etaText(at(3200, 430))).toBe('ถึงในราว 8 นาที');
  expect(etaText(at(300, 5))).toBe('ถึงในราว 1 นาที');
  expect(etaText(at(80, 20))).toBe('ใกล้ถึงแล้ว');
  expect([distanceText(3240), distanceText(980), distanceText(430), distanceText(5)]).toEqual(['อีก 3.2 กม.', 'อีก 1.0 กม.', 'อีก 450 เมตร', 'อีก 50 เมตร']);
});
