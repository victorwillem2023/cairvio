import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { setRules } from '../../src/studio-rules.mjs';
import { setStudio } from '../../src/studio.mjs';
import { askPlugins } from '../src/engine/plugins';
import { heldToRules, StudioRules } from '../src/engine/studio-rules';

const root = mkdtempSync(join(tmpdir(), 'cairvio-app-rules-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = () => { const d = join(root, String(n++)); mkdirSync(d); return d; };
const PROGRAM = join(__dirname, '../../bin/cairvio.mjs');

type Given = { options?: Record<string, unknown> };
const given = (offline: boolean, options?: object) => { let got: Given = {}; heldToRules(((p: Given) => { got = p; }) as never, () => offline)({ prompt: 'x', ...(options ? { options } : {}) } as never); return got.options ?? {}; };

describe('what an agent of Claude is given', () => {
  const own = { env: { MINE: '1' }, disallowedTools: ['Bash'], systemPrompt: { type: 'preset', preset: 'claude_code', append: 'Be kind.' } };
  it('is as it was without the rule', () => expect(given(false, own)).toEqual(own));
  it('has no way to put a page on claude.ai with it, and keeps all the rest', () => {
    const o = given(true, own) as unknown as typeof own;
    expect(o.disallowedTools).toEqual(expect.arrayContaining(['Bash', 'Artifact']));
    expect(o.env).toMatchObject({ MINE: '1', CLAUDE_CODE_DISABLE_ARTIFACT: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' });
    expect(o.systemPrompt.append).toMatch(/^Be kind\.\n\nYour studio keeps its projects off claude\.ai/);
  });
  it('keeps the computer’s own settings when it had none of its own', () => expect((given(true).env as NodeJS.ProcessEnv).PATH).toBe(process.env.PATH));
  it('leaves instructions of another kind alone', () => expect(given(true, { systemPrompt: 'Only this.' }).systemPrompt).toBe('Only this.'));
});

describe('the rules of a studio in the window', () => {
  const page = async () => {
    const folder = fresh(), [mine, theirs] = [fresh(), fresh()];
    await setStudio(mine, folder); await setStudio(theirs, folder);
    let changed = 0;
    process.env.CAIRVIO_HOME = mine;
    return { folder, mine, theirs, at: fresh(), rules: new StudioRules(mine, askPlugins(PROGRAM), () => { changed++; }), changed: () => changed };
  };
  it('takes over what somebody else said, before a page goes out', async () => {
    const { theirs, rules, changed } = await page();
    await rules.mayShare();
    expect(changed()).toBe(0);
    setRules(theirs, (r) => ({ ...r, offline: true }));
    await expect(rules.mayShare()).rejects.toThrow('Your studio keeps its projects off claude.ai.');
    expect([rules.offline, changed()]).toEqual([true, 1]);
  });
  it('still holds, and says so, when the folder is gone', async () => {
    const { folder, at, rules } = await page();
    expect(await rules.set(at, { offline: true })).toMatchObject({ offline: true, only: false });
    renameSync(folder, `${folder}-gone`);
    expect(await rules.now(at)).toMatchObject({ there: false, offline: true });
    await expect(rules.mayShare()).rejects.toThrow('off claude.ai');
    await expect(rules.set(at, { offline: false })).rejects.toThrow('can\'t be read now');
  });
  it('chooses plugins one by one, and takes no other words along', async () => {
    const { folder, at, rules } = await page();
    await rules.set(at, { only: true });
    const now = await rules.set(at, { plugin: 'jira', on: true });
    expect(now.plugins.filter((p) => p.chosen).map((p) => p.name)).toEqual(['jira']);
    await expect(rules.set(at, { plugin: '--json', on: true })).rejects.toThrow('no plugin with that name');
    expect(JSON.parse(readFileSync(join(folder, 'cairvio-studio.json'), 'utf8')).rules).toEqual({ offline: false, plugins: { jira: 'cairvio' } });
    expect((await rules.set(at, { only: false })).only).toBe(false);
  });
  it('calls changed() when joining a studio that already has rules', async () => {
    const folder = fresh(), admin = fresh(), member = fresh();
    await setStudio(admin, folder);
    setRules(admin, (r) => ({ ...r, offline: true }));
    let changed = 0;
    const rules = new StudioRules(member, askPlugins(PROGRAM), () => { changed++; });
    expect(rules.offline).toBe(false);
    await setStudio(member, folder);
    await rules.follow();
    expect({ offline: rules.offline, changed }).toEqual({ offline: true, changed: 1 });
    // leaving the studio also notifies open sessions
    await setStudio(member, null);
    await rules.follow();
    expect({ offline: rules.offline, changed }).toEqual({ offline: false, changed: 2 });
  });
});
