import { parseCitations, formatCitation } from './cite';
import { splitSentences, tokenize } from './text';
import type { Chunk } from './chunk';

/**
 * Small models often forget to cite. For every generated sentence without a citation, find the retrieved
 * passage that shares most of its content words and append that page. Sentences with no clear support
 * (less than `minSupport` of their words found in any passage) are left uncited, so the reader can tell.
 */
export function attachCitations(text: string, chunks: Chunk[], minSupport = 0.6): string {
  const chunkTerms = chunks.map((c) => new Set(tokenize(c.text)));
  return splitSentences(text)
    .map((sentence) => {
      if (parseCitations(sentence).length) return sentence;
      const terms = [...new Set(tokenize(sentence))];
      if (!terms.length) return sentence;
      let best = -1, bestShare = 0;
      chunkTerms.forEach((set, i) => {
        const share = terms.filter((t) => set.has(t)).length / terms.length;
        if (share > bestShare) [best, bestShare] = [i, share];
      });
      if (best < 0 || bestShare < minSupport) return sentence;
      const cite = formatCitation([chunks[best].page]);
      return /[.!?]$/.test(sentence) ? `${sentence.slice(0, -1)} ${cite}${sentence.slice(-1)}` : `${sentence} ${cite}`;
    })
    .join(' ');
}
