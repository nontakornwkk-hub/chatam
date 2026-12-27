import { expect, it } from 'vitest';
import { codeProblem } from './shop-code';

it('accepts 6 digits or more', () => {
  for (const code of ['483029', '48302917', ' 4830291755 ']) expect(codeProblem(code)).toBeNull();
});
it('refuses a code that is short or easy to guess', () => {
  for (const code of ['', '48302', '   48302   ', '48302917'.repeat(9), '111111', '121212', '123456', '12345678', '654321', '01234567890']) expect(codeProblem(code)).not.toBeNull();
});
it('refuses anything the number pad cannot type', () => {
  for (const code of ['fries and tea', '4830-2917', 'ชาไทย48302917']) expect(codeProblem(code)).toBe('ใช้ตัวเลขเท่านั้น');
});
it('refuses a number that customers can see, however it is written', () => {
  for (const seen of ['0812345678', '081-234-5678']) expect(codeProblem('0812345678', ['', seen])).toContain('เบอร์');
  expect(codeProblem('48302917', ['', '0812345678'])).toBeNull();
});
