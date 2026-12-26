import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseSync } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { drawn } from '../src/engine/asking';
import { assertProjectDir, assertSafeProjectPath, cleanMessage, createAccessList, createPracticeSafety, isInsideRoot, runSafetyAction, safetyStatus, type PathFs } from '../src/engine/safety-actions';
import { orchestratorOf, projectAt } from '../src/engine/store';
import { handleSafetyActions } from '../src/main/safety-actions';
import { isSafetyAction, pendingSignoffFiles, SAFETY_ACTIONS, safetyOffer } from '../src/shared/safety';
import { ERRANDS, errandsFor } from '../src/shared/skills';

const TEMPLATE = resolve(import.meta.dirname, '../../starter/docs/company/ACCESS.md');
const fresh = (name = 'cairvio-safety-') => mkdtempSync(join(tmpdir(), name));

describe('safety action allowlist and path validation', () => {
  it('accepts only the exact fixed allowlisted actions', () => {
    for (const a of SAFETY_ACTIONS) expect(isSafetyAction(a)).toBe(true);
    for (const bad of ['', 'protect --force', 'signoff; rm -rf /', 'access', 'shell', '__proto__', null, 42, {}]) {
      expect(isSafetyAction(bad), String(bad)).toBe(false);
    }
  });

  it('rejects unknown actions, path traversal, and missing folders', async () => {
    const dir = fresh();
    const runCairvio = vi.fn(async () => ({ ok: true, out: 'ok' }));
    const deps = { runCairvio, accessTemplate: TEMPLATE };

    await expect(runSafetyAction('rm -rf', dir, deps)).rejects.toThrow(/doesn’t know this safety action/);
    await expect(runSafetyAction('protect --local', dir, deps)).rejects.toThrow(/doesn’t know this safety action/);
    await expect(runSafetyAction('protect', '', deps)).rejects.toThrow(/valid project folder/);
    await expect(runSafetyAction('protect', `${dir}/../other`, deps)).rejects.toThrow(/not allowed/);
    await expect(runSafetyAction('protect', `${dir}\0bad`, deps)).rejects.toThrow(/valid project folder/);
    await expect(runSafetyAction('protect', join(dir, 'does-not-exist'), deps)).rejects.toThrow(/could not be found/);
    expect(runCairvio).not.toHaveBeenCalled();
  });

  it('rejects C0 and DEL control characters in project paths', () => {
    const dir = fresh();
    for (const bad of [`${dir}\n`, `${dir}\r`, `${dir}\x03`, `${dir}\t`, `${dir}\x1b`, `${dir}\x7f`, `${dir}\0`]) {
      expect(() => assertProjectDir(bad), JSON.stringify(bad)).toThrow(/valid project folder/);
    }
  });

  it('validates project through known / mayChange in the IPC handler', async () => {
    const dir = fresh();
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const known = vi.fn((p: string) => { if (p !== dir) throw Error('Add this project first.'); return p; });
    const mayChange = vi.fn((p: string) => { if (p !== dir) throw Error('Not allowed.'); return p; });
    handleSafetyActions((name, run) => handlers.set(name, run as (...args: unknown[]) => unknown), {
      program: resolve(import.meta.dirname, '../../bin/cairvio.mjs'),
      demo: false,
      known,
      mayChange,
      terminal: vi.fn(),
      practiceRaw: {},
    });

    expect(() => handlers.get('safety-status')!('/unknown/project')).toThrow(/Add this project first/);
    expect(() => handlers.get('safety-run')!('/unknown/project', 'protect')).toThrow(/Not allowed/);
    expect(() => handlers.get('safety-run')!(dir, 'unknown-action')).toThrow(/doesn’t know this safety action/);
    expect(mayChange).toHaveBeenCalledTimes(1);
  });
});

