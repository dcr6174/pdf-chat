import { describe, expect, it } from 'vitest';
import { buildGroundedPrompt } from '../src/prompt';
import { ABSTAIN_MESSAGE } from '../src/lib/answer';

describe('buildGroundedPrompt', () => {
  it('tags each passage with its page citation and tells the model how to abstain', () => {
    const chunk = (id: number, page: number, text: string) => ({ id, page, text, sentences: [text], words: 3 });
    const [system, user] = buildGroundedPrompt('How much is rent?', [chunk(0, 2, 'Rent is 950.'), chunk(1, 5, 'Paid monthly.')]);
    expect(system.role).toBe('system');
    expect(system.content).toContain(ABSTAIN_MESSAGE);
    expect(user.content).toContain('[p. 2] Rent is 950.');
    expect(user.content).toContain('[p. 5] Paid monthly.');
    expect(user.content.trim().endsWith('Question: How much is rent?')).toBe(true);
  });
});
