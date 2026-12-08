import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PageText } from './lib/chunk';

export interface TextSpan {
  start: number;
  end: number;
  /** Box as fractions of the page (0..1), so highlights scale with the rendered preview. */
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface LoadedPage extends PageText {
  spans: TextSpan[];
  /** width / height at scale 1 */
  aspect: number;
}

export interface LoadedDoc {
  pdf: PDFDocumentProxy;
  /** Releases the pdf.js document and its worker resources. */
  destroy: () => Promise<void>;
  pages: LoadedPage[];
}

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

/** pdf.js is loaded on demand so the first paint stays small. Its worker is bundled by Vite. */
function pdfjs() {
  pdfjsPromise ??= Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return pdfjsPromise;
}

interface RawItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

export async function loadPdf(data: ArrayBuffer, onPage?: (done: number, total: number) => void): Promise<LoadedDoc> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(data) });
  const pdf = await task.promise;
  const pages: LoadedPage[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    let text = '';
    const spans: TextSpan[] = [];
    let prev: RawItem | null = null;
    for (const raw of content.items) {
      if (!('str' in raw)) continue;
      const item = raw as RawItem;
      const fontSize = Math.hypot(item.transform[2], item.transform[3]) || item.height || 10;
      if (item.str) {
        if (prev && text && !text.endsWith('\n')) {
          const sameLine = Math.abs(item.transform[5] - prev.transform[5]) < fontSize * 0.5;
          if (!sameLine) text += '\n';
          else if (!/\s$/.test(text) && !/^\s/.test(item.str) && item.transform[4] - (prev.transform[4] + prev.width) > fontSize * 0.15)
            text += ' ';
        }
        const start = text.length;
        text += item.str;
        const tx = lib.Util.transform(viewport.transform, item.transform);
        const h = Math.hypot(tx[2], tx[3]);
        spans.push({
          start,
          end: text.length,
          left: tx[4] / viewport.width,
          top: (tx[5] - h) / viewport.height,
          width: (item.width * viewport.scale) / viewport.width,
          height: (h * 1.2) / viewport.height,
        });
        prev = item;
      }
      if (item.hasEOL && text && !text.endsWith('\n')) text += '\n';
    }
    pages.push({ page: n, text: text.trim() ? text : '', spans, aspect: viewport.width / viewport.height });
    page.cleanup();
    onPage?.(n, pdf.numPages);
  }
  return { pdf, pages, destroy: () => task.destroy() };
}

/** Render one page into a canvas sized for `cssWidth`, sharp on high-DPI screens. */
export async function renderPage(pdf: PDFDocumentProxy, n: number, canvas: HTMLCanvasElement, cssWidth: number) {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * dpr });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
}
