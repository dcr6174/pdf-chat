/**
 * Find `needle` inside `haystack` ignoring whitespace and case. Returns [start, end) offsets in the
 * original haystack, or null. Used to map an answer sentence back to text items on the page.
 */
export function locate(haystack: string, needle: string): [number, number] | null {
  const map: number[] = [];
  let squashed = '';
  for (let i = 0; i < haystack.length; i++) {
    if (/\s/.test(haystack[i])) continue;
    squashed += haystack[i].toLowerCase();
    map.push(i);
  }
  const target = needle.replace(/\s+/g, '').toLowerCase();
  if (!target) return null;
  const at = squashed.indexOf(target);
  if (at < 0) return null;
  return [map[at], map[at + target.length - 1] + 1];
}

/** Indices of spans (given as [start, end) offsets) that overlap a range. */
export function overlapping(spans: [number, number][], range: [number, number]): number[] {
  const out: number[] = [];
  spans.forEach(([s, e], i) => {
    if (s < range[1] && e > range[0]) out.push(i);
  });
  return out;
}
