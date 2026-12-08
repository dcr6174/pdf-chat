import { describe, expect, it } from 'vitest';
import { cosine, rankByVector, reciprocalRankFusion } from '../src/lib/rrf';

describe('reciprocalRankFusion', () => {
  it('sums 1/(k+rank) across lists', () => {
    const fused = reciprocalRankFusion([[1, 2], [2, 3]], 60);
    const byId = Object.fromEntries(fused.map((f) => [f.index, f.score]));
    expect(byId[2]).toBeCloseTo(1 / 62 + 1 / 61);
    expect(byId[1]).toBeCloseTo(1 / 61);
    expect(byId[3]).toBeCloseTo(1 / 62);
    expect(fused[0].index).toBe(2);
  });

  it('promotes documents that both retrievers agree on', () => {
    const fused = reciprocalRankFusion([[5, 1, 9, 2], [7, 8, 2, 1]]);
    expect(fused.slice(0, 2).map((f) => f.index).sort()).toEqual([1, 2]);
  });

  it('is stable for ties and ignores duplicates within a list', () => {
    expect(reciprocalRankFusion([[4, 4, 3]]).map((f) => f.index)).toEqual([4, 3]);
    expect(reciprocalRankFusion([[1], [2]]).map((f) => f.index)).toEqual([1, 2]);
    expect(reciprocalRankFusion([])).toEqual([]);
  });
});

describe('vector ranking', () => {
  it('computes cosine similarity', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });
  it('ranks by similarity', () => {
    expect(rankByVector([1, 0], [[0, 1], [0.9, 0.1], [1, 1]]).map((h) => h.index)).toEqual([1, 2, 0]);
  });
});
