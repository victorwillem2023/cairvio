import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { antigravity, findAntigravity, signedIn, stopsHere, wholeIn } from '../src/engine/antigravity';
// @ts-expect-error the kit's own files have no types here
import { expectedHooks } from '../../src/integrations/antigravity.mjs';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
type Doc = { 'stop-points': { enabled?: boolean; PreInvocation: unknown[]; PreToolUse: { matcher: string; hooks: unknown[] }[] } };
const project = (change: (d: Doc) => void = () => undefined) => {
  const dir = temp();
  const doc = structuredClone((expectedHooks as () => Doc)());
  change(doc);
  mkdirSync(join(dir, '.agents'));
  writeFileSync(join(dir, '.agents', 'hooks.json'), JSON.stringify(doc));
  return dir;
};
/** A made-up agy, which only ends the way the real one says it does. */
const ends = (code: number) => ({ command: process.execPath, args: ['-e', `process.exit(process.argv.slice(1).join(' ') === 'login --status' ? ${code} : 9)`, '--'] });

describe('Antigravity on this computer', () => {
  it('finds it in the path, and else where its installer puts it', () => {
    const [path, local] = [temp(), temp()];
    expect(findAntigravity({ Path: path, LOCALAPPDATA: local }, true)).toBeNull();
    mkdirSync(join(local, 'agy', 'bin'), { recursive: true });
    const installed = join(local, 'agy', 'bin', 'agy.exe');
    writeFileSync(installed, '');
    expect(findAntigravity({ Path: path, LOCALAPPDATA: local }, true)).toEqual({ command: installed, args: [] });
    writeFileSync(join(path, 'agy.exe'), '');
    expect(findAntigravity({ Path: path, LOCALAPPDATA: local }, true)?.command).toBe(join(path, 'agy.exe'));
    // elsewhere a path is split at ":", which a folder on Windows has in it
    if (process.platform === 'win32') return;
    writeFileSync(join(path, 'agy'), '');
    chmodSync(join(path, 'agy'), 0o755);
    expect(findAntigravity({ PATH: path }, false)?.command).toBe(join(path, 'agy'));
  });

  it('knows signed in, signed out, and a version that does not say', async () => {
    expect(await signedIn(ends(0))).toBe(true);
    expect(await signedIn(ends(1))).toBe(false);
    expect(await signedIn(ends(2))).toBeNull();
    expect(await signedIn({ command: join(temp(), 'gone'), args: [] })).toBeNull();
  });
});

const wholeProject = (change: (d: Doc) => void) => wholeIn(join(project(change), '.agents', 'hooks.json'));

describe('whether work may start in Antigravity', () => {
  it('counts only stop points that are whole', () => {
    expect(stopsHere(project(), temp())).toBe(true);
    expect(stopsHere(temp(), temp())).toBe(false);
    expect(wholeProject((d) => { d['stop-points'].enabled = false; })).toBe(false);
    expect(wholeProject((d) => { d['stop-points'].PreInvocation = []; })).toBe(false);
    expect(wholeProject((d) => { d['stop-points'].PreToolUse.pop(); })).toBe(false);
    expect(wholeProject((d) => { d['stop-points'].PreToolUse[1]!.matcher = 'write_to_file|replace_file_content'; })).toBe(false);
    // a hook that only fails is passed over, so one that can't say no itself holds nothing
    expect(wholeIn(join(project((d) => { d['stop-points'].PreToolUse[0]!.hooks = [{ type: 'command', command: 'cairvio stop-points --agy-tool' }]; }), '.agents', 'hooks.json'))).toBe(false);
  });

  it('stops a guarded project without them, and a person who is not signed in', async () => {
    // a home of its own: this computer can have the stop points for everything
    const agent = (code: number, guarded: boolean, env = {}) => antigravity(() => ends(code), () => guarded, env, temp()).blocked!;
    expect(await agent(0, true)(temp())).toBe('hooks');
    expect(await agent(0, true)(project())).toBeNull();
    expect(await agent(0, false)(temp())).toBeNull();
    expect(await agent(1, true)(project())).toBe('authentication_failed');
    expect(await agent(1, true, { GEMINI_API_KEY: 'x' })(project())).toBeNull();
    expect(await agent(2, true)(project())).toBeNull();
  });

  it('wires auto, ask, and read-only modes to Antigravity ACP modes', () => {
    expect(antigravity(() => ends(0)).modes).toEqual({ ask: 'default', auto: 'auto', read: 'plan' });
  });
});
