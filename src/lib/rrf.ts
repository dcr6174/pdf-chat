export interface Fused {
  index: number;
  score: number;
}

/**
 * Reciprocal Rank Fusion: score(d) = sum over lists of 1 / (k + rank), rank starting at 1.
 * Each list holds document indices, best first. Ties keep the order of first appearance.
 */
export function reciprocalRankFusion(lists: number[][], k = 60): Fused[] {
  const scores = new Map<number, number>();
  const firstSeen = new Map<number, number>();
  let seen = 0;
  for (const list of lists) {
    const unique = [...new Set(list)];
    unique.forEach((index, i) => {
      scores.set(index, (scores.get(index) ?? 0) + 1 / (k + i + 1));
      if (!firstSeen.has(index)) firstSeen.set(index, seen++);
    });
  }
  return [...scores.entries()]
    .map(([index, score]) => ({ index, score }))
    .sort((a, b) => b.score - a.score || firstSeen.get(a.index)! - firstSeen.get(b.index)!);
}

/** Cosine similarity for embedding vectors (works for normalised and raw vectors). */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Rank documents by cosine similarity to a query vector, best first. */
export function rankByVector(query: ArrayLike<number>, docs: ArrayLike<number>[], k = 10): Fused[] {
  return docs
    .map((v, index) => ({ index, score: cosine(query, v) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, k);
}
