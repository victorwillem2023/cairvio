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

/** What its own script may do: change the page it stands in, and nothing else. */
export const LIVE_RULES = "script-src 'unsafe-inline'";
