import { createHash } from 'node:crypto';

const SCRIPT = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
const FROM_ELSEWHERE = /^<script\b[^>]*\s(?:src|data-touch)\b/i;

/** Whether a drawing answers by a script of its own. It only runs under "Try it" and when the agent presses something, in a place that reaches nothing. */
export const isLive = (html: string) => (html.match(SCRIPT) ?? []).some((s) => !FROM_ELSEWHERE.test(s));

/** Does something to a page while its own scripts are set aside, so no word in them is taken for a part of the page. */
export function besideScripts(html: string, run: (page: string) => string): string {
  const all: string[] = [], hole = (n: number) => `<!--script-${n}-->`;
  const page = run(html.replace(/<!--script-\d+-->/g, '').replace(SCRIPT, (s) => (FROM_ELSEWHERE.test(s) ? '' : hole(all.push(s) - 1))));
  return all.reduce((now, s, i) => now.replace(hole(i), () => s), page);
}

/** Runs first in every script, because no rule of a page stops calls between browsers. */
const NO_CALLS = "for (const n of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) try { delete window[n]; } catch {}\n";
const RUNS = /^<script\b(?![^>]*\btype\s*=\s*["']?(?!["']|module|(?:text|application)\/javascript))[^>]*>/i;

/**
 * The page as it may run, with the rule for its scripts. Only these scripts run, each known by its mark: a frame that the page makes
 * inside itself has the way out again that is taken away here, so nothing else may run in it.
 */
export function locked(html: string): { page: string; rule: string } {
  const marks: string[] = [];
  const page = html.replace(/\r\n?/g, '\n').replace(SCRIPT, (s) => {
    const open = RUNS.exec(s)?.[0];
    if (!open || FROM_ELSEWHERE.test(s)) return s;
    const close = s.lastIndexOf('</'), code = `${NO_CALLS}${s.slice(open.length, close)}`;
    marks.push(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
    return `${open}${code}${s.slice(close)}`;
  });
  return { page, rule: `script-src ${marks.join(' ') || "'none'"}` };
}
/**
 * The same page as a file by itself, in the project or beside a card. In a browser there is no sandbox round it, so there its script is
 * only text: whoever builds the screen can read what a press does, and nothing runs.
 */
export const alone = (html: string) => html.replace(SCRIPT, (s) => { const open = RUNS.exec(s)?.[0]; return open && !FROM_ELSEWHERE.test(s) ? `<script type="text/plain" data-was="its script">${s.slice(open.length)}` : s; });
