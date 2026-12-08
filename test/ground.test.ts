import { describe, expect, it } from 'vitest';
import { attachCitations } from '../src/lib/ground';

const chunk = (id: number, page: number, text: string) => ({ id, page, text, sentences: [text], words: 0 });
const chunks = [
  chunk(0, 1, 'The Tenant pays a security deposit of 1,325 pounds before moving in.'),
  chunk(1, 3, 'The Tenant must give at least one month written notice once the tenancy is rolling.'),
];

describe('attachCitations', () => {
  it('adds the supporting page to uncited generated sentences', () => {
    expect(attachCitations('The deposit is 1,325 pounds. The tenant must give one month written notice.', chunks)).toBe(
      'The deposit is 1,325 pounds [p. 1]. The tenant must give one month written notice [p. 3].',
    );
  });
  it('keeps citations the model already wrote and leaves unsupported sentences uncited', () => {
    expect(attachCitations('The deposit is protected [p. 1]. Swimming pools are heated daily.', chunks)).toBe(
      'The deposit is protected [p. 1]. Swimming pools are heated daily.',
    );
  });
});
