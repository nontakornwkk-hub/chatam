import { expect, it } from 'vitest';
import { promptPayPayload } from './promptpay';

it('builds a payload for a mobile number', () =>
  expect(promptPayPayload('089-999-9999', 5500)).toBe(
    '00020101021229370016A000000677010111011300668999999995802TH5303764540555.006304B4BA'));
it('builds a payload for a national ID', () =>
  expect(promptPayPayload('1234567890123', 12050)).toBe(
    '00020101021229370016A000000677010111021312345678901235802TH53037645406120.5063043E0A'));
it('refuses an invalid ID or amount', () => {
  expect(() => promptPayPayload('12345', 5500)).toThrow();
  expect(() => promptPayPayload('1899999999', 5500)).toThrow();
  expect(() => promptPayPayload('0899999999', 0)).toThrow();
  expect(() => promptPayPayload('0899999999', 10.5)).toThrow();
});
