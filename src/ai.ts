import type { ChatMessage, ModelKind, WorkerRequest, WorkerResponse } from './ai-protocol';

type Pending = { resolve: (v: never) => void; reject: (e: Error) => void; onToken?: (t: string) => void };

/** Thin promise wrapper around the model worker. */
export class AI {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private loading = new Map<ModelKind, { resolve: () => void; reject: (e: Error) => void }>();
  onProgress: (which: ModelKind, loaded: number, total: number) => void = () => {};

  private get w(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./ai-worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.handle(e.data);
      this.worker.onerror = (e) => {
        const err = new Error(e.message || 'The model worker failed to start');
        for (const l of this.loading.values()) l.reject(err);
        for (const p of this.pending.values()) p.reject(err);
        this.loading.clear();
        this.pending.clear();
      };
    }
    return this.worker;
  }

  private handle(msg: WorkerResponse) {
    if (msg.type === 'progress') this.onProgress(msg.which, msg.loaded, msg.total);
    else if (msg.type === 'ready') {
      this.loading.get(msg.which)?.resolve();
      this.loading.delete(msg.which);
    } else if (msg.type === 'error') {
      const err = new Error(msg.message);
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        this.pending.get(msg.id)!.reject(err);
        this.pending.delete(msg.id);
      } else {
        this.loading.get(msg.which)?.reject(err);
        this.loading.delete(msg.which);
      }
    } else if (msg.type === 'token') this.pending.get(msg.id)?.onToken?.(msg.text);
    else {
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      p?.resolve((msg.type === 'embedded' ? msg.vectors : msg.text) as never);
    }
  }

  private send(req: WorkerRequest) {
    this.w.postMessage(req);
  }

  load(which: ModelKind): Promise<void> {
    return new Promise((resolve, reject) => {
      this.loading.set(which, { resolve, reject });
      this.send({ type: 'load', which });
    });
  }

  embed(texts: string[]): Promise<number[][]> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: never) => void, reject });
      this.send({ type: 'embed', id, texts });
    });
  }

  generate(messages: ChatMessage[], onToken: (text: string) => void): Promise<string> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: never) => void, reject, onToken });
      this.send({ type: 'generate', id, messages });
    });
  }
}

/** The writing model runs in 4-bit weights with fp16 maths, so it needs WebGPU with shader-f16. */
export async function webgpuSupport(): Promise<'ok' | 'no-webgpu' | 'no-f16'> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
  if (!gpu) return 'no-webgpu';
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return 'no-webgpu';
    return adapter.features.has('shader-f16') ? 'ok' : 'no-f16';
  } catch {
    return 'no-webgpu';
  }
}
