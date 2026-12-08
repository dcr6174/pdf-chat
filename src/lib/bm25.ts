import { tokenize, retrievalQuestion } from './text';

export interface Hit {
  index: number;
  score: number;
}

/** Okapi BM25 over a fixed list of documents. */
export class BM25 {
  readonly k1: number;
  readonly b: number;
  private readonly docTf: Map<string, number>[] = [];
  private readonly docLen: number[] = [];
  private readonly df = new Map<string, number>();
  private readonly avgLen: number;

  constructor(docs: string[], opts: { k1?: number; b?: number } = {}) {
    this.k1 = opts.k1 ?? 1.2;
    this.b = opts.b ?? 0.75;
    for (const doc of docs) {
      const tf = new Map<string, number>();
      const tokens = tokenize(doc);
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      this.docTf.push(tf);
      this.docLen.push(tokens.length);
    }
    const total = this.docLen.reduce((a, b) => a + b, 0);
    this.avgLen = docs.length ? total / docs.length || 1 : 1;
  }

  get size(): number {
    return this.docTf.length;
  }

  /** BM25 idf with the usual +1 so it is never negative. */
  idf(term: string): number {
    const n = this.df.get(term) ?? 0;
    return Math.log(1 + (this.size - n + 0.5) / (n + 0.5));
  }

  scoreDoc(queryTerms: string[], index: number): number {
    const tf = this.docTf[index];
    const len = this.docLen[index];
    let score = 0;
    for (const term of queryTerms) {
      const f = tf.get(term);
      if (!f) continue;
      const norm = f + this.k1 * (1 - this.b + (this.b * len) / this.avgLen);
      score += this.idf(term) * ((f * (this.k1 + 1)) / norm);
    }
    return score;
  }

  /** Top `k` documents with a positive score, best first. */
  search(query: string, k = 10): Hit[] {
    const terms = [...new Set(tokenize(retrievalQuestion(query)))];
    if (!terms.length) return [];
    const hits: Hit[] = [];
    for (let i = 0; i < this.size; i++) {
      const score = this.scoreDoc(terms, i);
      if (score > 0) hits.push({ index: i, score });
    }
    hits.sort((a, b) => b.score - a.score || a.index - b.index);
    return hits.slice(0, k);
  }
}
