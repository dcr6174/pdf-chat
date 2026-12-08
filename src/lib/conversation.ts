import { tokenize, wordCount } from './text';
import type { Chunk } from './chunk';
import type { AnswerSentence } from './answer';

export function isSummaryRequest(question: string): boolean {
  return /^(?:please\s+)?(?:summari[sz]e(?:\s+(?:this|the|entire|whole|my))?(?:\s+(?:pdf|document|file|report))?|(?:give me\s+)?(?:a\s+)?(?:summary|overview)(?:\s+of\s+(?:this|the|my)\s+(?:document|pdf|file|report))?|what is (?:this|the) (?:document|pdf|file|report) about|(?:list\s+)?(?:the\s+)?key points)[?.!\s]*$/i.test(question.trim());
}

/** Carry the previous explicit topic only into likely follow-ups, not independent questions. */
export function contextualQuestion(question: string, previousTopic: string): string {
  const q = question.trim();
  if (!previousTopic || isSummaryRequest(q)) return q;
  const follow = /^(?:and\b|also\b|what about\b|how about\b|why\b|how so\b|when exactly\b|tell me more\b|explain more\b)/i.test(q)
    || /\b(?:it|that|they|those|them|this|its|their)\b/i.test(q);
  return follow ? q + ' ' + previousTopic : q;
}

/** Extractive overview: choose informative, nonduplicate sentences across the document. */
export function summarizeChunks(chunks: Chunk[], limit = 5): AnswerSentence[] {
  const seen = new Set<string>();
  const pool = chunks.flatMap(c => c.sentences.map(text => ({ text, page: c.page, chunkId: c.id })))
    .filter(s => {
      const key = s.text.toLowerCase().replace(/\s+/g, ' ').trim();
      const words = wordCount(s.text);
      if (words < 5 || words > 100 || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const counts = new Map<string, number>();
  for (const s of pool) for (const t of new Set(tokenize(s.text))) counts.set(t, (counts.get(t) ?? 0) + 1);
  const candidates = pool.map((s, order) => {
    const terms = [...new Set(tokenize(s.text))];
    const score = terms.reduce((n,t) => n + Math.log1p(counts.get(t) ?? 0), 0) / Math.sqrt(Math.max(1, terms.length));
    return { ...s, score, coverage: 0, order };
  });
  const picked: typeof candidates = [];
  const pages = new Set<number>();
  for (const candidate of [...candidates].sort((a,b) => b.score - a.score || a.order - b.order)) {
    if (picked.length >= limit) break;
    if (pages.has(candidate.page)) continue;
    pages.add(candidate.page);
    picked.push(candidate);
  }
  for (const candidate of [...candidates].sort((a,b) => b.score - a.score || a.order - b.order)) {
    if (picked.length >= limit) break;
    if (!picked.includes(candidate)) picked.push(candidate);
  }
  return picked.sort((a,b) => a.order - b.order).map(({order: _, ...s}) => s);
}
