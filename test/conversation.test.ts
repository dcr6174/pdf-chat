import { describe, expect, it } from 'vitest';
import { contextualQuestion, isSummaryRequest, summarizeChunks } from '../src/lib/conversation';
import { chunkPages } from '../src/lib/chunk';

describe('conversation', () => {
  it('recognizes overview requests but not targeted questions', () => {
    expect(isSummaryRequest('Summarize this document')).toBe(true);
    expect(isSummaryRequest('What is this PDF about?')).toBe(true);
    expect(isSummaryRequest('Summarize the rent clause')).toBe(false);
  });
  it('uses the last topic for follow-ups only', () => {
    expect(contextualQuestion('When is it due?', 'What is the rent?')).toContain('What is the rent?');
    expect(contextualQuestion('Who is the landlord?', 'What is the rent?')).toBe('Who is the landlord?');
    expect(contextualQuestion('Summarize this document', 'What is the rent?')).toBe('Summarize this document');
  });
  it('returns distinct original passages with their real pages', () => {
    const chunks = chunkPages([
      { page: 1, text: 'The tenant must pay monthly rent before the fifth day. The landlord maintains the building.' },
      { page: 2, text: 'The deposit is returned after the tenancy ends. The tenant must provide thirty days notice.' },
    ]);
    const out = summarizeChunks(chunks, 2);
    expect(out.map(s => s.page)).toEqual([1, 2]);
    expect(out.every(s => chunks.some(c => c.page === s.page && c.sentences.includes(s.text)))).toBe(true);
  });
  it('handles empty documents', () => expect(summarizeChunks([])).toEqual([]));
});
