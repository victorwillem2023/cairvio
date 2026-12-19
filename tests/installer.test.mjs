// The installer's own helpers, one by one (seconds, not the minutes of scripts/selftest.mjs): writing JSON back without
// reflowing it, the record and the choices, the kit's marked parts of CLAUDE.md, and moving doc paths. npm run test:quick
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { formatJson, gitignoreAdditions, rewriteJson } from '../install-config.mjs';
import { detectLang, detectProject, inList, readChoices, recorded, recordLines, repoFromRemote } from '../install-choices.mjs';
import { mergeKitBlocks, rewriteChangedRules, unmarkInstalled } from '../install-docs.mjs';
import { movePaths, movePathsBack, oldPaths } from '../doc-layout.mjs';
import { due, older, STEPS } from '../migrations/index.mjs';
import { moveKitPaths, moveKitPathsBack, oldKitPaths } from '../kit-layout.mjs';
import { moveToWorkflowFolder } from '../migrations/3.0.0-workflow-folder.mjs';
import { changesSince } from '../install-report.mjs';

const kit = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const folder = (files = {}) => {
  const d = mkdtempSync(join(tmpdir(), 'kit-unit-'));
  for (const [f, t] of Object.entries(files)) { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), t); }
  return d;
};

describe('JSON written back', () => {
  it('unchanged, it is the same text, whatever its layout', () => {
    const text = '{\n  "a": [1, 2],\n  "b": { "c": true },\n    "odd":   "spacing"\n}\n';
    const odd = '{\n  "a": [1, 2],\n  "b": { "c": true },\n  "odd":   "spacing"\n}\n';
    assert.equal(rewriteJson(odd, JSON.parse(odd)), odd, 'its own spacing too');
    assert.equal(rewriteJson(odd, { ...JSON.parse(odd), a: [1, 2, 3] }), odd.replace('[1, 2]', '[1, 2, 3]'), 'and when another key changed');
    assert.ok(text);
  });
  it('a list that grew at its end keeps its layout: one line stays one line, a list of lines gets a line', () => {
    const one = '{\n  "types": ["ui", "bug"]\n}\n';
    assert.equal(rewriteJson(one, { types: ['ui', 'bug', 'spike'] }), '{\n  "types": ["ui", "bug", "spike"]\n}\n');
    const lines = '{\n  "checks": [\n    { "name": "a" },\n    { "name": "b" }\n  ]\n}\n';
    assert.equal(rewriteJson(lines, { checks: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] }), '{\n  "checks": [\n    { "name": "a" },\n    { "name": "b" },\n    { "name": "c" }\n  ]\n}\n');
  });
  it('a nested object keeps the text of the keys that did not change', () => {
    const text = '{\n  "board": {\n    "labels": { "areas": ["x"] },\n    "types": ["ui"]\n  }\n}\n';
    const out = rewriteJson(text, { board: { labels: { areas: ['x'] }, types: ['ui', 'spike'] } });
    assert.match(out, /"labels": \{ "areas": \["x"\] \}/);
    assert.match(out, /"types": \["ui", "spike"\]/);
  });
  it('a new key is laid out like the kit\'s own config, and text that is not JSON is laid out anew', () => {
    assert.equal(formatJson({ a: [1, 2] }), '{\n  "a": [1, 2]\n}');
    assert.equal(rewriteJson('not json', { a: 1 }), '{\n  "a": 1\n}\n');
  });
});

describe('the record and the choices', () => {
  it('the record has every choice and no path of this computer', () => {
    const lines = recordLines({ version: '2.10.0', kitRepo: 'https://x/kit.git', lang: 'go', project: 'Trail', repo: 'o/trail', prefix: 'trail', modules: ['map'], stages: [], skip: [], lean: false, parts: [], sections: ['map'] });
    const mark = lines.join('\n');
    for (const [k, v] of [['version', '2.10.0'], ['ref', 'v2.10.0'], ['lang', 'go'], ['project', 'Trail'], ['repo', 'o/trail'], ['prefix', 'trail']]) assert.equal(recorded(mark, k), v);
    assert.doesNotMatch(mark, /^kit=/m);
  });
  it('reads a GitHub remote in its https and ssh forms', () => {
    assert.equal(repoFromRemote('https://github.com/o/my-app.git'), 'o/my-app');
    assert.equal(repoFromRemote('git@github.com:o/my-app.git'), 'o/my-app');
    assert.equal(repoFromRemote('https://gitlab.com/o/my-app.git'), null);
  });
  it('finds the language and the name from the project', () => {
    const d = folder({ 'pyproject.toml': '[project]\nname = "trail-tools"\n' });
    assert.equal(detectLang(d), 'python');
    assert.equal(detectProject(d), 'Trail Tools');
    rmSync(d, { recursive: true, force: true });
  });
  it('a project with the record is updated by a plain run, and a flag changes only its own choice', () => {
    const d = folder({ 'workflow/record': 'version=2.9.11\nlang=go\nproject=Trail\nrepo=o/trail\nprefix=tr\nmodules=map\nlean=1\nparts=retro\n' });
    const plain = readChoices([d], kit);
    assert.equal(plain.update, true);
    assert.deepEqual([plain.lang, plain.project, plain.repo, plain.prefix, plain.lean, plain.modules.join(), plain.parts.join()], ['go', 'Trail', 'o/trail', 'tr', true, 'map,ui,security,testing,dev', 'retro']);
    const renamed = readChoices([d, '--project', 'Trail Two'], kit);
    assert.deepEqual([renamed.project, renamed.lang, renamed.repo], ['Trail Two', 'go', 'o/trail']);
    assert.equal(readChoices([d, '--force'], kit).update, false, '--force replaces the machinery');
    assert.equal(readChoices([d, '--force'], kit).lang, 'go', 'and still keeps the choices');
    rmSync(d, { recursive: true, force: true });
  });
  it('without a repo it says so, and --take and --skip take folders', () => {
    const d = folder();
    assert.equal(readChoices([d], kit).error, 'repo');
    assert.ok(inList(['workflow/tools/**'], 'workflow/tools/gate.mjs'));
    assert.ok(inList(['all'], 'anything'));
    assert.ok(!inList(['tools/'], 'scripts/x.mjs'));
    rmSync(d, { recursive: true, force: true });
  });
});

