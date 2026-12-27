import { expect, it } from 'vitest';
import type { SalesReport } from '../../domain/api';
import { reportCsv } from './csv';

const report: SalesReport = {
  net: -4550, bills: 2, cash: 5500, promptpay: 0, credit: 0, debtPaid: { cash: 2000, promptpay: 0 }, discounts: 500, refunds: 10050,
  products: [{ name: 'ชาไทย, "พิเศษ"', qty: 2, amount: 120000 }, { name: '=1+1', qty: -1, amount: -4500 }, { name: '@ชา', qty: 1, amount: 100 }],
  hours: [{ hour: 9, amount: 5500 }], refundBills: 1, previousNet: null, services: [{ service: 'takeaway', amount: -4550 }],
  options: [{ group: 'ท็อปปิ้ง', name: '+ชีส', qty: 2, amount: 3000 }],
  members: { joined: 1, net: 5500, top: [{ id: 'm', name: '=เมย์', phone: '0812345678', bills: 2, amount: 5500 }] },
};
const lines = () => reportCsv(report, '2026-12-23', '2026-12-24').split('\r\n');

it('opens as Thai in Excel', () => expect(reportCsv(report, 'a', 'b').charCodeAt(0)).toBe(0xfeff));
it('quotes commas and double quotes', () => expect(lines()).toContain('"ชาไทย, ""พิเศษ""",2,1200.00'));
it('keeps a product name from running as a formula', () => {
  expect(lines()).toContain("'=1+1,-1,-45.00");
  expect(lines()).toContain("'@ชา,1,1.00");
  expect(lines()).toContain("'+ชีส,ท็อปปิ้ง,2,30.00");
  expect(lines()).toContain("'=เมย์,2,55.00");
});
it('keeps debt repayments apart from sales', () => expect(lines()).toContain('รับชำระหนี้ เงินสด,20.00'));
it('leaves negative amounts as numbers', () => expect(lines()).toContain('ยอดสุทธิ,-45.50'));
it('names the days and hours', () => {
  expect(lines()[0]!.slice(1)).toBe('ยอดขาย,2026-12-23,2026-12-24');
  expect(lines()).toContain('09:00,55.00');
});
