import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { Family } from '../src/engine/apk-family';
import { endAll, isAgent, ofAgents, type Named } from '../src/engine/ending';
import { answers } from '../src/engine/live';
import { Workshop } from '../src/engine/workshop';

const p = (pid: number, parent: number, name: string, command = name, born = 100): Named => ({ pid, parent, born, name, command });

it('knows the servers an agent left running, and leaves all else alone', () => {
  const all = [p(1, 0, 'Cairvio.exe', 'Cairvio.exe', 50), p(2, 1, 'claude.exe'), p(3, 2, 'bash.exe'), p(4, 3, 'node.exe', 'node src/server.ts'),
    // an editor and its helper, a finish that tests a server, and work without a server
    p(6, 2, 'Code.exe'), p(7, 6, 'node.exe'), p(11, 2, 'node.exe', 'node workflow/scripts/session.mjs --finish a'), p(12, 11, 'node.exe'), p(13, 2, 'node.exe', 'npm install'),
    // no agent, an agent of someone else, and one from before Cairvio that names the same number
    p(8, 1, 'godot.exe'), p(9, 8, 'node.exe'), p(20, 0, 'claude.exe'), p(21, 20, 'node.exe'), p(30, 1, 'claude.exe', 'claude', 10), p(31, 30, 'node.exe', 'node', 20)];
  expect(ofAgents(all, 1, new Set([4, 7, 9, 12, 21, 31])).map((k) => k.pid).sort((a, b) => a - b)).toEqual([3, 4]);
  const under = (...line: Named[]) => ofAgents([p(1, 0, 'Cairvio.exe'), ...line], 1, new Set([line.at(-1)!.pid])).map((k) => k.pid).sort((a, b) => a - b);
  expect(under(p(2, 1, 'node.exe', 'node C:\\x\\node_modules\\@openai\\codex\\bin\\codex.js app-server'), p(3, 2, 'codex.exe'), p(4, 3, 'powershell.exe'), p(5, 4, 'node.exe', 'node server.js'))).toEqual([4, 5]);
  // a project can be called after an agent or after Cairvio
  expect(under(p(2, 1, 'claude.exe'), p(3, 2, 'node.exe', 'node "C:\\My Cairvio App\\server.js"'))).toEqual([3]);
  expect(under(p(2, 1, 'claude.exe'), p(3, 2, 'node.exe', 'npm --prefix C:\\work\\cairvio run dev'))).toEqual([3]);
  expect(under(p(2, 1, 'godot.exe', 'godot.exe --path C:\\work\\claude-game'), p(3, 2, 'node.exe'))).toEqual([]);
  expect(under(p(2, 1, 'node.exe', 'node C:\\Users\\claude\\cairvio.mjs session --finish a'), p(3, 2, 'node.exe'))).toEqual([]);
  expect(isAgent({ name: 'node', command: 'node /home/claude/app/server.js' })).toBe(false);
  expect(ofAgents([p(1, 0, 'Cairvio.exe'), p(2, 1, 'agy.exe', 'agy acp'), p(3, 2, 'node.exe')], 1, new Set([3]))).toHaveLength(1);
});

it('leaves a terminal in an editor alone that an app opened', () => {
  const family = new Family(), me = process.pid, far = 4_000_000;
  family.recall([{ pid: far, born: 100 }]);
  const all = [p(me, 0, 'Cairvio.exe', 'x', 50), p(far, me, 'cmd.exe'), p(far + 1, far, 'Code.exe'), p(far + 2, far + 1, 'bash.exe'), p(far + 3, far, 'node.exe')];
  const asked: number[] = [], kill = vi.spyOn(process, 'kill').mockImplementation((pid) => { asked.push(pid); throw Error('gone'); });
  onTestFinished(() => { kill.mockRestore(); });
  endAll(family, () => undefined, () => all, () => new Set());
  expect(asked).toEqual([far + 3]);
});

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
it('stops nothing when it can’t see what runs, and still ends the rest', () => {
  let ended = 0;
  endAll(new Family(), () => { ended += 1; }, () => []);
  expect(ended).toBe(1);
});

it.skipIf(process.platform === 'win32')('closing ends a server that outlived what started it, and nothing starts after that', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'close-'));
  writeFileSync(join(folder, 'server.js'), "require('node:http').createServer((q, r) => r.end('hi')).listen(process.env.PORT, '127.0.0.1')");
  // it begins a group of its own and then what started it ends, as one on Windows whose parent is gone
  writeFileSync(join(folder, 'start.js'), "const c = require('node:child_process').spawn('node', ['server.js'], { detached: true, stdio: 'ignore' }); require('node:fs').writeFileSync('pid', String(c.pid)); c.unref(); setInterval(() => {}, 1000)");
  const shop = new Workshop(() => process.env, 20_000), got = await shop.start('a', folder, { command: 'node start.js' });
  const pid = Number((await import('node:fs')).readFileSync(join(folder, 'pid'), 'utf8'));
  onTestFinished(() => { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } });
  if (!('url' in got)) throw Error(got.why);
  const stranger = spawn('sleep', ['30']);
  onTestFinished(() => { stranger.kill(); });
  await new Promise((r) => setTimeout(r, 500));
  let also = 0;
  shop.quit(() => { also += 1; });
  shop.quit(() => { also += 1; });
  await expect.poll(() => answers(got.url)).toBe(false);
  expect([also, alive(stranger.pid!)]).toEqual([1, true]);
  expect(await shop.start('b', folder, { command: 'node start.js' })).toEqual({ why: expect.any(String) as string });
}, 30_000);
