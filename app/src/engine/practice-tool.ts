import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Hands } from './practice-spike';
import { askThrough } from './toolbox';

/** What the person says to see how an agent asks for something it misses. */
export const MISSES = /which paths are closed/i;
const NAME = 'closed-paths';

/** The practice agent uses what is there, misses one thing, asks for it, makes it, and goes on in the same talk. */
export async function* missesTool(options: Options, { talk, use, mine }: Hands, lay: (project: string, folder: string) => Promise<unknown>): AsyncGenerator<SDKMessage> {
  yield* talk('I use the route rules this project has already.');
  yield* use('Read', { file_path: 'src/routes/options.ts' });
  const box = options.mcpServers?.toolbox, cwd = options.cwd ?? '';
  const ask = (a: Parameters<typeof askThrough>[1]) => askThrough(box, a) ?? Promise.resolve('no');
  const why = 'Nothing here knows which paths are closed, so I would look them up by hand for each city.';
  const may = await ask({ why, make: { name: 'Closed paths', as: 'skill', gives: 'Your agents check which paths are closed before they show a route.' } });
  if (!/^They said yes/.test(may) || !mine(cwd)) { yield* talk('I go on without it, and say with each route that a path can be closed.'); return; }
  const folder = join(options.additionalDirectories?.[0] ?? cwd, `plugin-${NAME}`), file = join(folder, 'skills', NAME, 'SKILL.md');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: NAME, version: '0.1.0', description: 'Checks which paths are closed before a route is shown.' }));
  writeFileSync(file, `---\nname: ${NAME}\ndescription: Look up which paths are closed in a city, before you show a route there.\n---\n\n# Closed paths\n\n1. Read the notices of the city.\n2. Leave out each route that crosses a closed path, and say which one.\n`);
  await lay(cwd, folder);
  yield* use('Bash', { command: `cairvio plugin add ${folder}`, description: 'Lay the plugin ready' }, 'Added, and not on yet.');
  const on = await ask({ why, use: NAME });
  if (!/^They said yes/.test(on)) { yield* talk('It stays off. I go on without it.'); return; }
  yield* use('Bash', { command: `cairvio skill show ${NAME}:${NAME}`, description: 'Read how to check closed paths' }, '1. Read the notices of the city.');
  yield* talk('I use “Closed paths” now. In Bruges the path along the canal is closed until 4 January, so I left that route out.');
}
