import type { LoadedDoc, LoadedPage, TextSpan } from './pdf';

interface Box { x0: number; y0: number; x1: number; y1: number }
interface Word { text: string; bbox: Box }
interface Line { words?: Word[] }
interface Block { paragraphs?: { lines?: Line[] }[] }
interface OcrWorker {
  recognize(image: HTMLCanvasElement, options: Record<string, never>, output: { blocks: boolean; text: boolean }): Promise<{ data: { text: string; blocks?: Block[] | null } }>;
  terminate(): Promise<unknown>;
}
interface TesseractApi {
  createWorker(lang: string, oem: number, options: { workerPath: string; corePath: string; langPath: string; workerBlobURL: boolean; logger: (m: { status: string; progress: number }) => void }): Promise<OcrWorker>;
}

const assetRoot = () => new URL('ocr/', document.baseURI);
const getApi = () => (window as Window & { Tesseract?: TesseractApi }).Tesseract;
let script: Promise<TesseractApi> | undefined;
function loadApi(): Promise<TesseractApi> {
  if (getApi()) return Promise.resolve(getApi()!);
  if (!script) script = new Promise<TesseractApi>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = new URL('tesseract.min.js', assetRoot()).href;
    tag.onload = () => getApi() ? resolve(getApi()!) : reject(new Error('OCR runtime unavailable'));
    tag.onerror = () => reject(new Error('OCR runtime could not be downloaded'));
    document.head.append(tag);
  }).catch(err => { script = undefined; throw err; });
  return script;
}

export function needsOcr(page: LoadedPage): boolean {
  return (page.text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) < 5;
}

export function pageText(data: {text: string; blocks?: Block[] | null}, width: number, height: number): {text: string; spans: TextSpan[]} {
  let text = '';
  const spans: TextSpan[] = [];
  for (const block of data.blocks ?? []) for (const para of block.paragraphs ?? []) for (const line of para.lines ?? []) {
    for (const word of line.words ?? []) {
      const value = word.text.trim();
      if (!value) continue;
      if (text && !text.endsWith('\n')) text += ' ';
      const start = text.length;
      text += value;
      const b = word.bbox;
      if (b && width && height) spans.push({start, end: text.length, left: b.x0/width, top: b.y0/height, width: (b.x1-b.x0)/width, height: (b.y1-b.y0)/height});
    }
    if (text && !text.endsWith('\n')) text += '\n';
  }
  return text.trim() ? {text: text.trimEnd(), spans} : {text: data.text.trim(), spans: []};
}

/** OCR only pages with little or no selectable text. Keep original page numbers and pixel-based highlights. */
export async function recognizeScans(doc: LoadedDoc, signal: AbortSignal, status: (message: string) => void): Promise<number> {
  const targets = doc.pages.filter(needsOcr);
  if (!targets.length) return 0;
  signal.throwIfAborted();
  status('Preparing English OCR on your device…');
  const api = await loadApi();
  const assets = assetRoot();
  signal.throwIfAborted();
  let current = 0;
  let worker: OcrWorker | undefined;
  let recognized = 0;
  try {
    worker = await api.createWorker('eng', 1, {
      workerPath: new URL('worker.min.js', assets).href,
      corePath: assets.href,
      langPath: assets.href,
      workerBlobURL: false,
      logger: m => { if (!signal.aborted) status(current ? 'OCR page ' + current + ' of ' + targets.length + ': ' + Math.round(m.progress * 100) + '%' : 'Preparing OCR: ' + m.status); }
    });
    for (const target of targets) {
      signal.throwIfAborted();
      current++;
      status('Reading scanned page ' + current + ' of ' + targets.length + '…');
      const page = await doc.pdf.getPage(target.page);
      const base = page.getViewport({scale: 1});
      const scale = Math.min(3, 2600 / Math.max(base.width, base.height));
      const viewport = page.getViewport({scale});
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({canvas, viewport}).promise;
        signal.throwIfAborted();
        const {data} = await worker.recognize(canvas, {}, {blocks: true, text: true});
        signal.throwIfAborted();
        const result = pageText(data, canvas.width, canvas.height);
        if (result.text) {
          target.text = result.text;
          target.spans = result.spans;
          recognized++;
        }
      } finally { canvas.width = canvas.height = 0; page.cleanup(); }
    }
    return recognized;
  } finally { if (worker) await worker.terminate().catch(() => undefined); }
}
