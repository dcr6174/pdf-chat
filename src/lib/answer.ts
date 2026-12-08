import { tokenize, wordCount, retrievalQuestion } from './text';
import type { Chunk } from './chunk';

export interface RankedChunk {
  chunk: Chunk;
  /** 0-based rank in the retrieval result */
  rank: number;
  /** Optional cosine similarity between the question and the chunk (semantic mode). */
  similarity?: number;
  /** Optional per-sentence similarities, aligned with `chunk.sentences` (semantic mode). */
  sentenceSimilarity?: number[];
}

export interface AnswerSentence {
  text: string;
  page: number;
  chunkId: number;
  score: number;
  coverage: number;
}

export interface Answer {
  abstained: boolean;
  /** 0..1 — how much of the question the best evidence covers. */
  confidence: number;
  sentences: AnswerSentence[];
}

export interface AnswerOptions {
  maxSentences?: number;
  /** Below this confidence the answer abstains. */
  threshold?: number;
  /** How many retrieved chunks to read sentences from. */
  topChunks?: number;
}

export const ABSTAIN_MESSAGE = "I couldn't find this in the document.";

/**
 * Share of the question's (idf-weighted) terms that appear in a sentence. 1 means every term matched.
 * Terms missing from the whole document still count against coverage, which is what lets us abstain.
 */
export function termCoverage(queryTerms: string[], sentence: string, idf: (t: string) => number): number {
  if (!queryTerms.length) return 0;
  const present = new Set(tokenize(sentence));
  let total = 0, hit = 0;
  for (const t of queryTerms) {
    const w = Math.max(idf(t), 0.05);
    total += w;
    if (present.has(t)) hit += w;
  }
  return total ? hit / total : 0;
}

/** Map a cosine similarity (MiniLM-style, roughly 0.1–0.8) onto the same 0..1 confidence scale. */
export function similarityConfidence(sim: number | undefined): number {
  if (sim === undefined) return 0;
  return Math.min(1, Math.max(0, (sim - 0.3) / 0.4));
}

export function shouldAbstain(confidence: number, threshold = 0.5): boolean {
  return !(confidence >= threshold);
}

/** Score one sentence: coverage dominates, with small nudges for chunk rank, semantic match and length. */
export function scoreSentence(coverage: number, rank: number, words: number, similarity?: number): number {
  const rankPrior = 1 / (1 + rank);
  const lengthPenalty = words < 5 ? 0.25 : words > 60 ? 0.1 : 0;
  return coverage + 0.15 * rankPrior + 0.3 * similarityConfidence(similarity) - lengthPenalty;
}

/**
 * Extractive answer: pick the sentences from the top chunks that best cover the question.
 * Returns `abstained: true` when nothing covers enough of it.
 */
export function selectAnswer(
  question: string,
  ranked: RankedChunk[],
  idf: (t: string) => number,
  opts: AnswerOptions = {},
): Answer {
  const maxSentences = opts.maxSentences ?? 3;
  const threshold = opts.threshold ?? 0.5;
  const topChunks = opts.topChunks ?? 4;
  const terms = [...new Set(tokenize(retrievalQuestion(question)))];
  if (!terms.length || !ranked.length) return { abstained: true, confidence: 0, sentences: [] };

  const seen = new Set<string>();
  const candidates: (AnswerSentence & { order: number; semantic: number })[] = [];
  let order = 0;
  for (const r of ranked.slice(0, topChunks)) {
    r.chunk.sentences.forEach((text, si) => {
      const sim = r.sentenceSimilarity?.[si] ?? r.similarity;
      const key = text.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const coverage = termCoverage(terms, text, idf);
      const words = wordCount(text);
      candidates.push({
        text,
        page: r.chunk.page,
        chunkId: r.chunk.id,
        coverage,
        score: scoreSentence(coverage, r.rank, words, sim),
        semantic: similarityConfidence(sim),
        order: order++,
      });
    });
  }
  if (!candidates.length) return { abstained: true, confidence: 0, sentences: [] };

  candidates.sort((a, b) => b.score - a.score || a.order - b.order);
  const best = candidates[0];
  // Semantic similarity alone can carry a paraphrased question, but only with some lexical support.
  const confidence = Math.max(best.coverage, best.coverage > 0 ? best.semantic * 0.9 : 0);
  if (shouldAbstain(confidence, threshold)) return { abstained: true, confidence, sentences: [] };

  const picked = candidates
    .filter((c) => c.coverage > 0 && c.score >= best.score * 0.75 && wordCount(c.text) >= 4)
    .slice(0, maxSentences);
  if (!picked.includes(best)) picked.unshift(best);
  // Read in document order so the answer flows.
  picked.sort((a, b) => a.order - b.order);
  return { abstained: false, confidence, sentences: picked.map(({ order: _o, semantic: _s, ...s }) => s) };
}
