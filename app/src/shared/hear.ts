import type { Drawing } from './strokes';

/** Whether speech can become words here: the model for it is fetched once. */
export type Hearing = { is: 'missing' | 'ready' } | { is: 'coming'; part: number };
/** In ms. `by`: who understood it. `read`: until that was clear. `first`: until something changed. `all`: until all of it was done. */
export interface Took { by: 'script' | 'claude' | 'ahead'; what: string; steps: number; read: number; first: number; all: number; spoken: boolean }
export interface HearApi {
  state(): Promise<Hearing>;
  fetch(): Promise<void>;
  /** Sound of 16,000 a second. */
  more(sound: Float32Array): Promise<void>;
  /** Sentence by sentence, until `close`. `names`: what stands on the screen, so it is heard better. */
  open(names: string[]): Promise<void>;
  names(names: string[]): Promise<void>;
  /** Gives back what was said last, when no silence came after it. */
  close(): Promise<string>;
  /** An agent draws it in one line, in a box of 100 by 100. It uses a little of the person's plan. `n`: what came so far is told with this number. */
  draw(what: string, n: number, /** Not the same one as before. */ anew?: boolean): Promise<Drawing>;
  onDrawn(cb: (now: { n: number } & Drawing) => void): () => void;
  /** Whether Claude reads what is said. Not in practice, where a script only knows short orders. */
  reads(): Promise<boolean>;
  /** What was said, with what is on the screen: Claude says what is meant, on the person's own plan. */
  mean(prompt: string): Promise<string>;
  onState(cb: (now: Hearing) => void): () => void;
  onWords(cb: (text: string) => void): () => void;
  /** Most likely the whole sentence, a moment before it is sure that nothing comes behind it. */
  onEarly(cb: (now: { text: string; n: number }) => void): () => void;
  /** Those words are enough: the sentence ends there, unless somebody talked on. */
  take(n: number): Promise<void>;
  /** How long an order took. It is kept without the words. */
  took(how: Took): Promise<void>;
  /** What the window itself can do. Gives what it did, in words. */
  window(to: WindowDoes): Promise<string>;
  /** A remark or a wish about Cairvio itself. It stays on this computer. */
  keep(text: string): Promise<void>;
  onSentence(cb: (text: string) => void): () => void;
  /** It stopped by itself, or because the phone took over. */
  onShut(cb: (phone: boolean) => void): () => void;
}
/** What the bar of the window does, which no button on the page has. */
export const WINDOW_DOES = ['maximize', 'restore', 'minimize', 'full screen', 'leave full screen', 'close'] as const;
export type WindowDoes = (typeof WINDOW_DOES)[number];
