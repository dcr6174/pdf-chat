import { describe, expect, it } from 'vitest';
import { findHeadings, frequentTerms, suggestQuestions } from '../src/lib/suggest';

const pages = [
  { page: 1, text: 'Tenancy Agreement\n1. Rent and Payment\nThe rent is paid monthly. The rent is 950.\n2. Deposit\nThe deposit is 1,200.' },
  { page: 2, text: 'Section 3: Pets\nPets need consent. The landlord decides on pets.\nSigned: J. Doe, 12/03/2026' },
];

describe('suggestions', () => {
  it('finds headings and strips numbering', () => {
    expect(findHeadings(pages)).toEqual(['Tenancy Agreement', 'Rent and Payment', 'Deposit', 'Pets']);
  });
  it('finds frequent content words', () => {
    expect(frequentTerms(pages, 2).sort()).toEqual(['pets', 'rent']);
  });
  it('builds a few distinct questions', () => {
    const qs = suggestQuestions(pages, 4);
    expect(qs.length).toBeGreaterThan(0);
    expect(qs.length).toBeLessThanOrEqual(4);
    expect(qs[0]).toBe('What does the “Rent and Payment” section say?');
    expect(new Set(qs).size).toBe(qs.length);
  });
});
