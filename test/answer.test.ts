import { describe, expect, it } from 'vitest';
import { BM25 } from '../src/lib/bm25';
import { chunkPages } from '../src/lib/chunk';
import { selectAnswer, shouldAbstain, termCoverage, scoreSentence, similarityConfidence } from '../src/lib/answer';

const pages = [
  {
    page: 1,
    text:
      'Tenancy Agreement\nThis agreement is between the landlord and the tenant. The term is twelve months. ' +
      'The monthly rent is 950 pounds. Rent is payable on the first day of each month by bank transfer.',
  },
  {
    page: 2,
    text:
      'Deposit\nThe tenant pays a deposit of 1,200 pounds. The deposit is protected in an approved scheme within 30 days. ' +
      'Pets\nNo pets may be kept at the property without written consent from the landlord.',
  },
  {
    page: 3,
    text: 'Ending the tenancy\nEither party may end the tenancy by giving two months written notice. Keys must be returned on the last day.',
  },
];

const chunks = chunkPages(pages, { minWords: 20, maxWords: 60, overlapWords: 5 });
const index = new BM25(chunks.map((c) => c.text));
const ask = (q: string, threshold?: number) =>
  selectAnswer(q, index.search(q, 5).map((h, rank) => ({ chunk: chunks[h.index], rank })), (t) => index.idf(t), { threshold });

describe('selectAnswer', () => {
  it('extracts the sentence that answers the question, with its page', () => {
    const a = ask('How much is the deposit?');
    expect(a.abstained).toBe(false);
    expect(a.sentences.some((s) => s.text.includes('1,200') && s.page === 2)).toBe(true);
  });

  it('cites the right page for another question', () => {
    const a = ask('How much notice to end the tenancy?');
    expect(a.abstained).toBe(false);
    expect(a.sentences[0].page).toBe(3);
    expect(a.sentences.map((s) => s.text).join(' ')).toContain('two months written notice');
  });

  it('limits the number of sentences and keeps document order', () => {
    const a = selectAnswer('rent deposit pets notice', index.search('rent deposit pets notice', 5).map((h, rank) => ({ chunk: chunks[h.index], rank })), (t) => index.idf(t), { maxSentences: 2, threshold: 0.1 });
    expect(a.sentences.length).toBeLessThanOrEqual(3);
    const pagesInOrder = a.sentences.map((s) => s.page);
    expect([...pagesInOrder].sort()).toEqual(pagesInOrder);
  });

  it('abstains when the question is not covered by the document', () => {
    expect(ask('Is there a swimming pool?').abstained).toBe(true);
    expect(ask('What is the council tax band of the garden shed?').abstained).toBe(true);
  });

  it('abstains on empty or stopword-only questions', () => {
    expect(ask('').abstained).toBe(true);
    expect(ask('what is it?').abstained).toBe(true);
  });

  it('a stricter threshold abstains where a looser one answers', () => {
    const q = 'deposit refund timeline';
    expect(ask(q, 0.15).abstained).toBe(false);
    expect(ask(q, 0.9).abstained).toBe(true);
  });

  it('semantic similarity can lift a partially matched paraphrase over the threshold', () => {
    const q = 'deposit safeguarding';
    const ranked = index.search(q, 5).map((h, rank) => ({ chunk: chunks[h.index], rank }));
    const lexical = selectAnswer(q, ranked, (t) => index.idf(t));
    const semantic = selectAnswer(q, ranked.map((r) => ({ ...r, similarity: 0.75 })), (t) => index.idf(t));
    expect(lexical.abstained).toBe(true);
    expect(semantic.abstained).toBe(false);
  });
});

describe('sentence-level similarity', () => {
  it('prefers the sentence the embedding model rates closest when lexical scores tie', () => {
    const q = 'deposit';
    const ranked = index.search(q, 5).map((h, rank) => ({ chunk: chunks[h.index], rank }));
    const target = ranked[0].chunk.sentences.findIndex((s) => s.includes('approved scheme'));
    expect(target).toBeGreaterThan(-1);
    const sims = ranked[0].chunk.sentences.map((_, i) => (i === target ? 0.8 : 0.2));
    const a = selectAnswer(q, [{ ...ranked[0], sentenceSimilarity: sims }, ...ranked.slice(1)], (t) => index.idf(t), { maxSentences: 1 });
    expect(a.sentences.map((s) => s.text).join(' ')).toContain('approved scheme');
  });
});

describe('scoring helpers', () => {
  it('termCoverage weights terms by idf', () => {
    const idf = (t: string) => (t === 'deposit' ? 3 : 1);
    expect(termCoverage(['deposit', 'month'], 'The deposit is due.', idf)).toBeCloseTo(0.75);
    expect(termCoverage(['deposit', 'month'], 'Nothing relevant.', idf)).toBe(0);
    expect(termCoverage([], 'Anything', idf)).toBe(0);
  });

  it('shouldAbstain compares against the threshold', () => {
    expect(shouldAbstain(0.49, 0.5)).toBe(true);
    expect(shouldAbstain(0.5, 0.5)).toBe(false);
    expect(shouldAbstain(Number.NaN, 0.5)).toBe(true);
  });

  it('scoreSentence prefers coverage, then rank, and penalises fragments', () => {
    expect(scoreSentence(1, 3, 12)).toBeGreaterThan(scoreSentence(0.5, 0, 12));
    expect(scoreSentence(0.5, 0, 12)).toBeGreaterThan(scoreSentence(0.5, 2, 12));
    expect(scoreSentence(0.5, 0, 3)).toBeLessThan(scoreSentence(0.5, 0, 12));
    expect(similarityConfidence(0.2)).toBe(0);
    expect(similarityConfidence(0.9)).toBe(1);
  });
});


describe('live sample suggested-question regression', () => {
  const sample = chunkPages([
    { page: 1, text: 'After the fixed term the tenancy continues on a rolling monthly basis unless either party ends it.\n3. Rent\nThe rent is 1,150 pounds per calendar month. Rent is payable in advance on the 1st day of each month by standing order to the account named in Schedule A. If rent is more than 14 days late, the Landlord may charge interest at 3% above the Bank of England base rate on the late amount.' },
    { page: 2, text: '5. Bills and utilities\nThe Tenant is responsible for electricity, gas, water, broadband and council tax from the start date.' },
    { page: 3, text: '9. Access and inspections\nThe Landlord or their agent may inspect the property up to four times a year.' },
  ]);
  const bm = new BM25(sample.map(c => c.text));
  const answer = (q: string) => selectAnswer(q, bm.search(q).map((h, rank) => ({chunk: sample[h.index], rank})), t => bm.idf(t));
  it.each(['What does the “Rent” section say?', 'What does the ‘Rent’ section say?', 'What does the "Rent" section say?', 'What is said about the rent?', 'How much is the monthly rent?'])('finds rent on page one for %s', q => {
    const a = answer(q);
    expect(a.abstained).toBe(false);
    expect(a.sentences.some(s => s.page === 1 && s.text.includes('1,150 pounds'))).toBe(true);
  });
  it('still abstains for an unsupported heading', () => {
    expect(answer('What does the “Swimming pool” section say?').abstained).toBe(true);
  });
});
