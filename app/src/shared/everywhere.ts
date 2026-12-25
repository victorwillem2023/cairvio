/** A project at the provider that isn't on this computer. `at`: when something was last sent there. */
export interface OnlineProject { key: string; repo: string; name: string; address: string; open: boolean; at: number }
/** `none`: the program that asks GitHub isn't here; `out`: nobody signed in; `away`: GitHub gave no answer. */
export interface Online { state: 'none' | 'out' | 'away' | 'in'; who?: string; list: OnlineProject[] }
/** What stands here after a project was brought over. */
export interface Brought {
  path: string; name: string;
  parts: string[]; /** Parts that couldn't come along. */ missed: string[];
  /** `wait`: they aren't put in by themselves, because the project came from an address and not from the person's own list. */
  packages: 'in' | 'none' | 'wait' | 'failed';
  /** The file with the person's own settings stays where it was made. `names`: what the project says it can use. */
  keys?: { names: string[] };
  boards: boolean;
}
export interface OnlyHere { path: string; name: string; steps: number }
/** Work that isn't online yet. `sent`: it stands there apart, as unfinished work, for the person's other computers. */
export interface Unfinished { key: string; topic: string; title: string; steps: number; files: number; sent?: true }
/** What another computer said when Cairvio was last open there. */
export interface Elsewhere extends Unfinished { computer: string; at: number; /** The folder of its project here. */ path?: string }
/** The person's private place, where boards and drawings go. */
export interface Together {
  on: boolean; busy: boolean; repo?: string; at?: number; why?: string;
  /** What stayed here, and why. */
  stayed: string[];
  /** Projects whose cards changed on two computers. */
  clash: { path: string; name: string }[];
}
export interface EverywhereNow { together: Together; here: (Unfinished & { session: string; path: string; project: string; open: boolean })[]; elsewhere: Elsewhere[] }
/** While the person signs in at GitHub: what they fill in there. */
export interface Doing { say: string; code?: string }

export interface EverywhereApi {
  online(): Promise<Online>;
  /** Signs in at GitHub, in the person's own browser. */
  connect(): Promise<Online>;
  /** Gets the program that asks GitHub. */
  get(): Promise<Online>;
  stop(): Promise<void>;
  bring(address: string): Promise<Brought>;
  /** Makes the file for the person's own settings out of the project's example, and opens it. */
  keys(path: string): Promise<void>;
  onlyHere(): Promise<OnlyHere[]>;
  put(path: string): Promise<string>;
  now(): Promise<EverywhereNow>;
  together(on: boolean): Promise<EverywhereNow>;
  sync(): Promise<EverywhereNow>;
  /** Which cards count: the ones here, or those of the other computer. */
  cards(path: string, mine: boolean): Promise<EverywhereNow>;
  send(session: string): Promise<EverywhereNow>;
  /** Starts a session here that goes on with work another computer sent. */
  goOn(path: string, topic: string): Promise<string>;
  onDoing(cb: (d: Doing | null) => void): () => void;
  onChange(cb: (now: EverywhereNow) => void): () => void;
}
