/** An example of what they like, shown before the looks of a new project are drawn. `small`: a picture of it for the window; `link`: the page of the web it is. */
export interface ShownExample { id: string; file: string; small: string; name: string; link?: string; take: string[]; measured: string }

/** What they show as examples for the looks of a new project, by the id of its start. */
export interface ExamplesApi {
  list(start: string): Promise<ShownExample[]>;
  add(start: string, x: Pick<ShownExample, 'name' | 'small' | 'measured'>, jpg: Uint8Array): Promise<void>;
  /** Opens a page of the web out of sight, and keeps a picture of it. */
  link(start: string, link: string): Promise<void>;
  take(start: string, id: string, take: string[]): Promise<void>;
  drop(start: string, id: string): Promise<void>;
  onChange(cb: (now: { start: string; all: ShownExample[] }) => void): () => void;
}
