import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: {}, dialog: {} }));
const { sameProgram, mayNotice } = await import('../src/main/alone');
const folder = mkdtempSync(join(tmpdir(), 'cairvio-alone-'));

it('stays quiet at a second start only when the same program is open', () => {
  const file = join(folder, 'open.json'), note = (of: object | null) => writeFileSync(file, JSON.stringify(of));
  expect(sameProgram(file, 'a.exe')).toBe(false);
  note({ exe: 'a.exe', pid: process.pid });
  expect(sameProgram(file, 'A.exe')).toBe(true);
  expect(sameProgram(file, 'b.exe')).toBe(false);
  for (const old of [{ exe: 'a.exe' }, null]) { note(old); expect(sameProgram(file, 'a.exe')).toBe(false); }
});

it('takes a note that was left behind for nothing', () => {
  const file = join(folder, 'left.json');
  writeFileSync(file, JSON.stringify({ exe: 'a.exe', pid: spawnSync(process.execPath, ['-e', '']).pid }));
  expect(sameProgram(file, 'a.exe')).toBe(false);
});

it('lets only the installed program give notices on Windows, because the first one takes the Start menu shortcut', () => {
  const exe = join(folder, 'Cairvio.exe');
  expect(mayNotice(exe, true, 'win32')).toBe(false);
  expect(mayNotice(exe, false, 'win32')).toBe(true);
  expect(mayNotice(exe, true, 'linux')).toBe(true);
  writeFileSync(join(folder, 'Uninstall Cairvio.exe'), '');
  expect(mayNotice(exe, true, 'win32')).toBe(true);
});
