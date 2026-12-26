/** Whether speech can become words here: the model for it is fetched once. */
export type Hearing = { is: 'missing' | 'ready' } | { is: 'coming'; part: number };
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
  /** An agent draws it in one line, in a box of 100 by 100. It uses a little of the person's plan. */
  draw(project: string, what: string): Promise<number[]>;
  /** Whether Claude reads what is said. Not in practice, where a script only knows short orders. */
  reads(): Promise<boolean>;
  /** What was said, with what is on the screen: Claude says what is meant, on the person's own plan. */
  mean(prompt: string): Promise<string>;
  onState(cb: (now: Hearing) => void): () => void;
  onWords(cb: (text: string) => void): () => void;
  onSentence(cb: (text: string) => void): () => void;
  /** It stopped by itself, or because the phone took over. */
  onShut(cb: (phone: boolean) => void): () => void;
}
