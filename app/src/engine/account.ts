import { execFile, spawn } from 'node:child_process';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { SIGN_IN, type AccountNow } from '../shared/account';

interface Ways {
  /** Whether somebody is signed in, or null when that can't be told. */
  known(): Promise<boolean | null>;
  /** Opens the page to sign in on, and says whether they did. */
  open(signal: AbortSignal): Promise<boolean>;
}
type Env = Record<string, string | undefined>;
const MINUTES = 15;

/** The agent's own program knows it, also when somebody pays by key or works through another cloud. */
export const claudeKnows = (program: () => string, env: () => Env): Ways => ({
  known: () => new Promise((done) => {
    try {
      // it ends with 1 when nobody is signed in, and says so in words too
      execFile(program(), ['auth', 'status', '--json'], { env: env() as NodeJS.ProcessEnv, windowsHide: true, timeout: 20_000 }, (_e, out) => {
        try { const { loggedIn } = JSON.parse(String(out)) as { loggedIn?: unknown }; done(typeof loggedIn === 'boolean' ? loggedIn : null); } catch { done(null); }
      });
    } catch { done(null); }
  }),
  open: (signal) => new Promise((done) => {
    try {
      const p = spawn(program(), ['auth', 'login'], { env: env() as NodeJS.ProcessEnv, windowsHide: true, stdio: 'ignore', signal });
      p.on('error', () => done(false));
      p.on('exit', (code) => done(code === 0));
    } catch { done(false); }
  }),
});

/** Whether Claude knows the person, for the whole window: who isn't signed in hears it before they start, and once they are, what was refused goes on. */
export class Account {
  private at: AccountNow = { out: null, refused: false, busy: false };
  private stop: AbortController | null = null;
  constructor(private readonly ways: Ways, private readonly told: (now: AccountNow) => void, private readonly onIn: () => void = () => undefined) {}
  get now() { return this.at; }

  private set(more: Partial<AccountNow>) {
    const next = { ...this.at, ...more };
    if (JSON.stringify(next) === JSON.stringify(this.at)) return;
    this.at = next;
    this.told(next);
  }
  /** Asks again, also because they can have signed in somewhere else, such as in Terminal. */
  async look(): Promise<AccountNow> {
    const known = await this.ways.known();
    if (known === false) this.set({ out: true });
    else if (known) {
      // when somebody was signed in all along, this says nothing about why Claude refused
      if (this.at.out) { this.set({ out: false, refused: false }); this.onIn(); } else this.set({ out: false });
    }
    return this.at;
  }
  /** Pressed again, it opens a new page: the first can be closed by now. */
  async signIn(): Promise<boolean> {
    this.stop?.abort();
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), MINUTES * 60_000);
    this.stop = stop;
    this.set({ busy: true });
    const did = await this.ways.open(stop.signal).catch(() => false);
    clearTimeout(late);
    // the newer page has the say
    if (this.stop !== stop) return false;
    this.stop = null;
    this.set({ busy: false, ...(did ? { out: false, refused: false } : {}) });
    if (did) this.onIn();
    return did;
  }
  /** The window closes: the agent's program would wait for the browser on its own. */
  close(): void { this.stop?.abort(); }
  /** Claude refused work because it doesn't know who asks. */
  refuse(): Error {
    if (!this.at.refused) { this.set({ refused: true }); void this.look(); }
    return Error(SIGN_IN);
  }
  /** Every single question to Claude goes through this, so all of them end with the same words. A session says it in its own talk. */
  watch<P>(ask: (p: P) => AsyncIterable<SDKMessage>): (p: P) => AsyncIterable<SDKMessage> {
    const refuse = () => this.refuse();
    return async function* (p) {
      for await (const m of ask(p)) {
        if (m.type === 'assistant' && (m.error === 'authentication_failed' || m.error === 'oauth_org_not_allowed')) throw refuse();
        yield m;
      }
    };
  }
}
