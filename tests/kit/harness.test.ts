// Multi-agent support: the OpenCode command files, the first opencode.jsonc and AGENTS.md are written from the skills.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addMissingRules, AGY_HOOKS, AGY_SKILLS, agentsMd, commandFile, frontMatter, geminiMd, mergeAgyHooks, mergeAgySkills, modelsFromRouting, opencodeConfig, shellPatterns } from '../../payload/workflow/tools/lib/harness.mjs';

const skill = (name: string, description: string, model = '') =>
  `---\nname: ${name}\ndescription: ${description}\n${model ? `model: ${model}\n` : ''}---\n\n# /${name}\n`;

describe('harness: OpenCode commands from the skills', () => {
  it('reads name, description and model from a skill front matter, and empty strings when there is none', () => {
    assert.deepEqual(frontMatter(skill('find', 'Answer a question. Read-only.', 'haiku')), { name: 'find', description: 'Answer a question. Read-only.', model: 'haiku' });
    assert.deepEqual(frontMatter('# no front matter'), { name: '', description: '', model: '' });
  });
  it('a flow skill uses build agent and takes its model from config (or omits model when unconfigured)', () => {
    const bare = commandFile('work', skill('work', 'Work on one card.'));
    assert.match(bare, /^agent: build$/m);
    assert.doesNotMatch(bare, /^model:/m);
    assert.match(bare, /\.claude\/skills\/work\/SKILL\.md/);
    assert.match(bare, /\$ARGUMENTS/);
    const routed = commandFile('work', skill('work', 'Work on one card.'), modelsFromRouting({
      models: { primary: { model: 'gemini-4-neon', effort: 'medium', opencode: 'google/gemini-4-neon' } },
      assignments: { build: 'primary' },
    }));
    assert.match(routed, /^model: google\/gemini-4-neon$/m);
    const unqualified = commandFile('work', skill('work', 'Work on one card.'), modelsFromRouting({
      models: { primary: { model: 'gemini-4-neon', effort: 'medium' } },
      assignments: { build: 'primary' },
    }));
    assert.doesNotMatch(unqualified, /^model:/m);
  });
  it('a skill marked model: haiku runs on the cheap model from config and labels free models only when free', () => {
    const free = commandFile('idea', skill('idea', 'Add a card.', 'haiku'), { cheapModel: 'vendor/fast-free' });
    assert.match(free, /^model: vendor\/fast-free$/m);
    assert.match(free, /^description: .*\(free model\)$/m);
    const paid = commandFile('idea', skill('idea', 'Add a card.', 'haiku'), { cheapModel: 'vendor/fast' });
    assert.match(paid, /^model: vendor\/fast$/m);
    assert.doesNotMatch(paid, /\(free model\)/);
  });
  it('a read-only skill gets the plan agent and is told to change no file', () => {
    const f = commandFile('check', skill('check', 'Run the checks. Read-only; never fixes.', 'haiku'));
    assert.match(f, /^agent: plan$/m);
    assert.match(f, /Change no file\./);
  });
  it('a skill the kit does not know takes the first clause of its description', () => {
    const f = commandFile('deploy', skill('deploy', 'Deploy the app to the test server (after a green gate): builds and copies.'));
    assert.match(f, /^description: Deploy the app to the test server$/m);
  });
  it('the models come from the config when it names them', () => {
    const f = commandFile('ship', skill('ship', 'Finish it.'), { model: 'anthropic/claude-sonnet' });
    assert.match(f, /^model: anthropic\/claude-sonnet$/m);
    assert.match(f, /security review/);
  });
});

