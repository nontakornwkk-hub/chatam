import type { Page } from '@playwright/test';

const headers = { 'access-control-allow-origin': '*' };
/** ใช้ MapLibre จริงกับแผนที่เปล่า เทสต์จึงไม่ต้องใช้เน็ต */
export const fakeMaps = (page: Page) => page.route('https://tiles.openfreemap.org/**', (r) => (r.request().url().includes('/fonts/')
  ? r.fulfill({ headers, contentType: 'application/x-protobuf', body: '' }) // ชุดตัวอักษรเปล่า
  : r.fulfill({ headers, json: { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'land', type: 'background', paint: { 'background-color': '#eee' } }] } })));
