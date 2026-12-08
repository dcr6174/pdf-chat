import { splitSentences, wordCount } from './text';

export interface PageText {
  /** 1-based page number */
  page: number;
  text: string;
}

export interface Chunk {
  id: number;
  page: number;
  text: string;
  sentences: string[];
  words: number;
}

export interface ChunkOptions {
  /** Aim for at least this many words per chunk. */
  minWords?: number;
  /** Never exceed this many words unless a single sentence is longer. */
  maxWords?: number;
  /** Roughly how many trailing words to repeat at the start of the next chunk. */
  overlapWords?: number;
}

/**
 * Page-aware chunking: chunks never span two pages, so every chunk has exactly one page to cite.
 * Chunks are built from whole sentences and overlap by about `overlapWords`.
 */
export function chunkPages(pages: PageText[], opts: ChunkOptions = {}): Chunk[] {
  const minWords = opts.minWords ?? 120;
  const maxWords = opts.maxWords ?? 200;
  const overlapWords = opts.overlapWords ?? 30;
  const chunks: Chunk[] = [];

  for (const { page, text } of pages) {
    const sentences = splitSentences(text);
    if (!sentences.length) continue;
    let current: string[] = [];
    let words = 0;
    let fresh = 0; // sentences added since the overlap was carried over

    const flush = () => {
      if (!current.length || fresh === 0) return;
      chunks.push({ id: chunks.length, page, text: current.join(' '), sentences: current, words });
      // carry the tail sentences over as overlap
      const carry: string[] = [];
      let carried = 0;
      for (let i = current.length - 1; i > 0 && carried < overlapWords; i--) {
        const w = wordCount(current[i]);
        if (carried + w > overlapWords * 2) break;
        carry.unshift(current[i]);
        carried += w;
      }
      current = carry;
      words = carried;
      fresh = 0;
    };

    for (const s of sentences) {
      const w = wordCount(s);
      if (words + w > maxWords && words >= minWords / 2) flush();
      current.push(s);
      words += w;
      fresh++;
      if (words >= minWords) flush();
    }
    // Merge a small trailing piece into the previous chunk of the same page if it fits.
    if (fresh > 0) {
      const prev = chunks[chunks.length - 1];
      const newPart = current.slice(current.length - fresh);
      const newWords = newPart.reduce((n, s) => n + wordCount(s), 0);
      if (prev && prev.page === page && newWords < minWords / 3 && prev.words + newWords <= maxWords) {
        prev.sentences = [...prev.sentences, ...newPart];
        prev.text = prev.sentences.join(' ');
        prev.words += newWords;
      } else {
        flush();
      }
    }
  }
  return chunks;
}

/**
 * Drop running headers and footers: lines that repeat (ignoring digits, so "Page 2" matches "Page 3")
 * on at least `minShare` of the pages. Only applies to documents with 3 or more pages.
 */
export function removeRepeatedLines(pages: PageText[], minShare = 0.6): PageText[] {
  if (pages.length < 3) return pages;
  const key = (line: string) => line.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const p of pages) {
    for (const k of new Set(p.text.split('\n').map(key).filter(Boolean))) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const repeated = new Set([...counts].filter(([, n]) => n >= Math.max(2, pages.length * minShare)).map(([k]) => k));
  if (!repeated.size) return pages;
  return pages.map((p) => ({ ...p, text: p.text.split('\n').filter((l) => !repeated.has(key(l))).join('\n') }));
}
