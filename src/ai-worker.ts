/// <reference lib="webworker" />
/**
 * On-device models, run off the main thread. Models are fetched from Hugging Face the first time and then
 * served from the browser's Cache Storage. The ONNX runtime itself is bundled with this site.
 */
import { env, pipeline, TextStreamer } from '@huggingface/transformers';
import ortMjs from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url';
import type { WorkerRequest, WorkerResponse, ModelKind } from './ai-protocol';
import { EMBED_MODEL, GEN_MODEL } from './ai-protocol';

env.allowLocalModels = false;
env.useBrowserCache = true;
const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown } };
if (onnx.wasm) onnx.wasm.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };

const post = (msg: WorkerResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let embedder: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let generator: any = null;

function progressReporter(which: ModelKind) {
  const files = new Map<string, { loaded: number; total: number }>();
  return (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status === 'progress' && p.file && p.total) {
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
    } else if (p.status === 'done' && p.file && files.has(p.file)) {
      const f = files.get(p.file)!;
      f.loaded = f.total;
    } else return;
    let loaded = 0, total = 0;
    for (const f of files.values()) {
      loaded += f.loaded;
      total += f.total;
    }
    post({ type: 'progress', which, loaded, total, file: p.file! });
  };
}

async function loadEmbedder() {
  if (embedder) return post({ type: 'ready', which: 'embed', device: 'wasm' });
  embedder = await pipeline('feature-extraction', EMBED_MODEL, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: progressReporter('embed'),
  });
  // Warm up once so the first real query is fast and failures surface now.
  await embedder('warm up', { pooling: 'mean', normalize: true });
  post({ type: 'ready', which: 'embed', device: 'wasm' });
}

async function loadGenerator() {
  if (generator) return post({ type: 'ready', which: 'generate', device: 'webgpu' });
  generator = await pipeline('text-generation', GEN_MODEL, {
    device: 'webgpu',
    dtype: 'q4f16',
    progress_callback: progressReporter('generate'),
  });
  post({ type: 'ready', which: 'generate', device: 'webgpu' });
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') {
      if (msg.which === 'embed') await loadEmbedder();
      else await loadGenerator();
    } else if (msg.type === 'embed') {
      await loadEmbedder();
      const vectors: number[][] = [];
      for (let i = 0; i < msg.texts.length; i += 16) {
        const out = await embedder(msg.texts.slice(i, i + 16), { pooling: 'mean', normalize: true });
        vectors.push(...(out.tolist() as number[][]));
      }
      post({ type: 'embedded', id: msg.id, vectors });
    } else if (msg.type === 'generate') {
      if (!generator) throw new Error('Writing model is not loaded');
      let text = '';
      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (t: string) => {
          text += t;
          post({ type: 'token', id: msg.id, text });
        },
      });
      const out = await generator(msg.messages, { max_new_tokens: 160, do_sample: false, repetition_penalty: 1.1, streamer });
      const last = out?.[0]?.generated_text;
      const final = Array.isArray(last) ? String(last.at(-1)?.content ?? text) : text;
      post({ type: 'generated', id: msg.id, text: final.trim() });
    }
  } catch (err) {
    const which: ModelKind = msg.type === 'load' ? msg.which : msg.type === 'embed' ? 'embed' : 'generate';
    post({ type: 'error', which, id: 'id' in msg ? msg.id : undefined, message: err instanceof Error ? err.message : String(err) });
  }
};
