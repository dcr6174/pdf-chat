# PDF Chat

**Ask a PDF a question. Get the answer with the page it came from.**

PDF Chat reads a PDF in your browser, finds the passages that answer your question and quotes them with clickable page citations like **[p. 3]**. Clicking a citation scrolls the page preview to the passage and highlights it. If the document doesn't cover your question, it says *"I couldn't find this in the document."* instead of guessing.

![PDF Chat on desktop: page preview with a highlighted passage, and quoted answers with page citations](docs/screenshot-desktop.png)

<img src="docs/screenshot-mobile.png" alt="PDF Chat on a phone" width="260">

## Use it

Open [PDF Chat](https://dcr6174.github.io/pdf-chat/), choose a text-based or scanned English PDF, or try the fictional sample, and ask a question. Click **Summarize this document** for an extractive overview with page references. Short follow-up questions can reuse the previous successfully answered topic; this is lightweight retrieval context, not a full conversational language model. Use Answer options for optional on-device semantic search and written answers.

## Scanned PDFs and OCR

English OCR is enabled by default and can be turned off before opening a PDF. Pages without sufficient selectable text are rendered and recognized locally with Tesseract.js 6.0.1. The OCR engine, WebAssembly core and English language data are served from this site's own origin and loaded only when needed. Recognized text is indexed with original page numbers and word-position highlights where available. Verify OCR quotations against the original scan.

The development and production build scripts prepare version-pinned OCR assets using npm pack. No document is sent to an OCR API. An initial network connection is needed to install dependencies and prepare assets.

## Privacy

- Your PDF is **never uploaded**. It's read, indexed and searched in the tab and forgotten when you close it.
- No accounts, analytics, cookies or font CDNs. The page makes no network requests while you load a PDF and ask questions.
- OCR assets are fetched from the site itself when needed. External AI model network use is **optional**: if you turn on smarter search or AI-written answers, the model is downloaded **once** from Hugging Face and kept in your browser's cache. The ONNX runtime that runs it is served from this site.

## How it works

1. **Extract**: [pdf.js](https://github.com/mozilla/pdf.js) pulls the text out of each page along with where each piece of text sits on the page (that's what the highlights use). Running headers and footers that repeat on most pages are dropped.
2. **Chunk**: text is split into sentences, then into passages of about 120–200 words with a little overlap. A passage never crosses a page break, so every passage has exactly one page to cite.
3. **Retrieve**:
   - **BM25** keyword search, written in TypeScript. Always on and works offline.
   - **Optional semantic search**: [`Xenova/all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2) (8-bit, ~23 MB) runs in a Web Worker via [transformers.js](https://github.com/huggingface/transformers.js). The BM25 and embedding rankings are combined with **Reciprocal Rank Fusion**. You see real download progress, and if the download or the runtime fails, PDF Chat says so and carries on with BM25.
4. **Answer (extractive)**: every sentence in the top passages gets a score. Most of the score is how much of the question's idf-weighted terms it covers. In semantic mode, how close the embedding model rates it to the question counts too. The best one to three sentences are shown in document order with their pages. If the best evidence covers too little of the question, it abstains.
5. **Optional AI-written answers**: with WebGPU (fp16), [`onnx-community/Qwen2.5-0.5B-Instruct`](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct) (4-bit, ~500 MB, downloaded once) writes a short answer from the top three passages only. It's asked to cite pages, and any sentence it leaves uncited gets the page of the passage that supports it. Sentences with no clear support stay uncited. It only runs when retrieval found real evidence, and the quoted sentences are always shown underneath so you can check.

Everything in step 2–4 is pure TypeScript with no DOM access ([`src/lib`](src/lib)) and is unit tested.

## Develop

```bash
npm install
npm run dev      # local server
npm test         # unit tests: chunking, BM25, RRF, sentence selection, abstention, citations, suggestions
npm run build    # static site in dist/
npm run sample   # regenerate public/sample.pdf (needs Python + reportlab)
```

The sample (`public/sample.pdf`) is a **fictional** tenancy agreement. None of the people, places, numbers or companies in it are real.

Pushing to `main` runs the tests, builds and deploys to GitHub Pages (`.github/workflows/pages.yml`).

## Limitations

- Summaries select representative passages rather than generating new prose. Follow-up context uses simple language heuristics and may not resolve ambiguous references; ask a standalone question when necessary.

- **OCR:** English printed text only. OCR runs on pages with fewer than five detected words; images embedded in otherwise text-rich pages are not recognized. Handwriting, poor scans and complex layouts may produce errors. Cancellation takes effect after the current processing step.
- Extractive answers quote the document rather than reason over it. Questions that need several facts combined, arithmetic or yes/no judgements get the relevant quotes, not a conclusion.
- Keyword search needs some word overlap with the document. Semantic search helps with paraphrases, but abstention is deliberately conservative, so a question in very different words may get "couldn't find".
- Tables and multi-column layouts come out in pdf.js reading order, which can be jumbled.
- Highlights are drawn from pdf.js text positions, and where a passage starts or ends mid-line the box edge is estimated.
- AI-written answers need WebGPU with fp16 support (recent Chrome or Edge on most desktops). A 0.5B model can still get things wrong, which is why the quotes stay visible.
- English-centric tokenisation and stopwords.

## Ideas

- Additional OCR languages and improved mixed text/image layout recognition
- Persist the index for recently opened files in IndexedDB
- Multi-document collections and cross-document citations
- Better table extraction and reading order for multi-column pages
- A larger optional model for machines with plenty of GPU memory

## License

MIT
