import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toFound } from '../src/engine/choices';
import { forPhone, outside } from '../src/engine/owners';
import { Studio } from '../src/engine/studio';
import { faceOf, waitsFor } from '../src/shared/face';
import { shortName } from '../src/shared/short';
import { exportedIn } from '../src/engine/exported';
import { heldSays, useSays } from '../src/shared/using';
import { saysGame } from '../src/shared/exported';
import { pastStart } from '../src/shared/starting';
import type { Drawing, Round, SessionInfo, Start, Version } from '../src/shared/types';
import { behindSaid, heldBack } from '../src/engine/plain-run';

/** What somebody met who made a small app with Cairvio. */

describe('words for a maker', () => {
  const LONG = `cd C:/Users/me/app; F=$(find . /tmp -name house.json 2>/dev/null)\ncat > /tmp/seed.mjs <<'E'\nimport {readFileSync} from 'node:fs'\nE`;
  it('never shows a command that runs behind the talk', () => {
    expect(behindSaid(LONG, 'local_bash')).toBe('A step on this computer');
    expect(behindSaid('cairvio gate --all > x.txt 2>&1', 'local_bash')).toBe('Running the checks');
    expect(behindSaid('make everything', 'local_bash', ['make  everything'])).toBe('A step on this computer');
    expect(behindSaid('Fill the list with plants', 'local_bash')).toBe('Fill the list with plants');
    expect(behindSaid('Look for the cause', 'local_agent')).toBe('Look for the cause');
  });
  it('says what a safety check did without the name of its rule', () => {
    const said = heldBack('Claude Code', '[Sensitive Information Leakage]');
    expect(said).not.toMatch(/Sensitive|\[/);
    expect(said).toContain('If you do want that step, say so in your own words.');
    expect(heldBack('Claude Code', '[X] It would send a key to a website')).toContain('It would send a key to a website.');
  });
});

describe('what is the owner’s', () => {
  it('asks before something goes on their desktop, starts by itself or opens in their browser', () => {
    const p = 'C:\\Users\\me\\apps\\plants';
    for (const c of ['cp app.lnk "$HOME/OneDrive/Desktop/Plants.lnk"', 'powershell -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath(\'Desktop\') + \'\\a.lnk\')"', 'Start-Process "http://localhost:4170"', 'cmd //c start http://localhost:4170', 'schtasks /create /tn plants /tr x', 'cd x && xdg-open http://127.0.0.1:1']) expect([c, outside(c, p)]).toEqual([c, expect.any(String)]);
    for (const c of ['npm run start', 'ls ~/Desktop', 'curl http://localhost:4170', 'npm start && curl http://localhost:1', 'grep -rn Desktop src', 'node scripts/desktop.mjs']) expect([c, outside(c, p)]).toEqual([c, null]);
    // the project itself can stand there
    expect(outside('cd /c/Users/me/Desktop/plants-topic && npm i && rm C:/Users/me/Desktop/plants/x', 'C:\\Users\\me\\Desktop\\plants')).toBeNull();
  });
  it('shows the app as on a phone when they said they use it there', () => {
    const p = mkdtempSync(join(tmpdir(), 'phone-')); mkdirSync(join(p, 'docs'));
    expect(forPhone(p)).toBe(false);
    writeFileSync(join(p, 'docs/PRODUCT.md'), '- **Where do you use it most?** Both\n'); expect(forPhone(p)).toBe(false);
    writeFileSync(join(p, 'docs/PRODUCT.md'), '# x\n- **Where do you use it most?** On a phone\r\n- y\n'); expect(forPhone(p)).toBe(true);
  });
  it('makes a service from outside their choice, with this computer first', () => {
    const small = [{ about: 'Storage', chose: 'A ready-made online storage service keeps the list, so nothing has to be built.' }, { about: 'Icons', chose: 'Drawn by hand.' }];
    const found = toFound({ big: [], small, gone: [] });
    expect(found.big[0]!.ways.map((w) => w.label)).toEqual(['Keep it on this computer', 'Keep it online']);
    expect(found.small.map((x) => x.about)).toEqual(['Icons']);
    expect(toFound({ big: [], small: [{ about: 'Storage', chose: 'A file, without an online service.' }], gone: [] })).toMatchObject({ big: [], small: [{ about: 'Storage' }] });
    expect(toFound({ big: [], small, gone: [] }, true).big).toEqual([]);
  });
});

describe('a drawing', () => {
  const v = (id: string, letter = 'A'): Version => ({ id, letter, name: id, idea: '', stamp: 1 });
  const round = (id: string, versions: Version[], more: Partial<Round> = {}): Round => ({ id, asked: id, three: true, versions, ...more });
  const d = (more: Partial<Drawing>): Drawing => ({ id: 'd', project: '/p', name: 'Song', shape: 'music', at: 0, state: 'ready', rounds: [], notes: [], ...more });

  it('shows the version they picked, and before that the newest', () => {
    const rounds = [round('one', [v('harp'), v('waltz', 'B')]), round('two', [v('drum')])];
    expect(faceOf(d({ rounds }))?.id).toBe('drum');
    expect(faceOf(d({ rounds, picked: 'waltz' }))?.id).toBe('waltz');
    expect(faceOf(d({ rounds, picked: 'gone' }))?.id).toBe('drum');
    expect(faceOf(d({}))).toBeUndefined();
  });
  it('can be used while the others are still being drawn, but not while its own change is', () => {
    const three = round('one', [v('harp')]);
    expect(waitsFor(d({ state: 'drawing', rounds: [three] }), 'harp')).toBe(false);
    const changing = d({ state: 'drawing', rounds: [three, round('two', [], { three: false, from: 'harp' })] });
    expect(waitsFor(changing, 'harp')).toBe(true);
    expect(waitsFor({ ...changing, state: 'ready' }, 'harp')).toBe(false);
  });
  it('stops the others when one is taken, and keeps the pick after a restart', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'studio-'));
    let stopped = false;
    const studio = new Studio(folder, async (w) => { await w.show({ letter: 'A', name: 'Harp', idea: '', html: '<p>a</p>' }); await new Promise<void>((_, no) => w.stop.signal.addEventListener('abort', () => { stopped = true; no(Error('stopped')); })); }, async () => [], () => undefined);
    const id = studio.make('/p', 'post', 'A poster');
    await expect.poll(() => studio.get(id).rounds[0]?.versions.length).toBe(1);
    const { id: version } = studio.get(id).rounds[0]!.versions[0]!;
    await studio.enough(id, version); studio.pick(id, version);
    expect(stopped).toBe(true);
    expect(studio.get(id)).toMatchObject({ state: 'ready', picked: version });
    expect(new Studio(folder, async () => undefined, async () => [], () => undefined).get(id).picked).toBe(version);
  });
  it('has a name that never stops in the middle of a word', () => {
    expect(shortName('A small game about a sad, thirsty monster', 36)).toBe('A small game about a sad, thirsty…');
    expect(shortName('Short', 36)).toBe('Short');
  });
});

