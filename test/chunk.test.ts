import { describe, expect, it } from 'vitest';
import { chunkPages } from '../src/lib/chunk';
import { wordCount } from '../src/lib/text';

const sentence = (i: number) => `Sentence number ${i} talks about topic ${i} in exactly ten words.`;
const page = (n: number, count: number, offset = 0) => ({
  page: n,
  text: Array.from({ length: count }, (_, i) => sentence(i + offset)).join(' '),
});

describe('chunkPages', () => {
  it('never crosses page boundaries and keeps page numbers', () => {
    const chunks = chunkPages([page(1, 30), page(2, 30, 100)]);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) {
      const pageOfText = c.text.includes('number 1') && !c.text.includes('number 10') ? 1 : c.page;
      expect([1, 2]).toContain(pageOfText);
      if (c.page === 1) expect(c.text).not.toMatch(/number 1\d\d/);
      if (c.page === 2) expect(c.text).toMatch(/number 1\d\d/);
    }
    expect(chunks.map((c) => c.id)).toEqual(chunks.map((_, i) => i));
  });

  it('produces chunks within the word budget', () => {
    const chunks = chunkPages([page(1, 80)], { minWords: 120, maxWords: 200, overlapWords: 30 });
    for (const c of chunks) {
      expect(c.words).toBe(wordCount(c.text));
      expect(c.words).toBeLessThanOrEqual(200);
    }
    expect(chunks.slice(0, -1).every((c) => c.words >= 120)).toBe(true);
  });

  it('overlaps consecutive chunks on the same page', () => {
    const chunks = chunkPages([page(1, 60)], { minWords: 120, maxWords: 200, overlapWords: 30 });
    for (let i = 1; i < chunks.length; i++) {
      const prevLast = chunks[i - 1].sentences.at(-1)!;
      expect(chunks[i].sentences).toContain(prevLast);
    }
  });

  it('covers every sentence at least once', () => {
    const chunks = chunkPages([page(1, 47)]);
    const all = new Set(chunks.flatMap((c) => c.sentences));
    for (let i = 0; i < 47; i++) expect(all.has(sentence(i))).toBe(true);
  });

  it('keeps a short page as a single chunk and skips empty pages', () => {
    const chunks = chunkPages([{ page: 1, text: 'Just one short line here.' }, { page: 2, text: '   ' }, page(3, 3)]);
    expect(chunks.map((c) => c.page)).toEqual([1, 3]);
    expect(chunks[0].text).toBe('Just one short line here.');
  });

  it('folds a tiny trailing remainder into the previous chunk', () => {
    const chunks = chunkPages([page(1, 13)], { minWords: 120, maxWords: 200, overlapWords: 30 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0].sentences).toHaveLength(13);
  });
});

describe('removeRepeatedLines', () => {
  it('drops running headers and page numbers but keeps body text', async () => {
    const { removeRepeatedLines } = await import('../src/lib/chunk');
    const words = ['alpha', 'beta', 'gamma', 'delta'];
    const pages = [1, 2, 3, 4].map((n) => ({ page: n, text: `ACME Manual - Confidential\nThe ${words[n - 1]} section is unique.\nPage ${n} of 4` }));
    pages[2].text += '\nACME warranty lasts two years.';
    const cleaned = removeRepeatedLines(pages);
    expect(cleaned[0].text).toBe('The alpha section is unique.');
    expect(cleaned[2].text).toContain('ACME warranty lasts two years.');
    expect(removeRepeatedLines(pages.slice(0, 2))).toEqual(pages.slice(0, 2));
  });
});
