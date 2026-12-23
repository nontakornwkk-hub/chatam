import type { SalesReport } from '../../domain/api';

const amount = (v: number) => (v / 100).toFixed(2);

/** ข้อความที่ขึ้นต้นเหมือนสูตรต้องไม่ถูก Excel นำไปคำนวณ */
function text(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function reportCsv(r: SalesReport, fromDay: string, toDay: string): string {
  const rows = [
    ['ยอดขาย', fromDay, toDay],
    ['ยอดสุทธิ', amount(r.net)],
    ['จำนวนบิลที่ขาย', String(r.bills)],
    ['เงินสด', amount(r.cash)],
    ['พร้อมเพย์', amount(r.promptpay)],
    ['ส่วนลด', amount(r.discounts)],
    ['คืนเงิน', amount(r.refunds)],
    [],
    ['เมนู', 'จำนวน', 'ยอดก่อนส่วนลด'],
    ...r.products.map((p) => [text(p.name), String(p.qty), amount(p.amount)]),
    [],
    ['ชั่วโมง', 'ยอด'],
    ...r.hours.map((h) => [`${String(h.hour).padStart(2, '0')}:00`, amount(h.amount)]),
  ];
  return '\ufeff' + rows.map((row) => row.join(',')).join('\r\n');
}
