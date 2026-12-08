import { isStopword, tokenize, wordCount, splitSentences } from './text';
import type { PageText, Chunk } from './chunk';
import { BM25 } from './bm25';
import { selectAnswer, type Answer } from './answer';

/** Short, title-like lines that look like section headings. Numbering like "4." or "Section 2:" is stripped. */
export function findHeadings(pages: PageText[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const { text } of pages) {
    for (const raw of text.split('\n')) {
      const line = raw.replace(/\s+/g, ' ').trim();
      const n = wordCount(line);
      if (n < 1 || n > 7 || /[.!?,;:]$/.test(line) || !/^[\p{Lu}\d]/u.test(line)) continue;
      const cleaned = line
        .replace(/^(?:section|clause|part|chapter|article)\s+[\dIVX]+[.:)]?\s*/i, '')
        .replace(/^[\dIVX]+(?:\.\d+)*[.)]?\s+/, '')
        .trim();
      if (!/^\p{L}/u.test(cleaned) || cleaned.length < 4 || /\d{3,}/.test(cleaned)) continue;
      // Mostly letters, not a sentence fragment like a name and date line.
      const letters = cleaned.replace(/[^\p{L}]/gu, '').length;
      if (letters / cleaned.length < 0.7) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

/** Most frequent content words (shown un-stemmed), ignoring very short words. */
export function frequentTerms(pages: PageText[], limit = 5): string[] {
  const counts = new Map<string, { n: number; word: string }>();
  for (const { text } of pages) {
    for (const m of text.toLowerCase().matchAll(/\p{L}{4,}/gu)) {
      const w = m[0];
      if (isStopword(w)) continue;
      const key = tokenize(w)[0];
      if (!key) continue;
      const entry = counts.get(key);
      if (entry) entry.n++;
      else counts.set(key, { n: 1, word: w });
    }
  }
  return [...counts.values()]
    .filter((e) => e.n >= 2)
    .sort((a, b) => b.n - a.n || a.word.localeCompare(b.word))
    .slice(0, limit)
    .map((e) => e.word);
}

/** A handful of starter questions built from headings first, then frequent terms. */
export function suggestQuestions(pages: PageText[], max = 4): string[] {
  const questions: string[] = [];
  const used = new Set<string>();
  const headings = findHeadings(pages);
  // Skip the first heading if it is likely the document title, then prefer headings about frequent topics.
  const sections = headings.length > 2 ? headings.slice(1) : headings;
  const tf = new Map<string, number>();
  for (const { text } of pages) for (const t of tokenize(text)) tf.set(t, (tf.get(t) ?? 0) + 1);
  const weight = (h: string) => Math.max(0, ...tokenize(h).map((t) => tf.get(t) ?? 0));
  const ranked = sections
    .map((h, i) => ({ h, i, w: weight(h) }))
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .slice(0, Math.ceil(max * 0.75))
    .sort((a, b) => a.i - b.i)
    .map((x) => x.h);
  for (const h of ranked) {
    if (questions.length >= Math.ceil(max * 0.75)) break;
    const key = tokenize(h).join(' ');
    if (!key || used.has(key)) continue;
    used.add(key);
    questions.push(`What does the “${h}” section say?`);
  }
  for (const term of frequentTerms(pages, 10)) {
    if (questions.length >= max) break;
    const key = tokenize(term).join(' ');
    if ([...used].some((u) => u.split(' ').includes(key))) continue;
    used.add(key);
    questions.push(`What is said about the ${term}?`);
  }
  return questions;
}


/** Resolve a generated section question directly to the text following its heading. */
export function sectionAnswer(question: string, pages: PageText[]): Answer | undefined {
  const target = question.match(/^what does the\s+[“"‘'](.+?)[”"’']\s+section say[?.!]*$/i)?.[1];
  if (!target) return undefined;
  const normalize = (s: string) => s.normalize('NFC').trim().toLowerCase();
  const sentences: Answer['sentences'] = [];
  let found = false;
  for (const page of pages) {
    let lines: string[] = [];
    const flush = () => {
      for (const text of splitSentences(lines.join('\n'))) {
        if (wordCount(text) >= 3) sentences.push({ text, page: page.page, chunkId: -1, score: 1, coverage: 1 });
      }
      lines = [];
    };
    for (const line of page.text.split('\n')) {
      const heading = findHeadings([{page: page.page, text: line}])[0];
      if (heading && normalize(heading) === normalize(target)) {
        if (found) { flush(); break; }
        found = true;
        continue;
      }
      if (!found) continue;
      if (heading) { flush(); return sentences.length ? {abstained: false, confidence: 1, sentences: sentences.slice(0, 3)} : undefined; }
      lines.push(line);
    }
    flush();
    if (sentences.length >= 3) break;
  }
  return sentences.length ? {abstained: false, confidence: 1, sentences: sentences.slice(0, 3)} : undefined;
}

/** Only present starter questions that can actually be answered by current document evidence. */
export function groundedSuggestions(pages: PageText[], chunks: Chunk[], max = 4): string[] {
  const index = new BM25(chunks.map(c => c.text));
  return suggestQuestions(pages, max).filter(q => {
    if (sectionAnswer(q, pages)) return true;
    const ranked = index.search(q, 8).map((hit, rank) => ({chunk: chunks[hit.index], rank}));
    return !selectAnswer(q, ranked, t => index.idf(t)).abstained;
  });
}
