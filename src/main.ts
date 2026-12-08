import { loadPdf, renderPage, type LoadedDoc, type LoadedPage } from './pdf';
import { chunkPages, removeRepeatedLines, type Chunk } from './lib/chunk';
import { BM25 } from './lib/bm25';
import { reciprocalRankFusion, rankByVector, cosine } from './lib/rrf';
import { selectAnswer, ABSTAIN_MESSAGE, type Answer, type RankedChunk } from './lib/answer';
import { formatCitation, parseCitations } from './lib/cite';
import { locate, overlapping } from './lib/locate';
import { suggestQuestions } from './lib/suggest';
import { AI, webgpuSupport } from './ai';
import { attachCitations } from './lib/ground';
import { buildGroundedPrompt } from './prompt';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

interface State {
  doc: LoadedDoc | null;
  chunks: Chunk[];
  bm25: BM25 | null;
  vectors: number[][] | null;
  semantic: 'off' | 'loading' | 'on' | 'failed';
  generate: 'off' | 'loading' | 'on' | 'unsupported' | 'failed';
  busy: boolean;
}
const state: State = { doc: null, chunks: [], bm25: null, vectors: null, semantic: 'off', generate: 'off', busy: false };
const ai = new AI();
const pageEls = new Map<number, HTMLElement>();
let observer: IntersectionObserver | null = null;

// ---------- Loading ----------

async function openFile(file: File) {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    setLoadStatus('That file is not a PDF.', true);
    return;
  }
  await openData(await file.arrayBuffer(), file.name);
}

async function openData(data: ArrayBuffer, name: string) {
  setLoadStatus('Reading the PDF...');
  try {
    const doc = await loadPdf(data, (done, total) => setLoadStatus(`Reading page ${done} of ${total}...`));
    const words = doc.pages.reduce((n, p) => n + (p.text.match(/\S+/g)?.length ?? 0), 0);
    if (words < 5) {
      setLoadStatus('No selectable text found. This looks like a scanned PDF; run OCR on it first (for example with PDF Studio) and try again.', true);
      await doc.destroy();
      return;
    }
    if (state.doc) await state.doc.destroy();
    state.doc = doc;
    state.chunks = chunkPages(removeRepeatedLines(doc.pages));
    state.bm25 = new BM25(state.chunks.map((c) => c.text));
    state.vectors = null;
    setLoadStatus('');
    showWorkspace(name, words);
    if (state.semantic === 'on') void indexVectors();
  } catch (err) {
    console.warn(err);
    const msg = err instanceof Error && err.name === 'PasswordException' ? 'This PDF is password protected. Remove the password (for example with your PDF viewer) and try again.' : 'Could not read this PDF. It may be damaged or not a real PDF. Try another file.';
    setLoadStatus(msg, true);
  }
}

function setLoadStatus(text: string, error = false) {
  const s = $('loadStatus');
  s.textContent = text;
  s.classList.toggle('error', error);
}

function showWorkspace(name: string, words: number) {
  $('landing').hidden = true;
  $('workspace').hidden = false;
  (document.querySelector('.doc-actions') as HTMLElement).hidden = false;
  $('docName').textContent = name;
  $('docName').title = name;
  const n = state.doc!.pages.length;
  $('introTitle').textContent = 'Ready.';
  $('introMeta').textContent = `${name}: ${n} page${n === 1 ? '' : 's'}, ${words.toLocaleString()} words, ${state.chunks.length} passages indexed.`;
  for (const m of [...$('messages').querySelectorAll('.msg')]) m.remove();
  renderSuggestions(suggestQuestions(removeRepeatedLines(state.doc!.pages), 4));
  buildPreview();
  $<HTMLInputElement>('question').focus({ preventScroll: true });
}

function resetToLanding() {
  $('workspace').hidden = true;
  $('landing').hidden = false;
  (document.querySelector('.doc-actions') as HTMLElement).hidden = true;
  $<HTMLInputElement>('file').value = '';
}

// ---------- Preview ----------

function buildPreview() {
  const container = $('pages');
  container.replaceChildren();
  pageEls.clear();
  observer?.disconnect();
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const pageEl = e.target as HTMLElement;
        observer!.unobserve(pageEl);
        const n = Number(pageEl.dataset.page);
        const canvas = pageEl.querySelector('canvas')!;
        renderPage(state.doc!.pdf, n, canvas, pageEl.clientWidth)
          .then(() => pageEl.classList.add('rendered'))
          .catch((err) => console.warn('render failed', err));
      }
    },
    { root: null, rootMargin: '600px 0px' },
  );
  for (const p of state.doc!.pages) {
    const pageEl = el('div', 'page');
    pageEl.dataset.page = String(p.page);
    pageEl.style.aspectRatio = String(p.aspect);
    pageEl.append(el('canvas'), el('div', 'hl-layer'), el('span', 'page-no', `Page ${p.page}`));
    pageEl.querySelector('canvas')!.setAttribute('aria-label', `Page ${p.page}`);
    container.append(pageEl);
    pageEls.set(p.page, pageEl);
    observer.observe(pageEl);
  }
}

