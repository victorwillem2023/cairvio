/** Whether speech can become words here: the model for it is fetched once. */
export type Hearing = { is: 'missing' | 'ready' } | { is: 'coming'; part: number };
export interface HearApi {
  state(): Promise<Hearing>;
  fetch(): Promise<void>;
  /** One talk into a box, until `end` gives back all of it. */
  begin(): Promise<void>;
  /** Sound of 16,000 a second. */
  more(sound: Float32Array): Promise<void>;
  end(): Promise<string>;
  /** Sentence by sentence, until `close`. `names`: what stands on the screen, so it is heard better. */
  open(names: string[]): Promise<void>;
  names(names: string[]): Promise<void>;
  close(): Promise<void>;
  /** An agent draws it in one line, in a box of 100 by 100. It uses a little of the person's plan. */
  draw(project: string, what: string): Promise<number[]>;
  onState(cb: (now: Hearing) => void): () => void;
  onWords(cb: (text: string) => void): () => void;
  onSentence(cb: (text: string) => void): () => void;
  /** It stopped by itself. */
  onShut(cb: () => void): () => void;
}