describe('creating docs/company/ACCESS.md safely', () => {
  it('writes a starter ACCESS.md from Cairvio template and fills project & owner', () => {
    const dir = fresh('my-app-');
    writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ board: { owner: 'victor' } }));

    const res = createAccessList(dir, TEMPLATE);
    expect(res.ok).toBe(true);
    expect(res.message).toMatch(/Created the starter access list/);
    const written = readFileSync(join(dir, 'docs/company/ACCESS.md'), 'utf8');
    expect(written).toContain('@victor');
    expect(written).toContain('Last review: not yet');
    expect(written).not.toContain('{{PROJECT}}');
    expect(written).not.toContain('{{OWNER}}');
  });

  it('refuses to overwrite an existing docs/company/ACCESS.md', () => {
    const dir = fresh();
    const target = join(dir, 'docs/company/ACCESS.md');
    mkdirSync(join(dir, 'docs/company'), { recursive: true });
    writeFileSync(target, '# My real access list\n\nLast review: 2026-12-01\n');

    const res = createAccessList(dir, TEMPLATE);
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/already exists.*nothing was overwritten/);
    expect(readFileSync(target, 'utf8')).toBe('# My real access list\n\nLast review: 2026-12-01\n');
  });

  it('rejects symlinked ancestor folders or escapes outside the project root', () => {
    const dir = fresh();
    const outside = fresh('outside-');
    expect(isInsideRoot(dir, join(dir, 'docs', 'company'))).toBe(true);
    expect(isInsideRoot(dir, outside)).toBe(false);
    expect(isInsideRoot(dir, `${dir}-sibling`)).toBe(false);

    const symlinkDocs: PathFs = {
      realpathSync: (p) => (p === dir ? dir : outside),
      lstatSync: (p) => ({
        isSymbolicLink: () => p === join(dir, 'docs'),
        isDirectory: () => p !== join(dir, 'docs'),
        isFile: () => false,
      }),
    };
    expect(() => assertSafeProjectPath(dir, ['docs', 'company', 'ACCESS.md'], symlinkDocs)).toThrow(/symbolic link/);
    expect(() => createAccessList(dir, TEMPLATE, symlinkDocs)).toThrow(/symbolic link/);

    const escapedCompany: PathFs = {
      realpathSync: (p) => (p === join(dir, 'docs', 'company') ? outside : p),
      lstatSync: (p) => {
        if (p === join(dir, 'docs', 'company', 'ACCESS.md')) throw Object.assign(Error('ENOENT'), { code: 'ENOENT' });
        return { isSymbolicLink: () => false, isDirectory: () => true, isFile: () => false };
      },
    };
    expect(() => assertSafeProjectPath(dir, ['docs', 'company', 'ACCESS.md'], escapedCompany)).toThrow(/outside your project/);

    // Real filesystem symlink check when OS privileges allow creating symlinks.
    const realDir = fresh();
    const realOut = fresh('real-outside-');
    let linked = false;
    try { symlinkSync(realOut, join(realDir, 'docs'), 'junction'); linked = true; } catch { /* sandbox without symlink privilege */ }
    if (linked) {
      expect(() => createAccessList(realDir, TEMPLATE)).toThrow(/symbolic link|outside your project/);
      expect(existsSync(join(realOut, 'company', 'ACCESS.md'))).toBe(false);
    }
  });

  it('handles directories named ACCESS.md or SIGNERS.md without throwing EISDIR', () => {
    const dir = fresh();
    const keyFile = join(dir, 'key.pem');
    mkdirSync(join(dir, 'docs/company/ACCESS.md'), { recursive: true });
    mkdirSync(join(dir, 'docs/company/SIGNERS.md'), { recursive: true });
    writeFileSync(keyFile, 'encrypted-key');
    writeFileSync(`${keyFile}.pub`, 'A'.repeat(48));

    expect(safetyStatus(dir, keyFile)).toEqual({ signersReady: false, accessExists: false });
    expect(createAccessList(dir, TEMPLATE)).toMatchObject({ ok: false });
  });
});

