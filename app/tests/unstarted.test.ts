import { execFile, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { refused } from '../src/engine/starting';
import { calmStarts, TOO_LONG } from '../src/engine/unstarted';

const deep = join(tmpdir(), ...Array.from({ length: 6 }, () => 'x'.repeat(50)));
const failed = (cwd: string) => new Promise<NodeJS.ErrnoException>((ok) => { execFile('git', ['status'], { cwd }, (e) => ok(e as NodeJS.ErrnoException)); });

it('hears a program that couldn’t start once, not again from each of its lines', async () => {
  onTestFinished(calmStarts(true));
  const p = spawn('no-such-program', []), why = new Promise<Error>((ok) => p.once('error', ok));
  // this is what Windows adds; without a listener it would end the test run
  for (const line of [p.stdin, p.stdout, p.stderr]) expect(() => line.emit('error', Error('read ENOTCONN'))).not.toThrow();
  expect((await why).message).toContain('ENOENT');
  const runs = spawn(process.execPath, ['-e', '']);
  expect(runs.stdout.listenerCount('error')).toBe(0);
});

it('says that a path is too long for Windows, and only then', async () => {
  onTestFinished(calmStarts(true));
  const long = await failed(deep);
  expect(long.message).toBe(TOO_LONG);
  expect(refused(long).message).toBe(TOO_LONG);
  expect((await failed(join(mkdtempSync(join(tmpdir(), 'gone-')), 'not-here'))).message).toContain('ENOENT');
});

it('leaves the words as they are on other computers', async () => {
  onTestFinished(calmStarts(false));
  expect((await failed(deep)).message).toContain('ENOENT');
});
