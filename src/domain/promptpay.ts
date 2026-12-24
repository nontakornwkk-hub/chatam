import type { Satang } from './money';

const field = (id: string, value: string) => id + String(value.length).padStart(2, '0') + value;

/** CRC-16/CCITT-FALSE ตามมาตรฐาน EMVCo */
function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function isPromptPayId(id: string): boolean {
  return /^(0\d{9}|\d{13})$/.test(id.replace(/[\s-]/g, ''));
}

export function promptPayPayload(id: string, amount: Satang): string {
  if (!isPromptPayId(id)) throw new Error('INVALID_PROMPTPAY_ID');
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('INVALID_AMOUNT');
  const digits = id.replace(/[\s-]/g, '');
  const target = digits.length === 13 ? field('02', digits) : field('01', '0066' + digits.slice(1));
  const body =
    field('00', '01') +
    field('01', '12') +
    field('29', field('00', 'A000000677010111') + target) +
    field('58', 'TH') +
    field('53', '764') +
    field('54', (amount / 100).toFixed(2)) +
    '6304';
  return body + crc16(body);
}
