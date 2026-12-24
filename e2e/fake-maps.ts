import type { Page } from '@playwright/test';

/** แทน Google Maps ในเทสต์ ไม่ต้องใช้เน็ตหรือคีย์ เก็บเฉพาะสิ่งที่แอปเรียก */
const SCRIPT = `(() => {
  const ll = (p) => ({ lat: () => p.lat, lng: () => p.lng });
  const plain = (p) => (typeof p.lat === 'function' ? { lat: p.lat(), lng: p.lng() } : p);
  class Base { constructor() { this.on = {}; }
    addListener(n, f) { (this.on[n] ??= new Set()).add(f); return { remove: () => this.on[n].delete(f) }; }
    fire(n) { for (const f of [...(this.on[n] ?? [])]) f(); } }
  class Map extends Base {
    constructor(el, o) { super(); this.el = el; this.c = o.center; this.z = o.zoom; window.fakeMap = this; }
    getCenter() { return ll(this.c); } setCenter(p) { this.c = plain(p); this.fire('idle'); } panTo(p) { this.setCenter(p); }
    getZoom() { return this.z; } setZoom(z) { this.z = z; this.fire('zoom_changed'); }
    setOptions() {} fitBounds(b) { this.setCenter(b.points[0]); } getBounds() { return { contains: () => true }; }
  }
  class LatLng { constructor(p) { this.p = p; } }
  class LatLngBounds { constructor() { this.points = []; } extend(p) { this.points.push(p); return this; } }
  class OverlayView {
    setMap(m) { if (m) { this.m = m; this.onAdd(); this.draw(); } else this.onRemove(); }
    getPanes() { return { floatPane: this.m.el }; }
    getProjection() { return { fromLatLngToDivPixel: (l) => ({ x: 150 + (l.p.lng - this.m.c.lng) * 5000, y: 130 - (l.p.lat - this.m.c.lat) * 5000 }) }; }
  }
  window.google = { maps: { Map, LatLng, LatLngBounds, OverlayView, event: { addListenerOnce: (t, n, f) => { const l = t.addListener(n, () => { l.remove(); f(); }); return l; } } } };
  window.chatamMapReady();
})()`;
export const fakeMaps = (page: Page) => page.route('https://maps.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: SCRIPT }));
/** ลากแผนที่ไปจุดใหม่และซูมเข้าเหมือนใช้นิ้ว */
export const dragMap = (page: Page, lat: number, lng: number, zoom: number) => page.evaluate(([a, b, z]) => {
  const m = (window as unknown as { fakeMap: { fire(n: string): void; setCenter(p: object): void; setZoom(z: number): void } }).fakeMap;
  m.fire('dragstart');
  m.setCenter({ lat: a, lng: b });
  m.setZoom(z!);
}, [lat, lng, zoom]);
