import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { gatePassed } from './report';
import { onlyLooks, writes } from './steps';

/** Checks whose outcome went to a file or to the background. `names`: where it can be read. */
export interface Afar { names: string[]; /** When they began. */ at: number; /** Only some of the checks were asked. */ only?: true; /** Something changed since, so they say nothing about the code as it is now. */ stale?: true }

const INTO = /(?:^|[^\d&>])(?:[12]|&)?>\|?\s*(?!&|\/dev\/|\$null|nul\b)("[^"\n]+"|'[^'\n]+'|[^\s;&|<>()]+)|\btee\s+("[^"\n]+"|'[^'\n]+'|[^\s;&|<>()-][^\s;&|<>()]*)|\bOut-File\s+(?:-\w+\s+)*("[^"\n]+"|'[^'\n]+'|[^\s;&|<>()]+)/gi;
const BEHIND = /\brunning in (?:the )?background with ID:\s*([\w-]+)/i, WRITTEN = /\bOutput is being written to:\s*(\S+)/i;
/** The files a command writes what it says to. */
export const filesOf = (command: string): string[] => [...new Set([...command.matchAll(INTO)].map((m) => (m[1] ?? m[2] ?? m[3])!.replace(/^(["'])(.*)\1$/, '$2')).filter((f) => !/[$`*]/.test(f)))];
/** Where the background keeps what a command says. */
export const keptBehind = (output: string): string[] => [BEHIND.exec(output)?.[1], WRITTEN.exec(output)?.[1]?.replace(/[.,]$/, '')].filter((x): x is string => Boolean(x));

const nameOf = (path: string) => path.split(/[\\/]/).at(-1)!;
/** A look at that file, whatever way it is written. A command that writes there itself shows nothing of the checks. */
export const looksAt = (afar: Afar, words: string, command: string): boolean => afar.names.some((n) => words.includes(nameOf(n))) && (!command || onlyLooks(command) || !changesFiles(command));

/** Whether a command changes files of the project. What it says itself can go to a file of Cairvio's that git leaves out. */
export const changesFiles = (command: string): boolean => writes(command.replace(/>>?\s*(["']?)(?:\S*\/)?\.cairvio\/cache\/[^\s"';&|]+\1/g, ' '));

/** The numbers a reader puts before each line. */
const plain = (text: string) => text.replace(/^[ \t]*\d+[→:\t]/gm, '');
/** What the checks said, once they are over. Until then it is null: a run that isn't finished has no outcome. */
export const outcome = (text: string): string | null => { const said = plain(text); return gatePassed(said) || /^FAIL\s/m.test(said) ? said : null; };

const LARGE = 400_000;
/** Reads the outcome where the checks left it. The agent often looks only whether it ended well. */
export function readAfar(afar: Afar, folders: string[]): string | null {
  for (const name of afar.names) for (const folder of folders) {
    try {
      const file = resolve(folder, name), is = statSync(file);
      // one from an earlier run says nothing about this one
      if (!is.isFile() || is.size > LARGE || is.mtimeMs < afar.at - 1000) continue;
      const said = outcome(readFileSync(file, 'utf8'));
      if (said) return said;
    } catch { /* not in this folder */ }
  }
  return null;
}
