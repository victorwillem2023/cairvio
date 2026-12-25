import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { askAbout, Deleting, goes } from '../src/engine/deleting';

/** A project with 12 pictures and 12 sounds in git, and what tools made beside it. */
function project() {
  const at = mkdtempSync(join(tmpdir(), 'cairvio deleting '));
  const put = (f: string) => { mkdirSync(dirname(join(at, f)), { recursive: true }); writeFileSync(join(at, f), 'x'); };
  for (let i = 0; i < 12; i++) { put(`art/hero ${i}.png`); put(`art/sound/${i}.wav`); put(`dist/${i}.js`); put(`node_modules/a/${i}.js`); }
  put('README.md'); put('.gitignore');
  writeFileSync(join(at, '.gitignore'), 'dist\nnode_modules\n');
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: at, stdio: 'pipe' });
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  for (let i = 0; i < 15; i++) put(`new/${i}.txt`);
  return at;
}
const at = project();
const many = async (command: string, since = 0) => (await goes(command, at, since)).files.length;

it('counts what a command would take away', async () => {
  for (const [command, n] of [
    ['rm -rf art', 24], ['rm art/*.png', 12], ['rm -f "art/hero 1.png" README.md', 2], ['cd art && rm -r sound', 12], ['rm -r art/{sound,none}', 12],
    ['cd art; rm -r sound', 12], ['bash -c "rm -rf art"', 24], ['sudo rm -rf ./art/', 24], ['git rm -r art', 24], ['git rm "art/*.wav"', 12], ['git clean -fd', 15],
    ['find . -name "*.wav" -delete', 12], ['find art -name "*.png" -exec rm {} \\;', 12], ['find art -name "*.png" -print0 | xargs -0 rm', 12], ['git ls-files art | grep png | xargs rm -f', 24],
    ['Remove-Item -Recurse -Force art', 24], ['Get-ChildItem art -Recurse -Filter *.wav | Remove-Item', 12], ['npx rimraf art', 24], ['if [ -d art ]; then rm -rf art; fi', 24], ['npm test && (cd art && rm *.png)', 12],
    ['del /s /q art', 24],
  ] as const) expect(await many(command), command).toBe(n);
});
it('leaves alone what deletes nothing, or what a tool makes again', async () => {
  for (const command of ['rm -rf dist node_modules', 'rm -rf dist/*', 'echo "rm -rf art"', 'git commit -m "rm -rf art"', '# rm -rf art', 'git rm -r --cached art', 'git clean -nd', 'ls art | head', 'rm -rf "$SOMEWHERE"', 'rm -rf none', 'find art -name "*.png"',
    "cat > notes.md <<'END'\nrm -rf art\nEND"]) expect(await many(command), command).toBe(0);
});
it('never asks about what the agent made itself in its own folder', async () => {
  const long = Date.now() - 60_000;
  expect(await many('rm -rf new', long)).toBe(0);
  // git has these, so they were there
  expect(await many('rm -rf art', long)).toBe(24);
  expect(await many('rm -rf new')).toBe(15);
});
it('sees when a whole table goes', async () => {
  const tables = async (c: string) => (await goes(c, at)).tables;
  expect(await tables('sqlite3 game.db "DELETE FROM scores"')).toEqual(['scores']);
  expect(await tables('psql -c "drop table if exists players"')).toEqual(['players']);
  expect(await tables('sqlite3 game.db "DELETE FROM scores WHERE id = 3"')).toEqual([]);
  expect(await tables('grep -r "drop table players" .')).toEqual([]);
});
it('asks from ten on, and says where they stand', async () => {
  expect(askAbout(await goes('rm README.md', at), at, 'q')).toBeNull();
  const q = askAbout(await goes('rm -r art', at), at, 'q', 'Clean up');
  expect(q).toMatchObject({ kind: 'allow', title: 'May it delete these 24 files?', why: 'Clean up' });
  expect(q!.kind === 'allow' && q!.detail).toMatch(/^art\/ {2}12 files\nart\/sound\/ {2}12 files\nsuch as hero 0\.png/);
});
it('waits for the person before the command runs, once, also for an agent without hooks', async () => {
  let say: 'allow' | 'deny' = 'deny';
  const ask = vi.fn(() => Promise.resolve(say === 'deny' ? { behavior: 'deny' as const, message: 'The person said no.' } : { behavior: 'allow' as const }));
  const d = new Deleting({ cwd: () => at, apart: () => false, id: () => 'q', ask }), signal = new AbortController().signal;
  const hook = (command: string, tool_use_id: string) => d.hook.hooks[0]!({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, tool_use_id, cwd: at, session_id: '', transcript_path: '' }, tool_use_id, { signal });
  expect(await hook('rm -r art', 'a')).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny', permissionDecisionReason: 'The person said no.' } });
  say = 'allow';
  expect(await hook('rm -r art', 'b')).toEqual({});
  expect(ask).toHaveBeenCalledTimes(2);
  const then = vi.fn(async () => ({ behavior: 'allow' as const })), may = d.first(then);
  await may('Bash', { command: 'rm -r art' }, { signal, toolUseID: 'b', requestId: 'b' });
  expect([ask.mock.calls.length, then.mock.calls.length]).toEqual([2, 1]);
  say = 'deny';
  expect(await may('Bash', { command: 'rm -r art' }, { signal, toolUseID: 'c', requestId: 'c' })).toMatchObject({ behavior: 'deny' });
  expect(then).toHaveBeenCalledTimes(1);
  await hook('npm test', 'd');
  expect(ask).toHaveBeenCalledTimes(3);
});
