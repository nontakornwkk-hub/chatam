import type { Page } from '@playwright/test';

/** ใช้ MapLibre จริงกับแผนที่เปล่า เทสต์จึงไม่ต้องใช้เน็ต */
export const fakeMaps = (page: Page) => page.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({
  headers: { 'access-control-allow-origin': '*' }, json: { version: 8, sources: {}, layers: [{ id: 'land', type: 'background', paint: { 'background-color': '#eee' } }] },
}));
