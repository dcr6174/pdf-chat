/** Text utilities shared by chunking, retrieval and answer selection. Pure, no DOM. */

const STOPWORDS = new Set(
  (
    'a about above after again against all am an and any are as at be because been before being below between both but by ' +
    'can could did do does doing down during each few for from further had has have having he her here hers herself him ' +
    'himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other ' +
    'our ours ourselves out over own same she should so some such than that the their theirs them themselves then there ' +
    'these they this those through to too under until up very was we were what when where which while who whom why will ' +
    'with would you your yours yourself yourselves also may must shall within upon per via let tell please much many need get know want say happen mean anything something'
  ).split(' '),
);

export function isStopword(word: string): boolean {
  return STOPWORDS.has(word);
}

/** Very light suffix stripping so "payments" matches "payment" and "renting" matches "rent". */
export function stem(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('es') && /(ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) return word.slice(0, -1);
  return word;
}

/** Lowercase word tokens (letters and digits), stopwords removed, lightly stemmed. */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const m of text.toLowerCase().normalize('NFKD').matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu)) {
    const w = m[0].replace(/['’].*$/, '');
    if (w.length < 2 && !/\d/.test(w)) continue;
    if (STOPWORDS.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

export function wordCount(text: string): number {
  const m = text.match(/\S+/g);
  return m ? m.length : 0;
}

const ABBREVIATIONS = /(?:\b(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|no|fig|approx|incl|st|p|pp|cl|sec)\.)$/i;

/**
 * Split text into sentences. Newlines are treated as soft wraps, except that a short line
 * without closing punctuation (a heading or list label) becomes its own sentence.
 */
export function splitSentences(text: string): string[] {
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const blocks: string[] = [];
  let buf = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = lines[i + 1];
    const lastWord = line.split(' ').at(-1)!.toLowerCase();
    const isHeading =
      wordCount(line) <= 8 &&
      !/[.!?:;,\-–]$/.test(line) &&
      !/^\p{Ll}/u.test(line) &&
      !STOPWORDS.has(lastWord) &&
      (next === undefined || /^[\p{Lu}\d]/u.test(next));
    if (isHeading) {
      if (buf) blocks.push(buf);
      blocks.push(line);
      buf = '';
    } else {
      buf = buf ? `${buf} ${line}` : line;
    }
  }
  if (buf) blocks.push(buf);

  const sentences: string[] = [];
  for (const block of blocks) {
    let start = 0;
    const re = /[.!?]["')\]]*\s+(?=["'(\[]?[A-Z0-9])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(block))) {
      const candidate = block.slice(start, m.index + 1);
      if (ABBREVIATIONS.test(candidate) || /\b[A-Z]\.$/.test(candidate)) continue;
      // "4. Deposit" or "2.1. Scope": numbering, not a sentence end.
      if (/^[\dIVX]+(?:\.\d+)*\.$/.test(candidate.trim())) continue;
      const end = m.index + m[0].length;
      sentences.push(block.slice(start, end).trim());
      start = end;
    }
    const rest = block.slice(start).trim();
    if (rest) sentences.push(rest);
  }
  return sentences;
}


/** Remove only the known UI question templates, not substantive terms in free-form questions. */
export function retrievalQuestion(question: string): string {
  const q = question.trim();
  const section = q.match(/^what does the\s+[“"‘'](.+?)[”"’']\s+section say[?.!]*$/i);
  if (section) return section[1].trim();
  const topic = q.match(/^what is said about the\s+(.+?)[?.!]*$/i);
  return topic ? topic[1].trim() : q;
}