/** Scroll the preview to a page and highlight the cited sentences on it. */
function showPassage(pageNo: number, sentences: string[]) {
  const pageEl = pageEls.get(pageNo);
  const page = state.doc?.pages[pageNo - 1];
  if (!pageEl || !page) return;
  for (const layer of document.querySelectorAll('.hl-layer')) layer.replaceChildren();
  const layer = pageEl.querySelector('.hl-layer')!;
  let found = 0;
  for (const s of sentences) found += highlight(layer as HTMLElement, page, s);
  pageEl.classList.remove('flash');
  void pageEl.offsetWidth;
  pageEl.classList.add('flash');
  const first = layer.firstElementChild as HTMLElement | null;
  const preview = document.querySelector('.preview') as HTMLElement;
  if (window.matchMedia('(max-width: 860px)').matches) preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
  // Scroll inside the preview pane only, so the chat does not jump.
  const target = first && found ? first.getBoundingClientRect().top - pageEl.getBoundingClientRect().top - 110 : 0;
  const top = pageEl.offsetTop + Math.max(0, target);
  preview.scrollTo({ top, behavior: 'smooth' });
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Width of the first `chars` characters as a fraction of the whole string, measured in a generic sans font. */
function textFraction(str: string, chars: number): number {
  if (chars <= 0) return 0;
  if (chars >= str.length) return 1;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return chars / str.length;
  measureCtx.font = '20px Helvetica, Arial, sans-serif';
  const total = measureCtx.measureText(str).width;
  return total ? measureCtx.measureText(str.slice(0, chars)).width / total : chars / str.length;
}

function highlight(layer: HTMLElement, page: LoadedPage, sentence: string): number {
  const range = locate(page.text, sentence);
  if (!range) return 0;
  const idx = overlapping(page.spans.map((s) => [s.start, s.end]), range);
  for (const i of idx) {
    const s = page.spans[i];
    const str = page.text.slice(s.start, s.end);
    const from = textFraction(str, Math.max(0, range[0] - s.start));
    const to = textFraction(str, Math.min(str.length, range[1] - s.start));
    const box = el('div', 'hl');
    box.style.left = `${(s.left + s.width * from) * 100}%`;
    box.style.width = `${s.width * (to - from) * 100}%`;
    box.style.top = `${s.top * 100}%`;
    box.style.height = `${s.height * 100}%`;
    layer.append(box);
  }
  return idx.length;
}

// ---------- Retrieval ----------

async function retrieve(question: string): Promise<{ ranked: RankedChunk[]; method: string; note?: string }> {
  const bm25 = state.bm25!;
  const lexical = bm25.search(question, 20);
  if (state.semantic === 'on' && state.vectors) {
    try {
      const [qv] = await ai.embed([question]);
      const semantic = rankByVector(qv, state.vectors, 20);
      const fused = reciprocalRankFusion([lexical.map((h) => h.index), semantic.map((h) => h.index)]).slice(0, 8);
      const ranked: RankedChunk[] = fused.map((f, rank) => ({ chunk: state.chunks[f.index], rank, similarity: cosine(qv, state.vectors![f.index]) }));
      // Sentence-level similarity for the passages we will quote from (a few dozen short texts).
      const top = ranked.slice(0, 4);
      const sentVecs = await ai.embed(top.flatMap((r) => r.chunk.sentences));
      let i = 0;
      for (const r of top) r.sentenceSimilarity = r.chunk.sentences.map(() => cosine(qv, sentVecs[i++]));
      return {
        ranked,
        method: 'Hybrid search: keywords + on-device embeddings',
      };
    } catch (err) {
      console.warn(err);
      return { ranked: toRanked(lexical), method: 'Keyword search (BM25)', note: 'Embedding search failed, so this used keyword search.' };
    }
  }
  return { ranked: toRanked(lexical), method: 'Keyword search (BM25)' };
}

const toRanked = (hits: { index: number }[]): RankedChunk[] => hits.slice(0, 8).map((h, rank) => ({ chunk: state.chunks[h.index], rank }));

// ---------- Chat ----------

async function ask(question: string) {
  question = question.trim();
  if (!question || !state.bm25 || state.busy) return;
  state.busy = true;
  $<HTMLButtonElement>('askBtn').disabled = true;
  $('intro').hidden = true;
  const user = el('div', 'msg user');
  user.append(el('p', '', question));
  $('messages').append(user);
  const bot = el('div', 'msg bot');
  bot.append(el('p', 'thinking', 'Searching the document...'));
  $('messages').append(bot);
  scrollChat();
  try {
    const { ranked, method, note } = await retrieve(question);
    const answer = selectAnswer(question, ranked, (t) => state.bm25!.idf(t));
    bot.replaceChildren();
    renderAnswer(bot, answer, ranked, method, note);
    if (!answer.abstained && state.generate === 'on') await writeAnswer(bot, question, ranked);
  } catch (err) {
    console.warn(err);
    bot.replaceChildren(el('p', 'error', 'Something went wrong while answering. Please try again.'));
  } finally {
    state.busy = false;
    $<HTMLButtonElement>('askBtn').disabled = false;
    scrollChat();
  }
}

function citeButton(pages: number[], sentences: string[]) {
  const b = el('button', 'cite', formatCitation(pages));
  b.type = 'button';
  b.title = `Show on page ${pages[0]}`;
  b.addEventListener('click', () => showPassage(pages[0], sentences));
  return b;
}

function renderAnswer(bot: HTMLElement, answer: Answer, ranked: RankedChunk[], method: string, note?: string) {
  if (answer.abstained) {
    const p = el('p', 'abstain', ABSTAIN_MESSAGE);
    bot.append(p);
    if (ranked.length) {
      const hint = el('p', 'muted small', 'The closest passage I found is on ');
      hint.append(citeButton([ranked[0].chunk.page], [ranked[0].chunk.sentences[0]]), document.createTextNode(', but it does not seem to answer this. Try rephrasing with words the document might use.'));
      bot.append(hint);
    }
  } else {
    const quote = el('blockquote', 'answer');
    // Group consecutive sentences from the same page under one citation.
    const groups: { page: number; texts: string[] }[] = [];
    for (const s of answer.sentences) {
      const last = groups.at(-1);
      if (last && last.page === s.page) last.texts.push(s.text);
      else groups.push({ page: s.page, texts: [s.text] });
    }
    for (const g of groups) {
      const p = el('p');
      p.append(document.createTextNode(g.texts.join(' ') + ' '), citeButton([g.page], g.texts));
      quote.append(p);
    }
    bot.append(quote);
  }
  const meta = el('div', 'meta');
  meta.append(el('span', '', `${method}${answer.abstained ? '' : ` · match ${Math.round(answer.confidence * 100)}%`}`));
  if (ranked.length) {
    const details = el('details');
    details.append(el('summary', '', 'Passages searched'));
    for (const r of ranked.slice(0, 3)) {
      const item = el('div', 'passage');
      item.append(citeButton([r.chunk.page], [r.chunk.sentences[0]]), el('span', '', ' ' + truncate(r.chunk.text, 220)));
      details.append(item);
    }
    meta.append(details);
  }
  if (note) meta.append(el('p', 'warn small', note));
  bot.append(meta);
}

async function writeAnswer(bot: HTMLElement, question: string, ranked: RankedChunk[]) {
  const box = el('div', 'written');
  box.append(el('p', 'label', 'Written by on-device AI from the passages. Check the citations.'));
  const body = el('p', 'thinking', 'Writing...');
  box.append(body);
  bot.prepend(box);
  scrollChat();
  try {
    const used = ranked.slice(0, 3).map((r) => r.chunk);
    const raw = await ai.generate(buildGroundedPrompt(question, used), (partial) => {
      body.className = '';
      body.textContent = partial;
      scrollChat();
    });
    body.className = '';
    body.replaceChildren(...linkCitations(attachCitations(raw, used), ranked));
  } catch (err) {
    console.warn(err);
    body.className = 'warn small';
    body.textContent = 'The on-device model could not write an answer, so only the quotes are shown.';
  }
}

/** Turn [p. N] markers written by the model into clickable citations (only for pages that exist). */
function linkCitations(text: string, ranked: RankedChunk[]): Node[] {
  const nodes: Node[] = [];
  let pos = 0;
  const total = state.doc?.pages.length ?? 0;
  for (const c of parseCitations(text)) {
    nodes.push(document.createTextNode(text.slice(pos, c.start)));
    const pages = c.pages.filter((p) => p <= total);
    if (pages.length) {
      const sentences = ranked.filter((r) => r.chunk.page === pages[0]).flatMap((r) => r.chunk.sentences.slice(0, 1));
      nodes.push(citeButton(pages, sentences));
    }
    pos = c.end;
  }
  nodes.push(document.createTextNode(text.slice(pos)));
  return nodes;
}

const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '...' : s);

