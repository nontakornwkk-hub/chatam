import { expect, it } from 'vitest';
import { codeProblem } from './shop-code';

it('accepts a code of 8 characters or more, numbers or letters', () => {
  for (const code of ['48302917', 'ชาไทยหวานน้อย', 'fries and tea']) expect(codeProblem(code)).toBeNull();
});
it('refuses a code that is short or easy to guess', () => {
  for (const code of ['', '4830291', '   4830291   ', 'x'.repeat(65), '11111111', '12121212', '12345678', '87654321', 'abcdefgh', '01234567890']) expect(codeProblem(code)).not.toBeNull();
});
it('refuses a number that customers can see, however it is written', () => {
  for (const code of ['0812345678', '081-234-5678']) expect(codeProblem(code, ['', '081 234 5678'])).toContain('เบอร์');
  expect(codeProblem('48302917', ['', '0812345678'])).toBeNull();
});
