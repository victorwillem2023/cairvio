import { mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nearby } from '../src/engine/nearby';

const repo = (at: string, days = 0) => {
  mkdirSync(join(at, '.git', 'logs'), { recursive: true });
  writeFileSync(join(at, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  writeFileSync(join(at, '.git', 'logs', 'HEAD'), '');
  const when = Date.now() / 1000 - days * 86_400;
  utimesSync(join(at, '.git', 'logs', 'HEAD'), when, when);
};
const home = () => mkdtempSync(join(tmpdir(), 'cairvio-near-'));
const names = async (...a: Parameters<typeof nearby>) => (await nearby(...a)).found.map((f) => basename(f.path));

describe('the projects on this computer', () => {
  it('finds folders with git, the one last worked on first', async () => {
    const top = home();
    repo(join(top, 'old'), 40); repo(join(top, 'work', 'app'), 1); repo(join(top, 'a', 'b', 'c', 'deep'), 3);
    mkdirSync(join(top, 'just a folder'));
    expect(await names([{ path: top }])).toEqual(['app', 'deep', 'old']);
  });
  it('leaves out what belongs to programs, copies git made, and what lies inside a project', async () => {
    const top = home();
    for (const p of ['node_modules/x', '.cargo/x', 'AppData/x', 'app', 'app/vendor/part']) repo(join(top, p));
    mkdirSync(join(top, 'copy')); writeFileSync(join(top, 'copy', '.git'), 'gitdir: ../app/.git/worktrees/copy\n');
    mkdirSync(join(top, 'broken', '.git'), { recursive: true });
    expect(await names([{ path: top }])).toEqual(['app']);
  });
  it('looks further when the top folder has git itself, and names a project once', async () => {
    const top = home();
    repo(top); repo(join(top, 'work', 'app'));
    symlinkSync(join(top, 'work'), join(top, 'link'), 'junction');
    expect(await names([{ path: top, top: true }, { path: join(top, 'work') }])).toEqual(['app']);
  });
  it('offers a project that holds one that is open', async () => {
    const top = home();
    repo(join(top, 'mono')); mkdirSync(join(top, 'mono', 'web'));
    expect(await names([{ path: top, top: true }, { path: join(top, 'mono') }])).toEqual(['mono']);
  });
  it('skips what a Mac keeps for itself only in a person’s own folder', async () => {
    const top = home();
    repo(join(top, 'Library', 'x')); repo(join(top, 'code', 'library'), 1); repo(join(top, 'code', 'applications'), 2);
    expect(await names([{ path: top, top: true }])).toEqual(['library', 'applications']);
  });
  it('leaves the folders a Mac asks about alone, unless an opened project lies there', async () => {
    const top = home(), mac = { path: top, top: true, mac: true } as const;
    for (const p of ['Documents/a', 'Music/b', 'code/Music/c']) repo(join(top, p));
    // and it says that it didn't look everywhere
    expect(await nearby([mac])).toMatchObject({ found: [{ name: 'c' }], all: false });
    expect((await names([mac, { path: join(top, 'Documents') }])).sort()).toEqual(['a', 'c']);
  });
  it('skips Windows itself only at the top of a drive', async () => {
    const top = home();
    repo(join(top, 'Windows', 'x')); repo(join(top, 'dev', 'Windows', 'mine'));
    expect(await names([{ path: top, top: true, drive: true }])).toEqual(['mine']);
  });
  it('says so when the time is up, and goes on past a folder that is not there', async () => {
    const top = home();
    repo(join(top, 'app'));
    expect(await nearby([{ path: top }], { patience: 0 })).toMatchObject({ found: [], all: false });
    expect(await nearby([{ path: join(top, 'gone') }, { path: top }])).toMatchObject({ found: [{ name: 'app' }], all: true });
  });
});