function scrollChat() {
  const m = $('messages');
  m.scrollTop = m.scrollHeight;
}

function renderSuggestions(questions: string[]) {
  const box = $('suggestions');
  box.replaceChildren();
  for (const q of questions) {
    const b = el('button', 'chip', q);
    b.type = 'button';
    b.addEventListener('click', () => void ask(q));
    box.append(b);
  }
}

// ---------- Optional models ----------

function showModelStatus(text: string, progress?: number, kind: 'info' | 'warn' = 'info') {
  const box = $('modelStatus');
  box.hidden = !text;
  box.classList.toggle('warn', kind === 'warn');
  $('modelText').textContent = text;
  const bar = $<HTMLProgressElement>('modelProgress');
  bar.hidden = progress === undefined;
  if (progress !== undefined) bar.value = progress;
}

const mb = (n: number) => `${(n / 1e6).toFixed(n > 1e8 ? 0 : 1)} MB`;

ai.onProgress = (which, loaded, total) => {
  const label = which === 'embed' ? 'Downloading the embedding model' : 'Downloading the writing model';
  showModelStatus(`${label}: ${mb(loaded)} of ${mb(total)}`, total ? loaded / total : 0);
};

async function enableSemantic() {
  const box = $<HTMLInputElement>('semantic');
  state.semantic = 'loading';
  showModelStatus('Preparing the embedding model...', 0);
  try {
    await ai.load('embed');
    state.semantic = 'on';
    localStorage.setItem('pdfchat.semantic', '1');
    if (state.doc) await indexVectors();
    else showModelStatus('');
  } catch (err) {
    console.warn(err);
    state.semantic = 'failed';
    box.checked = false;
    showModelStatus('The embedding model could not be loaded (offline, blocked, or unsupported browser). Using keyword search (BM25), which works fully offline.', undefined, 'warn');
  }
}

