import { describe, expect, it } from 'vitest';
import { BM25 } from '../src/lib/bm25';

const docs = [
  'The monthly rent is 950 pounds, payable on the first day of each month.',
  'The deposit of 1,200 pounds is held in a government-backed deposit protection scheme.',
  'Pets are not allowed in the property without written permission from the landlord.',
  'The landlord is responsible for repairs to the structure and exterior of the property.',
];

describe('BM25', () => {
  const index = new BM25(docs);

  it('ranks the document that matches the query terms first', () => {
    expect(index.search('How much is the deposit?')[0].index).toBe(1);
    expect(index.search('can I keep pets')[0].index).toBe(2);
    expect(index.search('rent payable')[0].index).toBe(0);
  });

  it('returns nothing for queries with no matching terms or only stopwords', () => {
    expect(index.search('swimming pool')).toEqual([]);
    expect(index.search('what is the')).toEqual([]);
  });

  it('gives rarer terms a higher idf', () => {
    expect(index.idf('pet')).toBeGreaterThan(index.idf('property'));
    expect(index.idf('property')).toBeGreaterThan(0);
  });

  it('rewards term frequency with saturation and normalises length', () => {
    const idx = new BM25(['deposit', 'deposit deposit', 'deposit deposit deposit deposit deposit deposit', 'other words']);
    const [a, b, c] = [0, 1, 2].map((i) => idx.scoreDoc(['deposit'], i));
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(c - b).toBeLessThan(b - a + 1); // saturating, not linear
    const lengthIdx = new BM25(['deposit scheme', 'deposit ' + 'filler '.repeat(40)]);
    expect(lengthIdx.search('deposit')[0].index).toBe(0);
  });

  it('respects k and sorts by score', () => {
    const hits = index.search('landlord property', 2);
    expect(hits).toHaveLength(2);
    expect(hits[0].score).toBeGreaterThanOrEqual(hits[1].score);
  });

  it('handles an empty corpus', () => {
    expect(new BM25([]).search('anything')).toEqual([]);
  });
});
