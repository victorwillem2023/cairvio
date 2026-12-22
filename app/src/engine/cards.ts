import { execFile } from 'node:child_process';
import type { Card, CardList } from '../shared/types';

interface Issue { number: number; title: string; body: string; labels: { name: string }[] }

/** The first sentence that says something, for under the title. */
export function firstLine(body: string): string {
  const line = body.replace(/<!--[\s\S]*?-->/g, '').split('\n').map((l) => l.replace(/^[#>*\-\s]+|[*_`]/g, '').trim()).find((l) => l.length > 12) ?? '';
  return line.length > 140 ? `${line.slice(0, 139)}…` : line;
}

export const toCards = (json: string): Card[] => (JSON.parse(json) as Issue[]).map((i) => ({
  number: i.number, title: i.title, labels: i.labels.map((l) => l.name), summary: firstLine(i.body ?? ''),
}));

export function whyNot(error: string): string {
  if (/ENOENT/.test(error)) return 'The GitHub program (gh) is not installed, so your cards can’t be read.';
  if (/auth login|not logged/i.test(error)) return 'GitHub doesn’t know you here. Run “gh auth login” once in a terminal.';
  if (/no git remotes|not a git repository/i.test(error)) return 'This project isn’t on GitHub, so it has no cards.';
  return 'Your cards can’t be read right now.';
}

/** The project's open cards. Cairvio keeps them as GitHub issues, so the person's own `gh` reads them. */
export function listCards(project: string): Promise<CardList> {
  return new Promise((done) => {
    execFile('gh', ['issue', 'list', '--state', 'open', '--limit', '200', '--json', 'number,title,body,labels'],
      { cwd: project, windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 30_000 },
      (error, stdout, stderr) => {
        if (error) { done({ ok: false, why: whyNot(`${error.message}\n${stderr}`) }); return; }
        try { done({ ok: true, cards: toCards(stdout) }); } catch { done({ ok: false, why: whyNot('') }); }
      });
  });
}