describe('the kit\'s parts of CLAUDE.md', () => {
  const fill = (t) => t.replace(/\{\{(\w+)\}\}/g, 'X');
  it('an existing CLAUDE.md keeps its own text and gets the kit\'s parts it lacks at its end', () => {
    const d = folder({ 'CLAUDE.md': '# Mine\n\nOur notes.\n', 'workflow/config.json': '{ "budget": { "CLAUDE.md": 100 } }\n' });
    const added = mergeKitBlocks({ target: d, kit, fill });
    const text = readFileSync(join(d, 'CLAUDE.md'), 'utf8');
    assert.ok(text.startsWith('# Mine\n\nOur notes.\n'));
    assert.ok(added.length >= 5 && text.includes('<!-- kit:how-we-work -->'));
    assert.ok(JSON.parse(readFileSync(join(d, 'workflow/config.json'), 'utf8')).budget['CLAUDE.md'] >= Buffer.byteLength(text), 'the budget fits');
    assert.deepEqual(mergeKitBlocks({ target: d, kit, fill }), [], 'a second time adds nothing');
    rmSync(d, { recursive: true, force: true });
  });
  it('an update replaces a kit part only when it is what the project\'s kit version wrote', () => {
    const tags = spawnSync('git', ['tag', '-l', 'v2.9.11'], { cwd: kit, encoding: 'utf8' }).stdout.trim();
    if (!tags) return; // a copy of the kit without its tags: nothing to compare with (the installer says so)
    const old = fill(spawnSync('git', ['show', 'v2.9.11:starter/CLAUDE.md'], { cwd: kit, encoding: 'utf8' }).stdout);
    const changed = old.replace(/^## Writing style.*$/m, (h) => `${h}\n- Our own line.`);
    const d = folder({ 'CLAUDE.md': changed, 'workflow/record': 'version=2.9.11\n' });
    rewriteChangedRules({ target: d, kit, fill });
    const text = readFileSync(join(d, 'CLAUDE.md'), 'utf8');
    assert.ok(text.includes('<!-- kit:how-we-work -->'), 'an untouched part is the kit\'s now');
    assert.ok(text.includes('- Our own line.') && !text.includes('<!-- kit:writing-style -->'), 'a changed part stays the project\'s');
    rmSync(d, { recursive: true, force: true });
  });
});

describe('profiles', () => {
  it("the library's guides: no profile takes one; the record, --with or a guide the project has already does", () => {
    const d = folder();
    const p = (...a) => readChoices([d, '--repo', 'o/x', ...a], kit);
    assert.ok(!['mesh', 'ads', 'a2a'].some((n) => p().parts.includes(n)), 'product takes none');
    assert.deepEqual([p('--with', 'ads').library, p('--with', 'ads').parts.includes('ads')], [['ads'], true]);
    assert.ok(p('--lean', '--with', 'mesh').parts.includes('mesh'), 'a lean project too');
    mkdirSync(join(d, 'docs', 'run'), { recursive: true });
    writeFileSync(join(d, 'docs', 'run', 'MESH.md'), '# mesh\n');
    assert.deepEqual(p().library, ['mesh'], 'a project that has the guide keeps it on an update');
    assert.deepEqual(recordLines({ version: '3.1.1', lang: 'ts', project: 'X', repo: 'o/x', prefix: 'x', modules: [], stages: [], skip: [], lean: false, parts: [], sections: [], library: ['mesh'] }).filter((l) => l.startsWith('library=')), ['library=mesh']);
    rmSync(d, { recursive: true, force: true });
  });
  it('a profile is a starting point: --with and --without adjust it, the record keeps it, another profile starts from its own', () => {
    const d = folder();
    const p = (...a) => readChoices([d, '--repo', 'o/x', ...a], kit);
    assert.deepEqual([p().profile, p().lean, p().parts.length > 5], ['product', false, true], 'a new project: product');
    assert.deepEqual([p('--lean').profile, p('--lean').parts], ['solo', []], '--lean is solo');
    assert.equal(p('--profile', 'minimal').gateOnly, true);
    assert.equal(p('--profile', 'team').team, true);
    assert.ok(!p('--without', 'market,ui').parts.includes('market') && !p('--without', 'market,ui').modules.includes('ui'));
    assert.match(p('--profile', 'huge').error, /Unknown profile "huge"/);
    mkdirSync(join(d, 'workflow'), { recursive: true });
    writeFileSync(join(d, 'workflow/record'), 'version=2.10.0\nrepo=o/x\nprofile=product\nwithout=market\nmodules=ui,map\n');
    assert.deepEqual([p().profile, p().parts.includes('market'), p().modules], ['product', false, ['ui', 'map']], 'the record keeps what was left out');
    assert.deepEqual([p('--with', 'market').parts.includes('market')], [true], '--with brings it back');
    assert.deepEqual([p('--profile', 'solo').parts, p('--profile', 'solo').modules, p('--profile', 'solo').profileChanged], [[], ['ui', 'security', 'testing', 'dev'], true], 'solo starts from its own: the day-one modules, no later-stage part');
    writeFileSync(join(d, 'workflow/record'), 'version=2.9.11\nrepo=o/x\nlean=1\nparts=shape,retro\n');
    assert.deepEqual([p().profile, p().parts], ['solo', ['retro']], 'a lean project from before profiles is solo, its parts kept (a day-one one is no part now)');
    writeFileSync(join(d, 'workflow/record'), 'version=4.101.0\nrepo=o/x\nprofile=solo\nmodules=\nparts=\n');
    assert.deepEqual(p().modules, ['ui', 'security', 'testing', 'dev'], 'a solo project from before 4.102.0 gets the day-one modules once');
    writeFileSync(join(d, 'workflow/record'), 'version=4.102.0\nrepo=o/x\nprofile=solo\nmodules=\nparts=\n');
    assert.deepEqual(p().modules, [], 'after that, an empty list is its own choice');
    assert.match(p('--without', 'arch').error, /needed from day one/, 'what is needed from day one cannot be left out');
    assert.equal(p('--with', 'anatomy').error, undefined, 'and asking for it is fine');
    rmSync(d, { recursive: true, force: true });
  });
  it('prunes untouched guides moved to the library on update, keeps edited ones, and adapts package repos', () => {
    const d = folder({
      'workflow/config/project.json': '{ "project": { "surfaces": ["package"] } }\n',
    });
    const pkgChoices = readChoices([d, '--repo', 'o/engine', '--profile', 'solo'], kit);
    assert.equal(pkgChoices.isPackage, true);
    assert.ok(!pkgChoices.modules.includes('ui'), 'package-only repos skip ui module by default');
    spawnSync('git', ['init', '-q'], { cwd: d });
    const inst = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--repo', 'o/engine', '--profile', 'solo'], { encoding: 'utf8' });
    assert.equal(inst.status, 0, inst.stderr + inst.stdout);
    assert.ok(existsSync(join(d, 'workflow/tools/release.mjs')), 'package repo gets release tool');
    assert.ok(!existsSync(join(d, 'workflow/tools/speed.mjs')), 'package repo skips web-only tools');
    assert.ok(!existsSync(join(d, 'workflow/guides/DATA.md')), 'library guides are not installed by default');
    assert.ok(existsSync(join(d, 'workflow/guides/WORKFLOW.md')), 'core guides stay installed');
    assert.ok(!existsSync(join(d, 'docs/company/COSTS.md')), 'launch company docs stay out of solo');
    const pkg = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
    assert.ok(pkg.scripts.release, 'package repo gets release script');
    assert.equal(pkg.scripts.access, undefined, 'solo omits launch scripts');
    assert.ok(pkg.scripts.arch && pkg.scripts.anatomy, 'solo keeps arch and anatomy from day one');
    // Simulate an older kit having installed two guides (one untouched, one edited) + a retired script, then updating
    const dataText = readFileSync(join(kit, 'payload/workflow/guides/DATA.md'), 'utf8');
    writeFileSync(join(d, 'workflow/guides/DATA.md'), dataText);
    writeFileSync(join(d, 'workflow/guides/TOKENS.md'), '# My custom token notes\n');
    const recPath = join(d, 'workflow/record');
    const sha1 = (t) => spawnSync(process.execPath, ['-e', 'import("node:crypto").then(c => process.stdout.write(c.createHash("sha1").update(process.argv[1]).digest("hex").slice(0,16)))', t.replace(/\r\n/g, '\n')], { encoding: 'utf8' }).stdout;
    writeFileSync(recPath, readFileSync(recPath, 'utf8') + `sha ${sha1(dataText)} workflow/guides/DATA.md\nsha 0000000000000000 workflow/guides/TOKENS.md\n`);
    pkg.scripts.access = 'node workflow/tools/access.mjs';
    writeFileSync(join(d, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
    const upd = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--update'], { encoding: 'utf8' });
    assert.equal(upd.status, 0, upd.stderr + upd.stdout);
    assert.ok(!existsSync(join(d, 'workflow/guides/DATA.md')), 'untouched guide moved to library is removed on update');
    assert.ok(existsSync(join(d, 'workflow/guides/TOKENS.md')), 'edited guide is kept on update');
    assert.equal(JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).scripts.access, undefined, 'untouched absent kit script is removed on update');
    const chk = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--check'], { encoding: 'utf8' });
    assert.match(chk.stdout, /differs\s+workflow\/guides\/TOKENS\.md/, 'only the intentionally edited guide differs');
    assert.match(chk.stdout, /1 machinery files differ/, 'all other machinery files converged on the first update');
    const withTesting = readChoices([d, '--repo', 'o/engine', '--modules', 'none', '--with', 'testing'], kit);
    assert.ok(withTesting.modules.includes('testing'), '--with testing selects the testing module without colliding with library guides');
    rmSync(d, { recursive: true, force: true });
  });
  it('minimal installs only gate and check tools, not board or ops tools', () => {
    const d = folder();
    spawnSync('git', ['init', '-q'], { cwd: d });
    const inst = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--repo', 'o/min', '--profile', 'minimal'], { encoding: 'utf8' });
    assert.equal(inst.status, 0, inst.stderr + inst.stdout);
    assert.ok(existsSync(join(d, 'workflow/tools/gate.mjs')));
    assert.ok(existsSync(join(d, 'workflow/tools/doctor.mjs')));
    assert.ok(existsSync(join(d, 'workflow/tools/usage.mjs')));
    assert.ok(!existsSync(join(d, 'workflow/tools/board.mjs')), 'minimal skips board tool');
    assert.ok(!existsSync(join(d, 'workflow/tools/access.mjs')), 'minimal skips ops tools');
    rmSync(d, { recursive: true, force: true });
  });
});

describe('uninstall', () => {
  it('takes out the kit\'s files as it wrote them, its parts of CLAUDE.md and its scripts, and keeps what the project changed or wrote', () => {
    const d = folder({ 'CLAUDE.md': '# Mine\n\nOur notes.\n', 'package.json': '{ "name": "x", "scripts": { "dev": "vite" } }\n' });
    spawnSync('git', ['init', '-q'], { cwd: d });
    const installed = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--repo', 'o/x'], { encoding: 'utf8' });
    assert.equal(installed.status, 0, installed.stderr);
    assert.ok(existsSync(join(d, 'GEMINI.md')) && existsSync(join(d, '.agents', 'skills.json')) && existsSync(join(d, '.agents', 'hooks.json')), 'install writes Antigravity harness files');
    const dispatcher = join(d, '.agents/skills/ai-workflow/SKILL.md');
    const agents = join(d, 'AGENTS.md');
    assert.ok(!existsSync(dispatcher) && !existsSync(agents));
    const cfg = join(d, 'workflow/config/project.json');
    const project = JSON.parse(readFileSync(cfg, 'utf8'));
    project.harness = { opencode: false, gemini: false, codex: true };
    writeFileSync(cfg, JSON.stringify(project));
    const run = (...args) => spawnSync(process.execPath, ['workflow/tools/harness.mjs', ...args], { cwd: d, encoding: 'utf8' });
    assert.equal(run('--check').status, 1);
    assert.ok(!existsSync(dispatcher) && !existsSync(agents));
    const generated = run();
    assert.equal(generated.status, 0, generated.stderr);
    assert.match(readFileSync(agents, 'utf8'), /CLAUDE.md/);
    const native = join(d, '.agents/skills/build/SKILL.md');
    assert.match(readFileSync(native, 'utf8'), /\.claude\/skills\/build/);
    const reviewer = join(d, '.codex/agents/workflow-plan.toml');
    assert.match(readFileSync(reviewer, 'utf8'), /read-only/);
    const manifest = join(d, '.codex/hooks.json');
    const config = JSON.parse(readFileSync(manifest, 'utf8'));
    writeFileSync(manifest, '{invalid');
    const invalid = run();
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /could not configure .codex\/hooks.json/);
    assert.equal(readFileSync(manifest, 'utf8'), '{invalid');
    writeFileSync(manifest, JSON.stringify(config));
    assert.match(readFileSync(dispatcher, 'utf8'), /ai-workflow-kit [a-f0-9]{64}/);
    const hook = (session_id, event) => spawnSync(config.hooks.PreToolUse[0].hooks[0].command, {
      shell: true, cwd: join(d, 'workflow'), encoding: 'utf8',
      input: JSON.stringify({ cwd: d, session_id, ...event }),
    });
    const commit = { tool_name: 'Bash', tool_input: { command: 'git commit -m test' } };
    const prompt = text => hook('one', { hook_event_name: 'UserPromptSubmit', prompt: text });
    assert.equal(prompt('$build commit').status, 0);
    assert.equal(hook('one', commit).status, 2);
    assert.equal(prompt('commit').status, 0);
    assert.equal(hook('one', commit).status, 0);
    assert.equal(hook('two', commit).status, 2);
    assert.equal(hook('one', { tool_name: 'Bash', tool_input: { command: 'git push' } }).status, 2);
    assert.equal(prompt('wait').status, 0);
    assert.equal(hook('one', commit).status, 2);
    const patch = command => hook('one', { tool_name: 'apply_patch', tool_input: { command } });
    assert.equal(patch('*** Add File: docs/note.md').status, 0);
    assert.equal(patch('*** Update File: docs/note.md\n *** Move to: workflow/levels.json').status, 2);
    config.hooks.PreToolUse.push({ matcher: 'Custom', hooks: [] });
    writeFileSync(manifest, JSON.stringify(config));
    const original = readFileSync(dispatcher, 'utf8');
    assert.match(original, /name: ai-workflow/);
    assert.equal(run('--check').status, 0);
    writeFileSync(agents, 'My instructions');
    writeFileSync(dispatcher, 'My skill');
    assert.equal(run().status, 1);
    assert.equal(readFileSync(dispatcher, 'utf8'), 'My skill');
    writeFileSync(dispatcher, original);
    // a project-owned hook in .agents/hooks.json survives --uninstall while stop-points is removed
    const hooksFile = join(d, '.agents', 'hooks.json');
    const hooksJson = JSON.parse(readFileSync(hooksFile, 'utf8'));
    hooksJson['my-hook'] = { PostToolUse: [] };
    writeFileSync(hooksFile, `${JSON.stringify(hooksJson, null, 2)}\n`);
    writeFileSync(join(d, 'workflow', 'tools', 'README.md'), 'changed by the project\n');
    const said = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--uninstall'], { encoding: 'utf8' }).stdout;
    assert.ok(!existsSync(dispatcher) && !existsSync(native) && !existsSync(reviewer));
    assert.deepEqual(JSON.parse(readFileSync(manifest, 'utf8')).hooks, { PreToolUse: [{ matcher: 'Custom', hooks: [] }] });
    assert.equal(readFileSync(agents, 'utf8'), 'My instructions');
    assert.match(said, /The kit is out of/);
    assert.equal(readFileSync(join(d, 'CLAUDE.md'), 'utf8').trim(), '# Mine\n\nOur notes.');
    assert.deepEqual(JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).scripts, { dev: 'vite' });
    assert.ok(existsSync(join(d, 'workflow', 'tools', 'README.md')) && !existsSync(join(d, 'workflow', 'tools', 'gate.mjs')), 'the changed one stays, the rest goes');
    assert.ok(!existsSync(join(d, 'workflow/record')) && !existsSync(join(d, '.claude', 'skills')));
    assert.ok(!existsSync(join(d, '.agents', 'skills.json')), 'generated Antigravity skills.json removed when empty');
    assert.deepEqual(JSON.parse(readFileSync(hooksFile, 'utf8')), { 'my-hook': { PostToolUse: [] } }, 'only stop-points removed from hooks.json');
    assert.ok(existsSync(join(d, 'GEMINI.md')) && /GEMINI\.md/.test(said), 'GEMINI.md stays as the project\'s own and is named');
    assert.match(said, /kept, because you changed them[\s\S]*workflow\/tools\/README\.md/);
    rmSync(d, { recursive: true, force: true });
  });
});