describe('running allowlisted safety actions and reading status', () => {
  it('runs protect, access --done, and sync with exact fixed args and cleans errors', async () => {
    const dir = fresh();
    const calls: [string, string[]][] = [];
    const runCairvio = async (project: string, args: string[]) => {
      calls.push([project, args]);
      if (args[0] === 'sync') return { ok: true, out: 'Synced Cairvio integrations (2 files updated).' };
      if (args[0] === 'access') return { ok: true, out: 'access: last review set to 2026-12-26 in docs/company/ACCESS.md; commit it' };
      return { ok: true, out: 'this computer: a push that deletes or rewrites main is refused (git hook pre-push)' };
    };
    const deps = { runCairvio, accessTemplate: TEMPLATE };

    expect((await runSafetyAction('protect', dir, deps)).ok).toBe(true);
    expect((await runSafetyAction('access-done', dir, deps)).ok).toBe(true);
    expect((await runSafetyAction('sync', dir, deps)).ok).toBe(true);
    expect(calls).toEqual([
      [dir, ['protect']],
      [dir, ['access', '--done']],
      [dir, ['sync']],
    ]);

    expect(cleanMessage('Error: Something broke\n    at foo (file:///a/b.ts:10:2)\nNode.js v24.0.0', 'fallback')).toBe('Something broke');
  });

  it('opens the owner terminal for interactive signoff and signoff --init without bypassing TTY', async () => {
    const dir = fresh();
    const opened: [string, string[]][] = [];
    const runCairvio = vi.fn(async () => ({ ok: true, out: '' }));
    const deps = {
      runCairvio,
      openTerminal: (cwd: string, cmd: string[]) => opened.push([cwd, cmd]),
      cairvioCommand: (args: readonly string[]) => ['node', '/path/cairvio.mjs', ...args],
      accessTemplate: TEMPLATE,
    };

    const init = await runSafetyAction('signoff-init', dir, deps);
    const sign = await runSafetyAction('signoff', dir, deps);
    expect(init).toMatchObject({ ok: true, openedTerminal: true });
    expect(sign).toMatchObject({ ok: true, openedTerminal: true });
    expect(opened).toEqual([
      [dir, ['node', '/path/cairvio.mjs', 'signoff', '--init']],
      [dir, ['node', '/path/cairvio.mjs', 'signoff']],
    ]);
    expect(runCairvio).not.toHaveBeenCalled();
  });

  it('reads signing readiness and access review status from the project', () => {
    const dir = fresh();
    const keyFile = join(dir, 'key.pem');
    expect(safetyStatus(dir, keyFile)).toEqual({ signersReady: false, accessExists: false });

    mkdirSync(join(dir, 'docs/company'), { recursive: true });
    writeFileSync(join(dir, 'docs/company/ACCESS.md'), '# Access\n\nLast review: 2020-01-01\n');
    writeFileSync(join(dir, 'docs/company/SIGNERS.md'), `| Who | Public key | Added | Endorsed by |\n|---|---|---|---|\n| Victor | \`${'A'.repeat(48)}\` | 2026-12-26 | first |\n`);
    writeFileSync(keyFile, 'encrypted-key');
    writeFileSync(`${keyFile}.pub`, 'A'.repeat(48));

    expect(safetyStatus(dir, keyFile)).toEqual({
      signersReady: true,
      accessExists: true,
      accessLastReview: '2020-01-01',
      accessReviewDue: true,
    });

    const today = new Date().toISOString().slice(0, 10);
    writeFileSync(join(dir, 'docs/company/ACCESS.md'), `# Access\n\nLast review: ${today}\n`);
    expect(safetyStatus(dir, keyFile)).toMatchObject({ accessExists: true, accessLastReview: today, accessReviewDue: false });
  });

  it('supports practice mode without touching real files or opening a terminal', () => {
    const dir = fresh();
    const raw: Record<string, string> = { main: 'this computer: no guard\nGitHub: not set.' };
    const terminal = vi.fn();
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    handleSafetyActions((name, run) => handlers.set(name, run as (...args: unknown[]) => unknown), {
      program: resolve(import.meta.dirname, '../../bin/cairvio.mjs'),
      demo: true,
      known: (p) => p,
      mayChange: (p) => p,
      terminal,
      practiceRaw: raw,
    });

    expect(handlers.get('safety-status')!(dir)).toEqual({ signersReady: false, accessExists: false });
    expect(handlers.get('safety-run')!(dir, 'protect')).toMatchObject({ ok: true });
    expect(raw.main).toContain('main is protected already');
    expect(handlers.get('safety-run')!(dir, 'signoff-init')).toMatchObject({ ok: true });
    expect(handlers.get('safety-run')!(dir, 'signoff')).toMatchObject({ ok: true });
    expect(handlers.get('safety-run')!(dir, 'access-create')).toMatchObject({ ok: true });
    expect(handlers.get('safety-run')!(dir, 'access-create')).toMatchObject({ ok: false });
    expect(handlers.get('safety-run')!(dir, 'access-done')).toMatchObject({ ok: true });
    expect(handlers.get('safety-run')!(dir, 'sync')).toMatchObject({ ok: true });
    expect(raw.doctor).toContain('Doctor checks passed.');
    expect(existsSync(join(dir, 'docs/company/ACCESS.md'))).toBe(false);
    expect(terminal).not.toHaveBeenCalled();

    const p = createPracticeSafety({});
    expect(() => p.run('bogus')).toThrow(/doesn’t know this safety action/);
  });
});

