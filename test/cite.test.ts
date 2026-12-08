import { describe, expect, it } from 'vitest';
import { formatCitation, parseCitations } from '../src/lib/cite';
import { locate, overlapping } from '../src/lib/locate';

describe('formatCitation', () => {
  it('formats single pages, ranges and lists', () => {
    expect(formatCitation([3])).toBe('[p. 3]');
    expect(formatCitation([4, 3])).toBe('[pp. 3–4]');
    expect(formatCitation([2, 5, 3, 3])).toBe('[pp. 2–3, 5]');
    expect(formatCitation([1, 2, 3, 7, 9, 10])).toBe('[pp. 1–3, 7, 9–10]');
  });
  it('ignores invalid pages', () => {
    expect(formatCitation([])).toBe('');
    expect(formatCitation([0, -1, 2.5])).toBe('');
  });
});

describe('parseCitations', () => {
  it('finds citations written by a model', () => {
    const text = 'Rent is 950 [p. 1]. Deposit rules [pp. 2-3] and notice [pp. 3, 5].';
    expect(parseCitations(text).map((c) => c.pages)).toEqual([[1], [2, 3], [3, 5]]);
    const first = parseCitations(text)[0];
    expect(text.slice(first.start, first.end)).toBe('[p. 1]');
  });
  it('round-trips formatCitation', () => {
    expect(parseCitations(formatCitation([2, 3, 4, 8]))[0].pages).toEqual([2, 3, 4, 8]);
  });
});

describe('locate', () => {
  it('finds a sentence regardless of line breaks and spacing', () => {
    const page = 'The deposit is held in a\nprotected   scheme. It is returned.';
    const r = locate(page, 'The deposit is held in a protected scheme.')!;
    expect(page.slice(r[0], r[1])).toBe('The deposit is held in a\nprotected   scheme.');
    expect(locate(page, 'not here')).toBeNull();
  });
  it('lists text spans that overlap a range', () => {
    expect(overlapping([[0, 5], [6, 10], [11, 20]], [4, 8])).toEqual([0, 1]);
  });
});