it('leaves the start of a project behind once work in it was saved', () => {
  const start = { id: 's', path: '/p' } as Start, talk = (more: object) => ({ id: 't', project: '/p', stages: ['commit'], ...more }) as SessionInfo;
  expect(pastStart([start], [talk({})])[0]!.done).toBe(true);
  for (const x of [talk({ stages: ['build'] }), talk({ project: '/other' }), talk({ first: { start: 's', nth: 1 } })]) expect(pastStart([start], [x])[0]!.done).toBeUndefined();
});

describe('a game that is ready to give away', () => {
  it('is found where the skill for Godot puts it, the newest first', () => {
    const p = mkdtempSync(join(tmpdir(), 'game-'));
    expect(exportedIn(p)).toEqual([]);
    mkdirSync(join(p, 'dist/windows'), { recursive: true }); mkdirSync(join(p, '.git')); mkdirSync(join(p, 'game'));
    for (const f of ['Firefly.exe', 'Firefly.console.exe', 'Firefly.pck']) writeFileSync(join(p, 'dist/windows', f), 'x');
    expect(exportedIn(p).map((g) => g.name)).toEqual(['Firefly']);
    for (const [d, f] of [['linux', 'Firefly.x86_64'], ['linux', 'notes.txt'], ['mac', 'Firefly.zip']] as const) { mkdirSync(join(p, 'dist', d), { recursive: true }); writeFileSync(join(p, 'dist', d, f), 'x'); }
    expect(exportedIn(p).map((g) => g.name).sort()).toEqual(['Firefly', 'Firefly for Linux', 'Firefly for Mac']);
    for (const d of ['linux', 'mac']) rmSync(join(p, 'dist', d), { recursive: true });
    // a game in a part of the repository
    expect(exportedIn(join(p, 'game')).map((g) => g.name)).toEqual(['Firefly']);
  });
  it('has its button in the talk that made it', () => {
    expect(saysGame(['It stands in dist/windows.'])).toBe(true);
    expect(saysGame(['Start Firefly.exe'])).toBe(true);
    expect(saysGame(['It stands in dist\\linux.'])).toBe(true);
    expect(saysGame(['I made the light brighter.'])).toBe(false);
  });
});

it('doesn’t blame a wait for what the app does by itself', () => {
  expect(heldSays({ say: useSays({ do: 'wait' }), sends: true })).toContain('by itself');
  expect(heldSays({ say: useSays({ do: 'press', on: 'Save' }), sends: true })).toContain('held back');
  expect(heldSays({ say: useSays({ do: 'wait' }) })).toBe('');
});
