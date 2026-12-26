import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';

// One short question to a fast model, for whoever waits for the answer. It knows nothing of what it is asked for: the rules come from outside, and so does what is done with the answer.

/** A Claude that has started already and waits for its one question. */
export interface Warm { query: (prompt: string) => AsyncIterable<SDKMessage>; close: () => void }
export type WarmUp = (options: Options) => Promise<Warm>;
export interface Quick { /** Starts one before it is needed, because starting takes a third of a second. */ warm: () => void; /** `soFar`: the answer as it comes in. */ ask: (prompt: string, soFar?: (text: string) => void) => Promise<string>; close: () => void }
interface How { rules: string; model: string; cwd: string; env?: Record<string, string | undefined>; /** Whoever talks doesn't wait longer. */ most?: number; /** So long nothing came yet, and another one is asked too. */ slowAt?: number; /** A Claude that nobody uses leaves after this long. */ idle?: number }

export function quick(start: WarmUp, { rules, model, cwd, env, most = 12_000, slowAt = 1800, idle = 5 * 60_000 }: How): Quick {
  let next: Promise<Warm> | null = null, leaves: NodeJS.Timeout | undefined;
  const options = (): Options => ({ cwd, model, systemPrompt: rules, tools: [], maxTurns: 1, thinking: { type: 'disabled' }, permissionMode: 'dontAsk', settingSources: [], strictMcpConfig: true, persistSession: false, includePartialMessages: true, ...(env ? { env } : {}) });
  const close = () => { clearTimeout(leaves); const was = next; next = null; void was?.then((w) => { w.close(); }, () => undefined); };
  const warm = () => {
    if (!next) { const mine = next = start(options()); mine.catch(() => { if (next === mine) next = null; }); }
    clearTimeout(leaves); leaves = setTimeout(close, idle); leaves.unref();
  };
  const read = async (w: Warm, prompt: string, soFar?: (text: string) => void) => {
    let text = '';
    for await (const m of w.query(prompt)) {
      if (m.type === 'stream_event' && soFar && m.event.type === 'content_block_delta' && m.event.delta.type === 'text_delta') { text += m.event.delta.text; soFar(text); }
      if (m.type !== 'result') continue;
      if (m.subtype !== 'success' || m.is_error) throw Error('Claude gave no answer.');
      return m.result;
    }
    throw Error('Claude stopped halfway.');
  };
  const once = async (prompt: string, soFar?: (text: string) => void) => {
    warm();
    const mine = next!; next = null;
    let late: NodeJS.Timeout | undefined;
    const over = new Promise<never>((_, fail) => { late = setTimeout(() => { fail(Error('Claude took too long.')); }, most); });
    try { return await Promise.race([mine.then((w) => read(w, prompt, soFar)), over]); } finally {
      clearTimeout(late);
      void mine.then((w) => { w.close(); }, () => undefined);
      // the next sentence mostly comes soon
      warm();
    }
  };
  /** Now and then an answer takes four times as long to begin. Then a second one is asked the same, and whichever begins first is heard. */
  const ask = async (prompt: string, soFar?: (text: string) => void) => {
    let first = -1, late: NodeJS.Timeout | undefined;
    const run = (n: number) => once(prompt, (text) => { if (first < 0) { first = n; clearTimeout(late); } if (first === n) soFar?.(text); });
    const one = run(0);
    one.catch(() => undefined);
    const slow = await Promise.race([one.then(() => false, () => false), new Promise<boolean>((d) => { late = setTimeout(() => { d(first < 0); }, slowAt); })]);
    clearTimeout(late);
    if (!slow) return one;
    const two = run(1);
    two.catch(() => undefined);
    const got = await Promise.race([one.then((text) => ({ n: 0, text }), () => null), two.then((text) => ({ n: 1, text }), () => null)]);
    // what was shown already is the one that counts
    return got && (first < 0 || got.n === first) ? got.text : first === 1 ? two : one.catch(() => two);
  };
  return { warm, ask, close };
}
