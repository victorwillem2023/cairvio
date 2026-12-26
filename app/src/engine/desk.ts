import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Question, SessionInfo, Trouble } from '../shared/types';
import { youSaid, type Timeline } from './timeline';
import type { Tools } from './tools';

/** What the parts of a session may see of it, and do with it. Everything else is between the session and its agent. */
export interface Desk {
  readonly info: SessionInfo;
  /** The other agent has its own, so this changes when that one goes on. */
  readonly tools: Omit<Tools<never>, 'watch'>;
  t: Timeline;
  readonly topic: string | undefined;
  /** The model the agent says it runs on. */
  readonly model: string | undefined;
  readonly spiking: boolean;
  /** It makes a first version to play with. */
  readonly playing: boolean;
  readonly question: Question | null;
  readonly closing: Question | null;
  readonly pending: readonly unknown[];
  readonly trouble: Trouble | null;
  readonly lastSaid: string;
  /** The agent asks for the commit or the push itself, says that it is finished, and did so since the program opened. */
  readonly handsOver: boolean;
  readonly finished: boolean;
  readonly delivered: boolean;
  readonly handed: boolean;
  readonly stillOn: boolean;
  /** The checks still run, out of sight of the talk. */
  readonly checking: boolean;
  readonly asksOwn: boolean;
  /** The changes are being read, and the ones that couldn't be. */
  readonly looking: boolean;
  readonly blind: ReadonlySet<string>;
  readonly left: boolean;
  readonly closes: number;
  watch(): void;
  touch(): void;
  now(): number;
  nextId(): string;
  becomes(state: SessionInfo['state']): void;
  /** Updates Needs you and reviewing state when a second review starts, stops, fails or finishes. */
  syncReview(): void;
  say(text: string, pointed?: [], button?: boolean): void;
  send(text: string, person: boolean): void;
  /** Its agent goes on with another model from its next step; without one, with what it takes itself. */
  goOn(model?: string): Promise<void>;
}

/** One part of a session. */
export abstract class Part {
  constructor(protected readonly s: Desk) {}
  protected get info() { return this.s.info; }
  protected get tools() { return this.s.tools; }
  protected get t() { return this.s.t; }
  protected set t(t: Timeline) { this.s.t = t; }
  protected touch() { this.s.touch(); }
  protected now() { return this.s.now(); }

  /** A file for the agent, or null when it couldn't be written, like on a full disk. */
  protected note(name: string, about: unknown): string | null {
    const folder = join(this.tools.notes!, this.info.id), file = join(folder, name);
    try { mkdirSync(folder, { recursive: true }); writeFileSync(file, JSON.stringify(about, null, 2)); return file; } catch (e) {
      console.error('Cairvio could not write a file for the agent:', e instanceof Error ? e.message : e);
      return null;
    }
  }

  /** The person's words with a file beside them, for what isn't their own words. */
  protected tell(words: string, name: string, about: unknown, how: (text: string, file: string) => string) {
    const folder = join(this.tools.notes!, this.info.id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, name);
    writeFileSync(file, JSON.stringify(about, null, 2));
    this.t = youSaid(this.t, words);
    this.s.send(how(words, file), true);
  }
}