describe('Safety card offers and data-by-hand enforcement', () => {
  it('offers the right owner buttons and confirmation details for each Safety card', () => {
    expect(safetyOffer('main', drawn('main', 'this computer: the guard is in place\nGitHub: not set.'), null).buttons.map((b) => b.action)).toEqual(['protect']);
    expect(safetyOffer('main', drawn('main', 'this computer: the guard is in place\nGitHub: main is protected already'), null).buttons).toEqual([]);

    const unsignedRaw = 'sensitive.paths (1): src/pay/ (2 files)\nThis change touches 2: src/pay/charge.ts, src/pay/refund.ts\nThis version is not signed: the owner runs cairvio signoff in their own terminal.';
    expect(pendingSignoffFiles(unsignedRaw)).toEqual(['src/pay/charge.ts', 'src/pay/refund.ts']);
    const signOffer = safetyOffer('signoff', drawn('signoff', unsignedRaw), { signersReady: false, accessExists: false });
    expect(signOffer.buttons.map((b) => b.action)).toEqual(['signoff-init', 'signoff']);
    expect(signOffer.buttons[1]!.confirm?.files).toEqual(['src/pay/charge.ts', 'src/pay/refund.ts']);
    expect(drawn('signoff', unsignedRaw).blocks[0]).toMatchObject({ rows: [{ tone: 'warn', note: 'src/pay/charge.ts, src/pay/refund.ts' }] });

    const missingAccess = drawn('access', 'access: docs/company/ACCESS.md is missing: list who should have access there first');
    expect(safetyOffer('access', missingAccess, { signersReady: true, accessExists: false }).buttons.map((b) => b.action)).toEqual(['access-create']);
    expect(safetyOffer('access', drawn('access', '# Access review'), { signersReady: true, accessExists: true, accessLastReview: '2026-01-01', accessReviewDue: true }).buttons.map((b) => b.action)).toEqual(['access-done']);

    const drifted = drawn('doctor', 'Cairvio doctor (6.11.0)\nsync --check failed:\n  - .cairvio/glue.json is out of date with cairvio.json');
    expect(safetyOffer('doctor', drifted, null).buttons.map((b) => b.action)).toEqual(['sync']);
    expect(drifted.blocks[0]).toMatchObject({ rows: [{ tone: 'warn' }] });
    expect(safetyOffer('doctor', drawn('doctor', 'Cairvio doctor (6.11.0)\nDoctor checks passed.'), null).buttons).toEqual([]);
  });

  it('marks every owner action button in SafetyActions.tsx with data-by-hand', () => {
    const src = readFileSync(join(import.meta.dirname, '../src/renderer/SafetyActions.tsx'), 'utf8');
    const { program } = parseSync('SafetyActions.tsx', src);
    type Node = { type: string; [key: string]: unknown };
    type Tag = Node & { openingElement: { name: { name?: string }; attributes: { name?: { name: string } }[] } };
    const buttons: boolean[] = [];
    const visit = (n: Node) => {
      if (n.type === 'JSXElement' && (n as Tag).openingElement.name.name === 'button') {
        buttons.push((n as Tag).openingElement.attributes.some((a) => a.name?.name === 'data-by-hand'));
      }
      Object.values(n).flat().filter((v): v is Node => typeof (v as Node | null)?.type === 'string').forEach(visit);
    };
    visit(program as unknown as Node);
    expect(buttons.length).toBeGreaterThanOrEqual(3);
    expect(buttons.every(Boolean)).toBe(true);
    expect(readFileSync(join(import.meta.dirname, '../src/renderer/Goes.tsx'), 'utf8')).toContain('<SafetyActions');
  });
});

describe('Orca-only schedule errand guard in Search', () => {
  it('hides schedule when the project does not use Orca and shows it when orchestrator is orca', () => {
    const isSchedule = (e: { text: string }) => e.text.includes('cairvio schedule');
    expect(ERRANDS.some(isSchedule)).toBe(true);
    expect(errandsFor().some(isSchedule)).toBe(false);
    expect(errandsFor({}).some(isSchedule)).toBe(false);
    expect(errandsFor({ orchestrator: 'other' }).some(isSchedule)).toBe(false);
    expect(errandsFor({ orchestrator: 'orca' }).some(isSchedule)).toBe(true);
    expect(errandsFor({ orchestrator: 'Orca' }).some(isSchedule)).toBe(true);
    expect(readFileSync(join(import.meta.dirname, '../src/renderer/Find.tsx'), 'utf8')).toContain('errandsFor(project)');
  });

  it('reads orchestrator from cairvio.json or legacy sessions.json into Project', () => {
    const plain = fresh();
    expect(orchestratorOf(plain)).toBeUndefined();
    expect(projectAt(plain).orchestrator).toBeUndefined();

    const orcaDir = fresh();
    writeFileSync(join(orcaDir, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, session: { orchestrator: 'orca' } }));
    expect(orchestratorOf(orcaDir)).toBe('orca');
    expect(projectAt(orcaDir).orchestrator).toBe('orca');

    const legacy = fresh();
    mkdirSync(join(legacy, 'workflow/config'), { recursive: true });
    writeFileSync(join(legacy, 'workflow/config/sessions.json'), JSON.stringify({ session: { orchestrator: 'Orca' } }));
    expect(orchestratorOf(legacy)).toBe('orca');
  });
});
