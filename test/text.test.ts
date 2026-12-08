import { describe, expect, it } from 'vitest';
import { splitSentences, stem, tokenize } from '../src/lib/text';

describe('tokenize', () => {
  it('lowercases, drops stopwords and stems plurals', () => {
    expect(tokenize('The payments are due on the 1st of each month')).toEqual(['payment', 'due', '1st', 'month']);
  });
  it('keeps numbers and handles possessives', () => {
    expect(tokenize("Tenant's deposit of 1,200")).toEqual(['tenant', 'deposit', '1', '200']);
  });
  it('stems common suffixes consistently', () => {
    expect(stem('renting')).toBe(stem('rent'));
    expect(stem('policies')).toBe('policy');
    expect(stem('boxes')).toBe('box');
    expect(stem('status')).toBe('status');
  });
});

describe('splitSentences', () => {
  it('splits on sentence punctuation but not on abbreviations', () => {
    expect(splitSentences('Rent is due monthly. See e.g. clause 4 for details. Pets are not allowed!')).toEqual([
      'Rent is due monthly.',
      'See e.g. clause 4 for details.',
      'Pets are not allowed!',
    ]);
  });
  it('treats short unpunctuated lines as headings and joins wrapped lines', () => {
    expect(splitSentences('4. Deposit\nThe deposit is held in a\nprotected scheme. It is returned.')).toEqual([
      '4. Deposit',
      'The deposit is held in a protected scheme.',
      'It is returned.',
    ]);
  });
});
