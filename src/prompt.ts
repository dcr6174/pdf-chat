import type { ChatMessage } from './ai-protocol';
import type { Chunk } from './lib/chunk';
import { formatCitation } from './lib/cite';
import { ABSTAIN_MESSAGE } from './lib/answer';

/** Grounded prompt: the model sees only retrieved passages, each tagged with its page citation. */
export function buildGroundedPrompt(question: string, chunks: Chunk[]): ChatMessage[] {
  const passages = chunks.map((c) => `${formatCitation([c.page])} ${c.text}`).join('\n\n');
  return [
    {
      role: 'system',
      content:
        'You are a careful assistant. Answer the question using only the document excerpts. ' +
        'Each excerpt starts with its page, like [p. 2]. Answer in one to three short sentences and put the page citation ' +
        `after each fact, for example: "... [p. 2]." If the excerpts say nothing about the question, say: ${ABSTAIN_MESSAGE}`,
    },
    { role: 'user', content: `Document excerpts:\n${passages}\n\nQuestion: ${question}` },
  ];
}
