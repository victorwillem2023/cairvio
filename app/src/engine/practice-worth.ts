import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Hands } from './practice-spike';
import { askThrough, drawThrough, type Have } from './toolbox';
import type { Matcher } from './again';
import { type Finder, type Seen, toSeen } from './worth';

/** What the person says to see the agent start the sprite editor, and to see it stop before it builds something twice. */
export const DRAWS_ONE = /pixel walker/i, HAS_ONE = /a router/i;

const WORDS: Record<string, Pick<Seen, 'kind' | 'does'>> = {
  code: { kind: 'part', does: 'Does one clear job here, and uses little of the rest of the app.' },
  script: { kind: 'script', does: 'Does a job you can run in any project.' },
  folder: { kind: 'part', does: 'Does one clear job here, with all its files in one place.' },
  package: { kind: 'system', does: 'A package you made, ready for any project.' },
  media: { kind: 'media', does: 'A picture you can use in another app or game.' },
};
/** Names what it is shown by its file, so the practice list is about what really stands in the project. */
export const practiceFinder = (pace = 900): Finder => async (_folder, pieces, there, most) => {
  await new Promise((r) => setTimeout(r, pace));
  const named = pieces.map((p) => ({ ...WORDS[p.kind]!, name: p.path.replace(/\/$/, '').split(/[/:]/).at(-1)!.replace(/\.\w+$/, '').replace(/[-_.]+/g, ' ').replace(/^./, (c) => c.toUpperCase()), files: [p.path], ...(p.kind === 'code' || p.kind === 'folder' ? { shows: 'what it gives, by name' } : {}) }));
  return toSeen({ points: named }, pieces, there, Math.min(most, 3));
};

/** Takes the first two there are, so the practice window shows how it goes. */
export const practiceMatcher: Matcher = async (_idea, things) => {
  await new Promise((r) => setTimeout(r, 900));
  return things.slice(0, 2).map((t) => ({ key: t.key, why: `The new app needs this too: ${t.does.charAt(0).toLowerCase()}${t.does.slice(1)}` }));
};

const ROUTER: Have = { id: 'practice', name: 'Router', app: 'Loop engine', does: 'Finds the quietest way between two points on the map.' };
export const practiceHave = {
  list: [ROUTER],
  lend: async (notes: string) => {
    const folder = join(notes, 'have-practice'), file = join(folder, 'router.ts');
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, 'export const route = () => null;\n');
    return { files: [file], folder };
  },
};

export async function* drawsOne(options: Options, talk: Hands['talk']): AsyncGenerator<SDKMessage> {
  yield* talk('A walker in pixels is something you want to see and change yourself, so I start it in the sprite editor.');
  const said = drawThrough(options.mcpServers?.toolbox, 'sprite', 'A walker with a red coat. Walks, waits and waves, 32 by 32 pixels.');
  yield* talk(said ? 'Three walkers are being drawn. Pick the one you like, and I put it on the map.' : 'The editor can’t be used here.');
}

export async function* hasOne(options: Options, { talk, use }: Pick<Hands, 'talk' | 'use'>): AsyncGenerator<SDKMessage> {
  yield* use('Read', { file_path: 'src/routes/options.ts' });
  const said = await askThrough(options.mcpServers?.toolbox, { why: 'This work needs a way to find a route between two points, and I was about to write one.', have: 'Router' }) ?? '';
  yield* talk(/^They said yes/.test(said) ? 'I build from the router of Loop engine, with the names and the look of this app.' : 'I write a new one for this app.');
}
