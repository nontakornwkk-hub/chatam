import type { PlaceKind } from '../domain/place';

/** ชื่อ สี และรูปในกรอบ 24x24 ของแต่ละชนิด สีเข้มพอให้อ่านชื่อบนพื้นแผนที่ และไม่ใช้สีส้มของเส้นทาง */
export const PLACE_LOOK: Record<PlaceKind, { label: string; color: string; path: string }> = {
  food: { label: 'ร้านอาหาร', color: '#a8480b', path: 'M8 3v7a2 2 0 0 1-4 0V3M6 12v9M6 3v6M17 21v-7h-3V8c0-3 1.5-5 3-5z' },
  cafe: { label: 'คาเฟ่ เครื่องดื่ม', color: '#7a4a2b', path: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v3M12 3v3' },
  shop: { label: 'ร้านค้า', color: '#1d5fa8', path: 'M5 8h14l-1 12H6zM9 8V7a3 3 0 0 1 6 0v1' },
  stay: { label: 'ที่พัก', color: '#a92f73', path: 'M3 19V6M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6M7 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3' },
  health: { label: 'สุขภาพ', color: '#b3261e', path: 'M12 5v14M5 12h14' },
  school: { label: 'โรงเรียน', color: '#3f5b73', path: 'M2 9l10-5 10 5-10 5zM6 11.5V17c3 2.5 9 2.5 12 0v-5.5' },
  faith: { label: 'วัด มัสยิด', color: '#6b5a12', path: 'M12 3v4M5 12l7-5 7 5M7 12v8M17 12v8M4 20h16M12 20v-4' },
  office: { label: 'ราชการ ธนาคาร', color: '#4b5563', path: 'M4 9l8-5 8 5zM6 12v5M10 12v5M14 12v5M18 12v5M4 20h16' },
  car: { label: 'ปั๊ม อู่ รถ', color: '#1f6b5c', path: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v3M17 16v3' },
  fun: { label: 'กีฬา ที่เที่ยว', color: '#2b702f', path: 'M12 3l6 8h-3l4 6H5l4-6H6zM12 17v4' },
  service: { label: 'บริการอื่น', color: '#5f4a94', path: 'M5 6h14v12H5zM9 6V4h6v2M5 12h14' },
};
