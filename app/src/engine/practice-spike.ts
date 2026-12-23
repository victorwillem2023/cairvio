import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { spikeIn } from './spike';

/** What the practice agent can do: say something, and use a tool. */
export interface Hands {
  talk: (text: string) => AsyncGenerator<SDKMessage>;
  use: (name: string, input: Record<string, unknown>, out?: string | unknown[], bad?: boolean) => AsyncGenerator<SDKMessage>;
  /** A project made for practice. Nothing is written in any other. */
  mine: (project: string) => boolean;
}

const TOPIC = 'spike-map-offline';
const PAGE = `docs/decisions/${TOPIC}.md`;
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', ...args], { cwd: dir, stdio: 'ignore', windowsHide: true });
const folder = (project: string) => `${project}-${TOPIC}`;

/** One way to keep the map: as pictures, which get coarse from close by, or as lines, which stay sharp. */
const map = (sharp: boolean) => {
  const roads = 'M-10 170Q90 120 170 150T340 90L590 60M120-10Q150 90 110 250M300-10Q290 130 390 250M-10 60Q160 70 250 20M450-10Q430 120 590 170';
  const blocks = Array.from({ length: 34 }, (_, i) => `<rect x="${(i * 83) % 560}" y="${(i * 47) % 230}" width="${22 + (i % 4) * 9}" height="${16 + (i % 3) * 8}" fill="${sharp ? '#d9d3c4' : '#d3cec2'}" transform="rotate(${(i % 5) * 7} ${(i * 83) % 560} ${(i * 47) % 230})"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 570 236" preserveAspectRatio="xMidYMid slice"><defs><filter id="c"><feGaussianBlur stdDeviation="2.600"/></filter></defs><rect width="570" height="236" fill="#ece7da"/><g${sharp ? '' : ' filter="url(#c)"'}>${blocks}<path d="M-10 210Q140 160 260 200T590 190" fill="none" stroke="#9cc3dd" stroke-width="22"/><path d="${roads}" fill="none" stroke="#fff" stroke-width="9"/><path d="M60 200Q150 60 290 110T520 70" fill="none" stroke="#2f7d4f" stroke-width="5"/><circle cx="60" cy="200" r="8" fill="#2f7d4f"/></g></svg>`;
};
const picture = (sharp: boolean) => ({ type: 'image', source: { type: 'base64', media_type: 'image/svg+xml', data: Buffer.from(map(sharp)).toString('base64') } });

const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Map without internet</title><style>body{margin:0;height:100vh;display:grid;grid-template-rows:auto 1fr;font:15px system-ui;color:#1d2420;background:#f6f4ee}header{display:flex;gap:8px;padding:14px}button{padding:10px 16px;border:1px solid #cfd6d0;border-radius:9px;background:#fff;font:inherit}button[aria-pressed=true]{border-color:#2f7d4f;background:#e4f1e8}main{min-height:0}svg{width:100%;height:100%}[hidden]{display:none}</style><header><button aria-pressed="false">Pictures</button><button aria-pressed="true">Lines</button></header><main><div hidden style="height:100%">${map(false)}</div><div style="height:100%">${map(true)}</div></main><script>const b=[...document.querySelectorAll('button')],d=[...document.querySelectorAll('main>div')];b.forEach((x,i)=>x.onclick=()=>{b.forEach((y,j)=>y.setAttribute('aria-pressed',i===j));d.forEach((y,j)=>y.hidden=i!==j)})</script></html>`;
let at: Promise<string> | null = null;
const open = () => (at ??= new Promise((done) => {
  const server = createServer((_q, a) => { a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); a.end(page); });
  server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as { port: number }).port}/`));
  server.unref();
}));

const note = (question: string) => `# ${question}

Date: ${new Date().toISOString().slice(0, 10)}

## What we tried
Bruges and the ten kilometres around it, kept on the phone in two ways, with the internet off.

## What we learned
Yes, the map works without internet, and a whole city fits in six megabytes.

| | Pictures | **Lines** |
|---|---|---|
| Room on the phone | 84 MB | 6 MB |
| Time to open | 0.4 s | 0.9 s |
| Ready to go after | 71 s | 8 s |

- Pictures get coarse when you come close.

## Decision
Build it, with lines. The half second it opens later is not something you notice.

## If we build it
Size: medium
- Save a city with one button.
- Say how old a saved map is.
- Ask before it uses mobile data.
`;

const asked = new Map<string, { question: string; step: number }>();

/** The practice agent on a spike: the question, two ways to try, and its note. Null when the words are about something else. */
export function spikeTurn(id: string, text: string, project: string, { talk, use, mine }: Hands): AsyncGenerator<SDKMessage> | null {
  const fresh = spikeIn(text);
  if (fresh) asked.set(id, { question: fresh.question || 'Does the map work without internet?', step: 0 });
  const s = asked.get(id);
  if (!s) return null;
  const nth = s.step++;
  return (async function* () {
    if (nth === 0) {
      yield* use('Read', { file_path: 'src/web/page.ts' });
      yield* talk('It is a yes when a saved city opens within a second, with the internet off. I try two ways next to each other: the map as **pictures**, and the map as **lines**. That takes about an hour at most.\n\nNeeded from you: a yes to try it.');
    } else if (nth === 1) {
      const dir = folder(project);
      if (mine(project) && !existsSync(dir)) {
        git(project, 'worktree', 'add', '-b', TOPIC, dir);
        mkdirSync(join(dir, 'spikes/map-offline'), { recursive: true });
        writeFileSync(join(dir, 'spikes/map-offline/index.html'), page);
      }
      yield* use('Bash', { command: `node workflow/scripts/session.mjs ${TOPIC}`, description: 'Open a folder to try it in' });
      yield* use('Write', { file_path: 'spikes/map-offline/pictures.ts', content: 'export const save = (city: string) => tiles(city).map(fetch);' });
      yield* use('Write', { file_path: 'spikes/map-offline/lines.ts', content: 'export const save = (city: string) => shapes(city);' });
      yield* use('Read', { file_path: 'spikes/map-offline/shots/pictures.png' }, [picture(false)]);
      yield* use('Read', { file_path: 'spikes/map-offline/shots/lines.png' }, [picture(true)]);
      yield* talk(`Both open with the internet off. The lines stay sharp when you come close.\n\nOpen: ${await open()}\n\nTry this: switch between the two at the top.\n\nNeeded from you:\n1. Lines look better\n2. Pictures look better`);
    } else if (nth === 2) {
      if (mine(project)) { mkdirSync(join(project, 'docs/decisions'), { recursive: true }); writeFileSync(join(project, PAGE), note(s.question)); }
      yield* use('Write', { file_path: PAGE, content: mine(project) ? readFileSync(join(project, PAGE), 'utf8') : note(s.question) });
      yield* talk('I wrote down what we learned.');
    } else if (/^I threw the try-out code/.test(text)) {
      yield* talk('There was no card for it, so there is nothing to take off the list. The note can stay with the project.\n\nNeeded from you: say "done" and I save the note.');
    } else yield* talk('This is a practice session, so I only know these steps. What we learned stays above.');
  })();
}

/** Throws the practice try-out away, the way Cairvio does. */
export async function practiceDrop(project: string, topic: string): Promise<string | null> {
  if (!existsSync(join(project, PAGE))) return 'Write what the spike taught first.';
  git(project, 'worktree', 'remove', '--force', `${project}-${topic}`);
  git(project, 'branch', '-D', topic);
  return null;
}

/** One that was tried before the window was there. */
export const EARLIER_SPIKE = `# Can we read a route from a watch?

## What we learned
Only half of the watches give their route away, so most people would be left out.

## Decision
Drop it. Ask again when more watches share their routes.
`;