describe('"(not installed)" marks', () => {
  it('come out where what they name is there now, and stay where it is not', () => {
    const d = folder({
      'docs/PRODUCT.md': 'Run `/shape 3` (not installed) or /market (not installed); see docs/run/LAUNCH.md (with the launch part, not installed) and npm run launch-check (not installed).\n',
      '.claude/skills/shape/SKILL.md': 'x', 'docs/run/LAUNCH.md': 'x', 'package.json': '{ "scripts": {} }',
    });
    spawnSync('git', ['init', '-q'], { cwd: d });
    assert.deepEqual(unmarkInstalled({ target: d }), ['docs/PRODUCT.md']);
    assert.equal(readFileSync(join(d, 'docs/PRODUCT.md'), 'utf8'), 'Run `/shape 3` or /market (not installed); see `docs/run/LAUNCH.md` and npm run launch-check (not installed).\n');
    rmSync(d, { recursive: true, force: true });
  });
  it('are not written for a doc the project has as its own, so an update does not take the kit\'s files for changed ones', () => {
    // a project with its own docs/SECURITY.md and no security module (Trailsmith on 3.3.1: five kit files "changed" on every update)
    const d = folder({ 'docs/SECURITY.md': '# Security: ours\n' });
    spawnSync('git', ['init', '-q'], { cwd: d });
    const installed = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--repo', 'o/x', '--modules', 'none'], { encoding: 'utf8' });
    assert.equal(installed.status, 0, installed.stderr);
    assert.match(readFileSync(join(d, '.claude/skills/secops/SKILL.md'), 'utf8'), /`docs\/SECURITY\.md`/);
    const updated = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--update'], { encoding: 'utf8' });
    assert.equal(updated.status, 0, updated.stderr);
    assert.doesNotMatch(updated.stdout, /kept, because the project changed them/);
    rmSync(d, { recursive: true, force: true });
  });
  it('a skill that waits for a later phase is typed-only in a prototype, and --with keeps it in every chat', () => {
    const d = folder();
    spawnSync('git', ['init', '-q'], { cwd: d });
    const skill = () => readFileSync(join(d, '.claude/skills/estimate/SKILL.md'), 'utf8');
    const installed = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--repo', 'o/x', '--modules', 'none'], { encoding: 'utf8' });
    assert.equal(installed.status, 0, installed.stderr);
    assert.match(skill(), /^disable-model-invocation: true$/m, 'a new project is a prototype');
    assert.match(installed.stdout, /typed by you until a later phase.*\/estimate/);
    const check = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--check'], { encoding: 'utf8' });
    assert.equal(check.status, 0, `${check.stdout}${check.stderr}`);
    assert.doesNotMatch(check.stdout, /estimate\/SKILL\.md/, '--check compares it with the stopped text');
    const awake = spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--update', '--with', 'estimate'], { encoding: 'utf8' });
    assert.equal(awake.status, 0, awake.stderr);
    assert.doesNotMatch(skill(), /disable-model-invocation/, '--with keeps it in every chat');
    assert.match(readFileSync(join(d, 'workflow/record'), 'utf8'), /^awake=estimate$/m);
    rmSync(d, { recursive: true, force: true });
  });
  it('a script for a tool the kit dropped goes at the update while it is the kit\'s own line; one the project changed stays', () => {
    const d = folder();
    spawnSync('git', ['init', '-q'], { cwd: d });
    assert.equal(spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--repo', 'o/x', '--modules', 'none'], { encoding: 'utf8' }).status, 0);
    const pkg = () => JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
    const set = (cmd) => writeFileSync(join(d, 'package.json'), JSON.stringify({ ...pkg(), scripts: { ...pkg().scripts, portal: cmd } }, null, 2) + '\n');
    set('node workflow/tools/portal.mjs');
    assert.equal(spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--update'], { encoding: 'utf8' }).status, 0);
    assert.equal(pkg().scripts.portal, undefined, 'the kit\'s portal line is gone with the portal');
    set('node tools/our-docs.mjs');
    spawnSync(process.execPath, [join(kit, 'install.mjs'), d, '--update'], { encoding: 'utf8' });
    assert.equal(pkg().scripts.portal, 'node tools/our-docs.mjs');
    rmSync(d, { recursive: true, force: true });
  });
});

describe('what changed for you', () => {
  it('the headlines of the versions after the project\'s, newest first, with code that holds ** left alone', () => {
    const log = '# Changelog\n\n- **2.9.9**: **the kit asks about AI**. More.\n- **2.9.8**, from x. **A test moves a card**: and `tools/**`\n  wraps. **An update\n  keeps every setting**: yes.\n- **2.9.7**: **old**.\n';
    assert.deepEqual(changesSince(log, '2.9.7', '2.9.9'), [
      { version: '2.9.9', headlines: ['the kit asks about AI'] },
      { version: '2.9.8', headlines: ['A test moves a card', 'An update keeps every setting'] },
    ]);
    assert.deepEqual(changesSince(log, '2.9.9', '2.9.9'), []);
  });
});

describe('migrations', () => {
  it('a step is due when the project\'s version is older than it, oldest first, and every step when there is no record', () => {
    assert.ok(older('2.9.7', '2.9.10') && !older('2.9.10', '2.9.7') && !older('2.9.8', '2.9.8'));
    assert.deepEqual(due('2.8.5', 'before').map((s) => s.version), ['2.9.0', '2.9.3', '4.33.0', '4.49.0']);
    assert.deepEqual(due('2.9.1', 'before').map((s) => s.version), ['2.9.3', '4.33.0', '4.49.0'], 'a project at 2.9.1 still gets the correction');
    assert.deepEqual(due('2.9.3', 'before').map((s) => s.version), ['4.33.0', '4.49.0'], 'a project at 2.9.3 has its docs where they belong');
    assert.deepEqual(due(null, 'config').map((s) => s.version), ['2.9.7', '3.3.0', '3.4.0', '3.4.3', '4.0.3', '4.2.0', '4.3.0', '4.3.0', '4.4.0', '4.30.0', '4.77.0', '4.82.0', '4.87.0', '4.93.0', '4.98.0', '4.100.0']);
    assert.deepEqual(due('3.2.1', 'config').map((s) => s.version), ['3.3.0', '3.4.0', '3.4.3', '4.0.3', '4.2.0', '4.3.0', '4.3.0', '4.4.0', '4.30.0', '4.77.0', '4.82.0', '4.87.0', '4.93.0', '4.98.0', '4.100.0'], 'a project at 3.2.1 gets the knip.json and notes fix');
    const versions = STEPS.map((s) => s.version);
    assert.deepEqual(versions, [...versions].sort((a, b) => (older(a, b) ? -1 : older(b, a) ? 1 : 0)), 'STEPS are oldest first');
    for (const s of STEPS) assert.ok(['before', 'claude', 'config'].includes(s.phase) && s.what && typeof s.run === 'function', `${s.version} has a phase, a what and a run`);
  });
});

describe('the typecheck keeps its notes (3.4.0)', () => {
  it('a typecheck script as an older kit wrote it gets --incremental; one the project changed stays', async () => {
    const { default: step } = await import('../migrations/3.4.0-typecheck-incremental.mjs');
    const d = folder({ 'package.json': '{\n  "scripts": {\n    "typecheck": "tsc --noEmit -p tsconfig.gate.json",\n    "dev": "vite"\n  }\n}\n' });
    assert.equal(step.run({ target: d }).said.length, 1);
    const pkg = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
    assert.deepEqual(pkg.scripts, { typecheck: 'tsc --noEmit --incremental --tsBuildInfoFile .tsbuildinfo -p tsconfig.gate.json', dev: 'vite' });
    assert.deepEqual(step.run({ target: d }).said, [], 'once');
    writeFileSync(join(d, 'package.json'), '{ "scripts": { "typecheck": "tsc --noEmit && eslint ." } }\n');
    assert.deepEqual(step.run({ target: d }).said, [], "the project's own stays");
    rmSync(d, { recursive: true, force: true });
  });
});

describe("CLAUDE.md's commands follow the phase (3.4.3)", () => {
  it('drops "run before every commit" and turns the gate:all line into gate:ship, in the project\'s own words, once, never longer', async () => {
    const { commandsByPhase } = await import('../migrations/3.4.3-commands-by-phase.mjs');
    const old = ['## Commands', '```sh', 'npm test             # all tests, offline (fakes); prints only failures and a total. Run before every commit',
      'npm run gate         # the checks', 'npm run gate:all     # the same with the whole suite: run before --finish. See workflow/tools/README.md', '```', ''].join('\n');
    const r = commandsByPhase(old);
    assert.equal(r.changed, true);
    assert.match(r.text, /^npm test {13}# all tests, offline \(fakes\); prints only failures and a total$/m);
    assert.match(r.text, /^npm run gate:ship {4}# what \/ship runs before --finish: the phase says how much/m);
    assert.doesNotMatch(r.text, /gate:all|before every commit/);
    assert.ok(r.text.length <= old.length, 'CLAUDE.md never grows: a project over its budget would fail for the kit\'s words');
    assert.equal(commandsByPhase(r.text).changed, false, 'once');
    assert.equal(commandsByPhase(readFileSync(join(kit, 'starter', 'CLAUDE.md'), 'utf8')).changed, false, 'the new starter is left alone');
  });
});

describe("the gate's settings are not code (3.4.3)", () => {
  it('levels.json and the baseline go on ignoreChanged once; a project without the list is left alone', async () => {
    const { default: step } = await import('../migrations/3.4.3-settings-not-code.mjs');
    const d = folder({ 'workflow/config.json': '{\n  "ignoreChanged": ["docs/**", "workflow/config.json"],\n  "baseline": "workflow/tools/baseline.json"\n}\n' });
    assert.equal(step.run({ target: d }).said.length, 1);
    const cfg = JSON.parse(readFileSync(join(d, 'workflow/config.json'), 'utf8'));
    assert.deepEqual(cfg.ignoreChanged, ['docs/**', 'workflow/config.json', 'workflow/levels.json', 'workflow/tools/baseline.json']);
    assert.deepEqual(step.run({ target: d }).said, [], 'once');
    writeFileSync(join(d, 'workflow/config.json'), '{ "baseline": "b.json" }\n');
    assert.deepEqual(step.run({ target: d }).said, []);
    rmSync(d, { recursive: true, force: true });
  });
});

describe('the audit checks what ships (4.0.3)', () => {
  it('the kit\'s audit check gets --omit=dev once; a project\'s own audit command stays', async () => {
    const { default: step } = await import('../migrations/4.0.3-audit-what-ships.mjs');
    const d = folder({ 'workflow/config.json': '{\n  "checks": [{ "name": "audit", "command": "npm audit --audit-level=high", "all": true }]\n}\n' });
    assert.equal(step.run({ target: d }).said.length, 1);
    assert.equal(JSON.parse(readFileSync(join(d, 'workflow/config.json'), 'utf8')).checks[0].command, 'npm audit --audit-level=high --omit=dev');
    assert.deepEqual(step.run({ target: d }).said, [], 'once');
    writeFileSync(join(d, 'workflow/config.json'), '{ "checks": [{ "name": "audit", "command": "npm audit --audit-level=critical" }] }\n');
    assert.deepEqual(step.run({ target: d }).said, [], "the project's own stays");
    rmSync(d, { recursive: true, force: true });
  });
});

describe('the gate stops wasting time (4.77.0)', () => {
  it("the kit's test scripts, ignore list and audit check change once; the project's own stay, and the report says so", async () => {
    const { default: step, OLD_SCRIPTS, NEW_SCRIPTS, OLD_AUDIT, NEW_AUDIT } = await import('../migrations/4.77.0-gate-wastes-less.mjs');
    const own = 'node --test "{tests,workflow/tests}/**/*.test.ts" --my-flag';
    const d = folder({
      'package.json': JSON.stringify({ scripts: { test: OLD_SCRIPTS.test, 'test:full': own } }, null, 2),
      'workflow/config.json': JSON.stringify({ ignoreChanged: ['docs/**', 'src/gen/**'], checks: [OLD_AUDIT, { name: 'lint', command: 'x' }], commands: { testAll: 'npm test' } }, null, 2),
    });
    const said = step.run({ target: d }).said;
    const pkg = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')), cfg = JSON.parse(readFileSync(join(d, 'workflow/config.json'), 'utf8'));
    assert.deepEqual(pkg.scripts, { test: NEW_SCRIPTS.test, 'test:full': own });
    assert.match(said.join('\n'), /test:full left as you wrote it/);
    assert.deepEqual(cfg.ignoreChanged, ['docs/**', 'src/gen/**', 'workflow/tools/*baseline.json', 'workflow/names.json']);
    assert.deepEqual(cfg.checks, [NEW_AUDIT, { name: 'lint', command: 'x' }]);
    assert.equal(cfg.commands.testAll, 'npm test', 'the whole suite stays the project\'s own (since 4.82)');
    const again = readFileSync(join(d, 'workflow/config.json'), 'utf8');
    step.run({ target: d });
    assert.equal(readFileSync(join(d, 'workflow/config.json'), 'utf8'), again, 'once');
    rmSync(d, { recursive: true, force: true });
  });
  it("a project on workflow/config/ arrives with the new defaults: told what they do, and an own test script keeps npm test as the suite", async () => {
    const { default: step, NEW_AUDIT, NEW_ALL } = await import('../migrations/4.77.0-gate-wastes-less.mjs');
    const { DEFAULTS } = await import('../payload/workflow/tools/lib/config.mjs');
    const d = folder({
      'package.json': JSON.stringify({ scripts: { test: 'vitest run' } }, null, 2),
      'workflow/config.json': JSON.stringify({ ...DEFAULTS, commands: { ...DEFAULTS.commands, testAll: NEW_ALL } }, null, 2),
    });
    const said = step.run({ target: d }).said.join('\n');
    assert.match(said, /audit check runs when package.json/);
    assert.match(said, /on ignoreChanged/);
    assert.equal(JSON.parse(readFileSync(join(d, 'workflow/config.json'), 'utf8')).commands.testAll, 'npm test');
    assert.ok(DEFAULTS.checks.some((c) => JSON.stringify(c) === JSON.stringify(NEW_AUDIT)));
    rmSync(d, { recursive: true, force: true });
  });
  it("the kit's own ignore list, as an older kit wrote it, becomes the new one, which the defaults then hold", async () => {
    const { withIgnored } = await import('../migrations/4.77.0-gate-wastes-less.mjs');
    const { DEFAULTS } = await import('../payload/workflow/tools/lib/config.mjs');
    const old = ['docs/**', '**/*.md', '.claude/**', 'workflow/specs/**', '.gitignore', 'workflow/config.json', 'workflow/levels.json', 'workflow/tools/baseline.json'];
    assert.deepEqual(withIgnored(old), DEFAULTS.ignoreChanged);
    assert.equal(withIgnored(DEFAULTS.ignoreChanged), null);
    assert.equal(withIgnored(undefined), null);
  });
  it("the kit's defaults leave the audit to dependency changes and npm test to the project's own tests", async () => {
    const { NEW_SCRIPTS, NEW_AUDIT } = await import('../migrations/4.77.0-gate-wastes-less.mjs');
    const { NEW_ALL } = await import('../migrations/4.82.0-kit-tests-once.mjs');
    const { DEFAULTS } = await import('../payload/workflow/tools/lib/config.mjs');
    const scripts = JSON.parse(readFileSync(join(kit, 'starter', 'package-scripts.json'), 'utf8'));
    assert.deepEqual([scripts.test, scripts['test:full']], [NEW_SCRIPTS.test, NEW_SCRIPTS['test:full']]);
    assert.match(scripts['test:kit'], /"workflow\/tests\/\*\*\/\*\.test\.ts"$/);
    assert.deepEqual(DEFAULTS.checks.find((c) => c.name === 'audit'), NEW_AUDIT);
    assert.equal(DEFAULTS.commands.testAll, NEW_ALL);
  });
});

describe("the kit's own tests leave the whole suite (4.82.0)", () => {
  it('a testAll as 4.77 wrote it goes (the folder) or becomes npm test (one file), once; the project\'s own stays', async () => {
    const { default: step, OLD_ALL } = await import('../migrations/4.82.0-kit-tests-once.mjs');
    const d = folder({
      'workflow/config/gate.json': JSON.stringify({ commands: { testAll: OLD_ALL }, testSeconds: 90 }, null, 2),
      'workflow/config.json': JSON.stringify({ commands: { testAll: OLD_ALL, typecheck: 'tsc' } }, null, 2),
    });
    assert.match(step.run({ target: d }).said.join(''), /whole suite is npm test/);
    assert.deepEqual(JSON.parse(readFileSync(join(d, 'workflow/config/gate.json'), 'utf8')), { testSeconds: 90 });
    assert.deepEqual(JSON.parse(readFileSync(join(d, 'workflow/config.json'), 'utf8')).commands, { typecheck: 'tsc', testAll: 'npm test' });
    assert.deepEqual(step.run({ target: d }).said, [], 'once');
    writeFileSync(join(d, 'workflow/config/gate.json'), '{ "commands": { "testAll": "npx vitest run" } }\n');
    assert.deepEqual(step.run({ target: d }).said, [], "the project's own stays");
    writeFileSync(join(d, 'workflow/config/rules.json'), '{ "size": { "include": ["src/**/*.ts", "src/web/*.css"] }, "ratchets": [{ "name": "a", "include": ["src/**"] }] }\n');
    assert.match(step.run({ target: d }).said.join(''), /src\/web\/\*\.css now counts stylesheets and pages too.*--update-baseline/, 'a glob that names .css counts them now');
    rmSync(d, { recursive: true, force: true });
  });
});

describe('critical walks in every phase (4.87.0)', () => {
  it('asks for the critical paths where there are screens and no critical walk; says what changed where there are', async () => {
    const { default: step } = await import('../migrations/4.87.0-critical-walks.mjs');
    const d = folder({ 'workflow/config.json': '{}' });
    assert.deepEqual(step.run({ target: d }).said, [], 'no screens: nothing to ask');
    mkdirSync(join(d, 'workflow/scripts'), { recursive: true });
    writeFileSync(join(d, 'workflow/scripts/walk.mjs'), '');
    mkdirSync(join(d, 'tests/smoke'), { recursive: true });
    writeFileSync(join(d, 'tests/smoke/plan.json'), '{ "steps": [ { "see": "Plan" } ] }');
    assert.match(step.run({ target: d }).said.join(''), /Which three to five things must always work\?/);
    writeFileSync(join(d, 'tests/smoke/plan.json'), '{ "critical": true, "steps": [ { "see": "Plan" } ] }');
    const said = step.run({ target: d }).said.join('');
    assert.doesNotMatch(said, /Which three/, 'a critical walk is there already');
    assert.match(said, /fail when the page reaches another computer.*"starts\.outside"/);
    rmSync(d, { recursive: true, force: true });
  });
});

describe('the kit under workflow/ (3.0)', () => {
  it('moves every old kit path once, never a word or a path that only ends the same way, and back again', () => {
    const cases = [
      ['node tools/workflow/gate.mjs --all', 'node workflow/tools/gate.mjs --all'],
      ['see `workflow.config.json` and `.workflow-kit`.', 'see `workflow/config.json` and `workflow/record`.'],
      ['in specs/<topic>.md and ../app-x/specs/x.md', 'in workflow/specs/<topic>.md and ../app-x/workflow/specs/x.md'],
      ['the waiting specs, and mydocs/workflow/x', 'the waiting specs, and mydocs/workflow/x'],
      ['node scripts/session.mjs --finish; node scripts/build.mjs', 'node workflow/scripts/session.mjs --finish; node scripts/build.mjs'],
      ['ends a sentence: workflow.config.json.', 'ends a sentence: workflow/config.json.'],
    ];
    for (const [old, now] of cases) {
      assert.equal(moveKitPaths(old), now);
      assert.equal(moveKitPaths(now), now, 'twice changes nothing more');
      assert.equal(moveKitPathsBack(now), old);
      assert.deepEqual(oldKitPaths(now), []);
    }
  });
  it('is quick on a long line with no spaces (a data file, minified code)', () => {
    let x = 12345, s = '';
    while (s.length < 450_000) { x = (x * 1103515245 + 12345) % 2147483648; s += x.toString(36); }
    const t0 = Date.now();
    moveKitPaths(`${s} tools/workflow/gate.mjs`);
    assert.ok(Date.now() - t0 < 2000, 'it once took hours here');
  });
  it('an older project\'s kit files move with git, its text follows, and its settings find the kit\'s tests', () => {
    const d = folder({
      '.workflow-kit': 'version=2.10.0\nsha 0123456789abcdef tools/workflow/gate.mjs\n', 'tools/workflow/gate.mjs': '// gate\n',
      'workflow.config.json': '{\n  "roots": ["src", "tests"],\n  "tests": "tests/**/*.test.ts"\n}\n', 'CLAUDE.md': 'Run `node tools/workflow/gate.mjs`.\n',
      'scripts/build.mjs': '// the project\'s own\n', 'tsconfig.json': '{ "include": ["src", "tests"] }\n',
    });
    spawnSync('git', ['init', '-q'], { cwd: d });
    spawnSync('git', ['add', '-A'], { cwd: d });
    const r = moveToWorkflowFolder(d);
    assert.ok(existsSync(join(d, 'workflow', 'tools', 'gate.mjs')) && existsSync(join(d, 'workflow', 'record')) && existsSync(join(d, 'scripts', 'build.mjs')));
    assert.equal(readFileSync(join(d, 'CLAUDE.md'), 'utf8'), 'Run `node workflow/tools/gate.mjs`.\n');
    assert.match(readFileSync(join(d, 'workflow', 'record'), 'utf8'), /sha 0123456789abcdef workflow\/tools\/gate\.mjs/);
    const cfg = JSON.parse(readFileSync(join(d, 'workflow', 'config.json'), 'utf8'));
    assert.deepEqual([cfg.tests, cfg.roots], ['{tests,workflow/tests}/**/*.test.ts', ['src', 'tests', 'workflow']]);
    assert.deepEqual(JSON.parse(readFileSync(join(d, 'tsconfig.json'), 'utf8')).include, ['src', 'tests', 'workflow']);
    assert.match(r.said[0], /moved under workflow\//);
    assert.deepEqual(moveToWorkflowFolder(d).moved, [], 'a second time does nothing');
    rmSync(d, { recursive: true, force: true });
  });
});

describe('doc paths', () => {
  it('moves the old paths, never a path that only ends the same way, and back again', () => {
    assert.equal(movePaths('see docs/LAUNCH.md and ../docs/COSTS.md, not mydocs/LAUNCH.md'), 'see docs/run/LAUNCH.md and ../docs/company/COSTS.md, not mydocs/LAUNCH.md');
    assert.equal(movePathsBack(movePaths('docs/LAUNCH.md')), 'docs/LAUNCH.md');
    assert.deepEqual(oldPaths('docs/run/LAUNCH.md'), []);
  });
});

describe('3.3.0 on a project from 3.2.1', async () => {
  const { default: step, OLD_KNIP } = await import('../migrations/3.3.0-knip-and-notes.mjs');
  it("knip.json as the kit wrote it gets the new ignore list and the build's start files; the notes placeholder goes", () => {
    const d = folder();
    writeFileSync(join(d, 'knip.json'), `${JSON.stringify(OLD_KNIP, null, 2)}\n`);
    writeFileSync(join(d, 'package.json'), JSON.stringify({ scripts: { dev: 'vite', start: 'node src/server/main.ts' } }));
    mkdirSync(join(d, 'src', 'server'), { recursive: true });
    writeFileSync(join(d, 'src', 'server', 'main.ts'), '');
    mkdirSync(join(d, 'docs', 'design', 'notes'), { recursive: true });
    writeFileSync(join(d, 'docs', 'design', 'notes', 'README.md'), 'One notes file per board (/ui writes it).\n');
    const r = step.run({ target: d, kit });
    const knip = JSON.parse(readFileSync(join(d, 'knip.json'), 'utf8'));
    assert.ok(knip.ignore.includes('workflow/**') && !knip.ignore.includes('scripts/**'), JSON.stringify(knip));
    assert.ok(knip.entry?.includes('src/server/main.ts'), 'the start file the build names');
    assert.equal(existsSync(join(d, 'docs', 'design', 'notes', 'README.md')), false);
    assert.ok(existsSync(join(d, 'docs', 'design', 'notes', '.gitkeep')), 'the folder stays');
    assert.equal(r.said.length, 2);
    rmSync(d, { recursive: true, force: true });
  });
  it('a knip.json the project changed stays as it is', () => {
    const d = folder();
    const own = { ...OLD_KNIP, ignore: [...OLD_KNIP.ignore, 'legacy/**'] };
    writeFileSync(join(d, 'knip.json'), JSON.stringify(own));
    step.run({ target: d, kit });
    assert.deepEqual(JSON.parse(readFileSync(join(d, 'knip.json'), 'utf8')), own);
    rmSync(d, { recursive: true, force: true });
  });
});

describe('tests never reach the network (4.2.0)', () => {
  it('the kit\'s test commands load the guard once; a project\'s own command stays', async () => {
    const { default: step, OLD_TESTS } = await import('../migrations/4.2.0-tests-offline.mjs');
    const d = folder({
      'package.json': JSON.stringify({ scripts: { test: OLD_TESTS[0], 'test:full': OLD_TESTS[1], 'test:e2e': 'playwright test' } }, null, 2),
      'workflow/config.json': JSON.stringify({ commands: { testFiles: OLD_TESTS[2] } }, null, 2),
    });
    assert.equal(step.run({ target: d }).said.length, 2);
    const pkg = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
    assert.match(pkg.scripts.test, /--import tsx --import \.\/workflow\/tools\/lib\/testnet\.mjs --test --test-reporter/);
    assert.match(pkg.scripts['test:full'], /testnet\.mjs --test "/);
    assert.equal(pkg.scripts['test:e2e'], 'playwright test');
    assert.match(JSON.parse(readFileSync(join(d, 'workflow/config.json'), 'utf8')).commands.testFiles, /testnet\.mjs --test --test-reporter/);
    assert.deepEqual(step.run({ target: d }).said, [], 'once');
    writeFileSync(join(d, 'package.json'), JSON.stringify({ scripts: { test: 'vitest run' } }));
    assert.deepEqual(step.run({ target: d }).said, [], "the project's own stays");
    rmSync(d, { recursive: true, force: true });
  });
  it('the starter writes the guarded commands, the same the migrations make (4.77.0 takes what this one wrote)', async () => {
    const { OLD_TESTS, guarded } = await import('../migrations/4.2.0-tests-offline.mjs');
    const { OLD_SCRIPTS } = await import('../migrations/4.77.0-gate-wastes-less.mjs');
    const config = JSON.parse(readFileSync(new URL('../starter/workflow/config.json', import.meta.url), 'utf8'));
    assert.equal(OLD_SCRIPTS.test, guarded(OLD_TESTS[0]));
    assert.equal(OLD_SCRIPTS['test:full'], guarded(OLD_TESTS[1]));
    assert.equal(config.commands.testFiles, guarded(OLD_TESTS[2]));
  });
});

describe('the kit\'s .gitignore lines', () => {
  it('adds the lines a project lacks, each comment only with a line of its group', () => {
    assert.deepEqual(gitignoreAdditions('node_modules\n', ['# deps', 'node_modules', '# build', 'dist/']), { add: ['# build', 'dist/'], kept: [] });
  });
  it('leaves out dist/ when the project has its own rule for it (a package commits its built file), and says which', () => {
    assert.deepEqual(gitignoreAdditions('!dist/engine.js\n', ['# build', 'dist/', '# secrets', '.env']), { add: ['# secrets', '.env'], kept: ['dist/'] });
    assert.deepEqual(gitignoreAdditions('/dist\n', ['dist/']).kept, ['dist/']);
    assert.deepEqual(gitignoreAdditions('.env.example\n', ['.env']).add, ['.env'], 'another path that only starts the same is no rule for it');
    assert.deepEqual(gitignoreAdditions('dist/*.map\nnode_modules/.cache\n', ['dist/', 'node_modules']).add, ['dist/', 'node_modules'], 'a line that ignores less inside it is no rule for the folder');
  });
});

describe('an update loosens no rule behind the owner (4.95.0)', () => {
  it('the budget the kit raises for its own text is accepted with the update, so the gate does not stop on it', async () => {
    const { settleConfig } = await import('../install-config.mjs');
    const { looserRules, notAccepted } = await import('../payload/workflow/tools/lib/loosened.mjs');
    const d = folder({ 'workflow/config.json': '{ "budget": { "CLAUDE.md": 10 } }\n', 'CLAUDE.md': 'x'.repeat(15) });
    settleConfig({ target: d, kit, fill: (t) => t, modules: [], update: true, justWritten: false, claudeGrowth: 5 });
    const now = JSON.parse(readFileSync(join(d, 'workflow/config.json'), 'utf8'));
    const lines = looserRules({ budget: { 'CLAUDE.md': 10 } }, now, ['budget']);
    assert.deepEqual(lines, ['budget > CLAUDE.md: raised 10 -> 15']);
    assert.deepEqual(notAccepted(lines, readFileSync(join(d, 'workflow/loosened-ok.json'), 'utf8')), []);
    rmSync(d, { recursive: true, force: true });
  });
});

it('update preserves edited fixture lists and identifies missing runtime files', t => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-kept-tests-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY']) delete env[key];
  assert.equal(spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env }).status, 0);
  const install = (...args) => {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'install.mjs'), dir, ...args], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    return r.stdout;
  };
  install('--project', 'Fixture', '--repo', 'example/fixture', '--prefix', 'fixture');
  const files = ['agy-hooks.test.ts', 'opencode-plugin.test.ts', 'session-repo.ts'];
  const edited = files.map(name => {
    const path = join(dir, 'workflow/tests', name);
    const text = readFileSync(path, 'utf8').replace(/'(?:stop-shell|standalone)\.mjs', /g, '') + '\n// Owner edit\n';
    writeFileSync(path, text);
    return { path, text };
  });
  const report = install('--update');
  for (const { path, text } of edited) assert.equal(readFileSync(path, 'utf8'), text);
  assert.match(report, /agy-hooks\.test\.ts.*may need stop-shell\.mjs/);
  assert.match(report, /opencode-plugin\.test\.ts.*may need stop-shell\.mjs/);
  assert.match(report, /session-repo\.ts.*may need standalone\.mjs/);
});
