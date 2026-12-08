import { describe, it, expect } from 'vitest';
import { needsOcr, pageText } from '../src/ocr';

describe('local OCR', () => {
  it('recognizes image-only and sparse text pages', () => {
    expect(needsOcr({page: 1, text: '', spans: [], aspect: 1})).toBe(true);
    expect(needsOcr({page: 2, text: 'Page 2', spans: [], aspect: 1})).toBe(true);
    expect(needsOcr({page: 3, text: 'This page has enough searchable words.', spans: [], aspect: 1})).toBe(false);
  });
  it('keeps original word offsets and normalized boxes', () => {
    const output = pageText({text: 'Hello world', blocks: [{paragraphs: [{lines: [{words: [
      {text: 'Hello', bbox: {x0: 10, y0: 20, x1: 30, y1: 40}},
      {text: 'world', bbox: {x0: 40, y0: 20, x1: 70, y1: 40}}
    ]}]}]}]}, 100, 200);
    expect(output.text).toBe('Hello world');
    expect(output.spans[1]).toEqual({start: 6, end: 11, left: .4, top: .1, width: .3, height: .1});
  });
  it('retains recognized text even without word geometry', () => {
    expect(pageText({text: 'Recognized text', blocks: null}, 100, 200)).toEqual({text: 'Recognized text', spans: []});
  });
});
