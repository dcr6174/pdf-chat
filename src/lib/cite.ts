/** Format a citation for one or more pages: [p. 3], [pp. 3–4], [pp. 2, 5]. */
export function formatCitation(pages: number[]): string {
  const unique = [...new Set(pages.filter((p) => Number.isInteger(p) && p > 0))].sort((a, b) => a - b);
  if (!unique.length) return '';
  if (unique.length === 1) return `[p. ${unique[0]}]`;
  const ranges: string[] = [];
  let start = unique[0];
  let prev = start;
  for (const p of [...unique.slice(1), Infinity]) {
    if (p === prev + 1) {
      prev = p;
      continue;
    }
    ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = prev = p;
  }
  return `[pp. ${ranges.join(', ')}]`;
}

/** Find inline citations like [p. 3] or [pp. 3–4] in generated text. */
export function parseCitations(text: string): { start: number; end: number; pages: number[] }[] {
  const out: { start: number; end: number; pages: number[] }[] = [];
  for (const m of text.matchAll(/\[(?:pp?\.|pages?)\s*([\d\s,–-]+)\]/gi)) {
    const pages: number[] = [];
    for (const part of m[1].split(',')) {
      const [a, b] = part.split(/[–-]/).map((x) => parseInt(x, 10));
      if (Number.isNaN(a)) continue;
      if (!Number.isNaN(b) && b >= a && b - a < 50) for (let p = a; p <= b; p++) pages.push(p);
      else pages.push(a);
    }
    if (pages.length) out.push({ start: m.index!, end: m.index! + m[0].length, pages });
  }
  return out;
}