async function indexVectors() {
  if (!state.chunks.length) return;
  const chunks = state.chunks;
  showModelStatus(`Embedding ${chunks.length} passages on your device...`);
  try {
    const vectors = await ai.embed(chunks.map((c) => c.text));
    if (chunks === state.chunks) state.vectors = vectors;
    showModelStatus('');
  } catch (err) {
    console.warn(err);
    state.vectors = null;
    showModelStatus('Embedding failed, so answers use keyword search (BM25).', undefined, 'warn');
  }
}

async function enableGenerate() {
  const box = $<HTMLInputElement>('generate');
  const support = await webgpuSupport();
  if (support !== 'ok') {
    state.generate = 'unsupported';
    box.checked = false;
    box.disabled = true;
    const why = support === 'no-webgpu' ? 'this browser has no WebGPU' : "this GPU lacks WebGPU's fp16 support";
    $('genNote').textContent = `(not available: ${why})`;
    showModelStatus(`On-device writing is not available because ${why}. Answers stay extractive quotes, which work everywhere.`, undefined, 'warn');
    return;
  }
  state.generate = 'loading';
  showModelStatus('Preparing the writing model...', 0);
  try {
    await ai.load('generate');
    state.generate = 'on';
    showModelStatus('');
  } catch (err) {
    console.warn(err);
    state.generate = 'failed';
    box.checked = false;
    showModelStatus('The writing model could not be loaded. Answers stay extractive quotes from the document.', undefined, 'warn');
  }
}

// ---------- Wiring ----------

$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) void openFile(f);
});
$('drop').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    $('file').click();
  }
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const f = e.dataTransfer?.files?.[0];
  if (f) void openFile(f);
});
$('sample').addEventListener('click', async () => {
  setLoadStatus('Loading the sample...');
  try {
    const res = await fetch(new URL('sample.pdf', document.baseURI));
    if (!res.ok) throw new Error(String(res.status));
    await openData(await res.arrayBuffer(), 'Sample tenancy agreement (fictional).pdf');
  } catch {
    setLoadStatus('Could not load the sample. Check your connection and try again.', true);
  }
});
$('newDoc').addEventListener('click', resetToLanding);
$('askForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('question');
  const q = input.value;
  input.value = '';
  void ask(q);
});
$<HTMLInputElement>('semantic').addEventListener('change', (e) => {
  if ((e.target as HTMLInputElement).checked) void enableSemantic();
  else {
    state.semantic = 'off';
    localStorage.removeItem('pdfchat.semantic');
    showModelStatus('');
  }
});
$<HTMLInputElement>('generate').addEventListener('change', (e) => {
  if ((e.target as HTMLInputElement).checked) void enableGenerate();
  else {
    if (state.generate === 'on' || state.generate === 'loading') state.generate = 'off';
    showModelStatus('');
  }
});
if (localStorage.getItem('pdfchat.semantic') === '1') {
  $<HTMLInputElement>('semantic').checked = true;
  void enableSemantic();
}