describe('harness: opencode.jsonc and AGENTS.md', () => {
  const settings = { permissions: { allow: ['Bash(git status:*)', 'Bash(node workflow/scripts/session.mjs:*)', 'Read(foo)'] } };
  it('turns Claude Code allow rules into OpenCode shell patterns, skipping what is not a shell rule', () => {
    assert.deepEqual(shellPatterns(settings), ['git status*', 'node workflow/scripts/session.mjs*']);
    assert.deepEqual(shellPatterns(undefined), []);
  });
  it('writes OpenCode 2 rules: .env and the private folders refused, every other shell command asked', () => {
    const text = opencodeConfig({ project: 'Demo', claudeSettings: settings, private: ['.env', 'data/'] });
    const json = JSON.parse(text.replace(/^\/\/.*$/gm, ''));
    assert.equal(json.permission, undefined, 'no OpenCode 1 permission object');
    assert.equal(json.agent, undefined, 'no OpenCode 1 agent key');
    const last = (action: string, resource: string) =>
      json.permissions.filter((r: { action: string; resource: string }) => r.action === action && r.resource === resource).at(-1)?.effect;
    assert.equal(json.permissions[0].resource, '*');
    assert.equal(last('shell', '*'), 'ask');
    assert.equal(last('shell', 'git status*'), 'allow');
    assert.equal(last('shell', '*.env*'), 'deny');
    assert.equal(last('read', '*.env'), 'deny');
    assert.equal(last('read', '*.env.example'), 'allow');
    for (const action of ['read', 'glob', 'grep', 'edit']) assert.equal(last(action, 'data/*'), 'deny');
    assert.equal(json.agents.build.model, undefined);
    const routedJson = JSON.parse(opencodeConfig({ project: 'Demo', cfg: { model: 'vendor/main' }, claudeSettings: settings }).replace(/^\/\/.*$/gm, ''));
    assert.equal(routedJson.agents.build.model, 'vendor/main');
    assert.match(text, /^\/\/ OpenCode for Demo/);
    assert.match(text, /\{ "action": "shell", "resource": "\*", "effect": "ask" \}/, 'one rule per line');
  });
  it('refuses an agent skipping the push guard in OpenCode too: Claude Code deny rules come after every allow', () => {
    const withDeny = { permissions: { allow: ['Bash(git commit:*)'], deny: ['Bash(git push --no-verify:*)', 'Bash(git push * --force*)'] } };
    assert.deepEqual(shellPatterns(withDeny, 'deny'), ['git push --no-verify*', 'git push * --force*']);
    const json = JSON.parse(opencodeConfig({ project: 'Demo', claudeSettings: withDeny }).replace(/^\/\/.*$/gm, ''));
    const shell = json.permissions.filter((r: { action: string }) => r.action === 'shell').map((r: { resource: string; effect: string }) => `${r.effect} ${r.resource}`);
    assert.ok(shell.indexOf('deny git push --no-verify*') > shell.indexOf('allow git commit*'), 'the last match wins, so a deny comes after the allows');
  });
  it('adds the rules an opencode.jsonc written earlier lacks: allows after the ask rule, denies after every allow, the rest untouched', () => {
    const before = opencodeConfig({ project: 'Demo', claudeSettings: { permissions: { allow: ['Bash(git commit:*)'] } } }).replace('// OpenCode for Demo', '// OpenCode for Demo (my note)');
    const later = { permissions: { allow: ['Bash(git commit:*)', 'Bash(npm run updates:*)'], deny: ['Bash(git push --no-verify:*)'] } };
    const r = addMissingRules(before, later);
    assert.deepEqual(r.added, ['allow npm run updates*', 'deny git push --no-verify*']);
    assert.match(r.text, /my note/, 'the owner\'s own lines stay');
    const rules = JSON.parse(r.text.replace(/^\s*\/\/.*$/gm, '')).permissions.map((x: { effect: string; resource: string }) => `${x.effect} ${x.resource}`);
    assert.ok(rules.indexOf('allow npm run updates*') > rules.indexOf('ask *'));
    assert.ok(rules.indexOf('deny git push --no-verify*') > rules.indexOf('allow git commit*'), 'a deny after every allow');
    assert.deepEqual(addMissingRules(r.text, later).added, [], 'run again, nothing more is added');
  });
  it('a file of another shape gets nothing written; the missing rules are named instead, and a file with no permissions is read too', () => {
    const r = addMissingRules('{ "permissions": [] }', { permissions: { deny: ['Bash(git push --force:*)'] } });
    assert.deepEqual(r.manual, ['deny git push --force*']);
    assert.equal(r.text, '{ "permissions": [] }');
  });
  it('AGENTS.md only points at CLAUDE.md and repeats no rule', () => {
    const t = agentsMd('Demo');
    assert.match(t, /^# Demo/);
    assert.match(t, /Read `CLAUDE\.md`/);
    assert.equal(t.trim().split('\n').filter((l) => l.trim()).length, 2, 'a title and the pointer, nothing else');
  });
  it('GEMINI.md includes CLAUDE.md inline and derives model labels from models.json routing', () => {
    const bare = geminiMd('Demo');
    assert.match(bare, /^# Demo/);
    assert.match(bare, /@\[CLAUDE\.md\]\(CLAUDE\.md\)/);
    assert.match(bare, /folder's `CLAUDE\.md`/);
    assert.match(bare, /workflow\/config\/models\.json/);
    assert.match(bare, /invoke_subagent/);
    assert.match(bare, /"research"/);
    assert.match(bare, /"self"/);
    assert.match(bare, /"pro"/);
    assert.match(bare, /"inherit"/);
    assert.match(bare, /"flash"/);
    const routed = geminiMd('Demo', 'CLAUDE.md', {
      models: {
        fast: { model: 'my-model', effort: 'low' },
        primary: { model: 'my-model', effort: 'medium' },
        deep: { model: 'my-model', effort: 'high' },
      },
      assignments: { arch: 'deep', build: 'deep', work: 'primary', next: 'fast' },
    });
    assert.match(routed, /`plan` -> \*\*my-model \(high\)\*\*; `build` -> \*\*my-model \(high\)\*\*; `fast` -> \*\*my-model \(low\)\*\*/);
  });
  it('Antigravity skills.json points at .claude/skills and hooks.json wires stop-points from .agents/', () => {
    const skills = JSON.parse(AGY_SKILLS);
    assert.deepEqual(skills, { entries: [{ path: '.claude/skills' }] });
    const hooks = JSON.parse(AGY_HOOKS);
    const sp = hooks['stop-points'];
    assert.equal(sp.PreInvocation[0].command, 'node ../workflow/scripts/stop-points.mjs --agy-prompt');
    assert.equal(sp.PreToolUse[0].matcher, 'run_command|manage_task');
    assert.ok(sp.PreToolUse[0].hooks[0].command.startsWith('node ../workflow/scripts/stop-points.mjs --agy-tool || '));
    assert.match(sp.PreToolUse[1].matcher, /edit_file/);
    assert.match(sp.PreToolUse[1].matcher, /write_file/);
    assert.ok(sp.PreToolUse[1].hooks[0].command.startsWith('node ../workflow/scripts/stop-points.mjs --agy-edit || '));
  });
  it('merges Antigravity skills.json and hooks.json without clobbering project entries or malformed JSON', () => {
    const customSkills = JSON.stringify({ inherits: [{ path: '~/shared/skills.json' }], entries: [{ path: 'tools/skills' }] });
    const ms = mergeAgySkills(customSkills);
    assert.equal(ms.changed, true);
    const parsedSkills = JSON.parse(ms.text ?? '');
    assert.deepEqual(parsedSkills.inherits, [{ path: '~/shared/skills.json' }]);
    assert.deepEqual(parsedSkills.entries, [{ path: 'tools/skills' }, { path: '.claude/skills' }]);
    assert.equal(mergeAgySkills(ms.text).changed, false, 'idempotent');
    assert.equal(mergeAgySkills('{ bad').manual, true);

    const customHooks = JSON.stringify({ 'my-lint': { PostToolUse: [] } });
    const mh = mergeAgyHooks(customHooks);
    assert.equal(mh.changed, true);
    const parsedHooks = JSON.parse(mh.text ?? '');
    assert.deepEqual(parsedHooks['my-lint'], { PostToolUse: [] });
    assert.ok(parsedHooks['stop-points']);
    assert.equal(mergeAgyHooks(mh.text).changed, false, 'idempotent');
    assert.equal(mergeAgyHooks('{ bad').manual, true);
  });
});
