import type { SalesReport } from '../../domain/api';
import { memberName } from '../../domain/member';

const amount = (v: number) => (v / 100).toFixed(2);

/** ข้อความที่ขึ้นต้นเหมือนสูตรต้องไม่ถูก Excel นำไปคำนวณ */
function text(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function reportCsv(r: SalesReport, fromDay: string, toDay: string): string {
  const service = (s: string) => r.services.find((x) => x.service === s)?.amount ?? 0;
  const rows = [
    ['ยอดขาย', fromDay, toDay],
    ['ยอดสุทธิ', amount(r.net)],
    ['จำนวนบิลที่ขาย', String(r.bills)],
    ['เงินสด', amount(r.cash)],
    ['พร้อมเพย์', amount(r.promptpay)],
    ['ติดหนี้', amount(r.credit)],
    ['รับชำระหนี้ เงินสด', amount(r.debtPaid.cash)],
    ['รับชำระหนี้ พร้อมเพย์', amount(r.debtPaid.promptpay)],
    ['ส่วนลด', amount(r.discounts)],
    ['คืนเงิน', amount(r.refunds)],
    ['กลับบ้าน', amount(service('takeaway'))],
    ['ทานที่ร้าน', amount(service('dine_in'))],
    ['จัดส่ง (รวมค่าส่ง)', amount(service('delivery'))],
    ['สมาชิกใหม่', String(r.members.joined)],
    ['ยอดจากสมาชิก', amount(r.members.net)],
    [],
    ['เมนู', 'จำนวน', 'ยอดก่อนส่วนลด'],
    ...r.products.map((p) => [text(p.name), String(p.qty), amount(p.amount)]),
    [],
    ['ตัวเลือก', 'กลุ่ม', 'จำนวน', 'เงินที่ได้เพิ่ม'],
    ...r.options.map((o) => [text(o.name), text(o.group), String(o.qty), amount(o.amount)]),
    [],
    ['สมาชิกที่มาบ่อย', 'บิล', 'ยอด'],
    ...r.members.top.map((m) => [text(memberName(m)), String(m.bills), amount(m.amount)]),
    [],
    ['ชั่วโมง', 'ยอดก่อนหักเงินคืน'],
    ...r.hours.map((h) => [`${String(h.hour).padStart(2, '0')}:00`, amount(h.amount)]),
  ];
  return '\ufeff' + rows.map((row) => row.join(',')).join('\r\n');
}
