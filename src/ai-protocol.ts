export type ModelKind = 'embed' | 'generate';

export const EMBED_MODEL = 'Xenova/all-MiniLM-L6-v2';
export const GEN_MODEL = 'onnx-community/Qwen2.5-0.5B-Instruct';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type WorkerRequest =
  | { type: 'load'; which: ModelKind }
  | { type: 'embed'; id: number; texts: string[] }
  | { type: 'generate'; id: number; messages: ChatMessage[] };

export type WorkerResponse =
  | { type: 'progress'; which: ModelKind; loaded: number; total: number; file: string }
  | { type: 'ready'; which: ModelKind; device: string }
  | { type: 'error'; which: ModelKind; id?: number; message: string }
  | { type: 'embedded'; id: number; vectors: number[][] }
  | { type: 'token'; id: number; text: string }
  | { type: 'generated'; id: number; text: string };
