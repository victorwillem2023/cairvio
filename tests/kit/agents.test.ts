// Multi-agent adapter tests (workflow/tools/lib/agents.mjs): detection, formatting, neutral tiers,
// canonical AGENTS.md vs CLAUDE.md detection, and multi-agent session reading (Claude + Antigravity + Codex).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectAgent, formatCommand, isRulesShim, readAgentSessions, rulesFileOf, skillTier } from '../../payload/workflow/tools/lib/agents.mjs';
import { claudeShim, commandFile, frontMatter, geminiMd } from '../../payload/workflow/tools/lib/harness.mjs';

describe('agent detection, command formatting, and neutral tiers', () => {
  it('detects agents from env and formats commands per agent', () => {
    assert.equal(detectAgent({ ANTIGRAVITY_CONVERSATION_ID: 'abc' }), 'antigravity');
    assert.equal(detectAgent({ CLAUDECODE: '1' }), 'claude');
    assert.equal(detectAgent({ CODEX_THREAD_ID: 't1' }), 'codex');
    assert.equal(detectAgent({ OPENCODE: '1' }), 'opencode');
    assert.equal(detectAgent({ ORCA_ACP_DIRECT_MCP_AGENT: 'antigravity', CLAUDECODE: '1' }), 'antigravity');
    assert.equal(detectAgent({}), null);

    assert.equal(formatCommand('claude', 'work', '42'), '/work 42');
    assert.equal(formatCommand('codex', 'work', '42'), '$work 42');
    assert.equal(formatCommand('antigravity', 'work', '42'), 'the work skill (42)');
  });

  it('maps neutral skill tiers (plan/build/fast) with model fallback and drives commandFile', () => {
    assert.equal(skillTier({ tier: 'plan' }), 'plan');
    assert.equal(skillTier({ tier: 'fast' }), 'fast');
    assert.equal(skillTier({ model: 'opus' }), 'plan');
    assert.equal(skillTier({ model: 'fable' }), 'plan');
    assert.equal(skillTier({ model: 'haiku' }), 'fast');
    assert.equal(skillTier({ model: 'sonnet' }), 'build');

    const skill = '---\nname: next\ndescription: Pick next.\ntier: fast\n---\nBody';
    assert.equal(frontMatter(skill).tier, 'fast');
    const cmd = commandFile('next', skill, { cheapModel: 'free/flash' }, 'AGENTS.md');
    assert.match(cmd, /model: free\/flash/);
    assert.match(cmd, /AGENTS\.md's rules/);
  });
});

describe('canonical AGENTS.md vs CLAUDE.md detection', () => {
  it('picks AGENTS.md when it holds real rules and CLAUDE.md when AGENTS.md is absent or a shim', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'kit-agents-rules-'));
    try {
      assert.equal(rulesFileOf(tmp), 'CLAUDE.md');
      writeFileSync(join(tmp, 'AGENTS.md'), '   \n\n');
      assert.equal(rulesFileOf(tmp), 'CLAUDE.md', 'empty AGENTS.md falls back to CLAUDE.md');
      writeFileSync(join(tmp, 'AGENTS.md'), '# App\n\nRead `CLAUDE.md` in this folder now.\n');
      assert.equal(isRulesShim(claudeShim('App')), true);
      assert.equal(rulesFileOf(tmp), 'CLAUDE.md', 'shim AGENTS.md keeps CLAUDE.md canonical');

      writeFileSync(join(tmp, 'AGENTS.md'), '# App\n\n<!-- kit:how-we-work -->\n## How we work\n');
      assert.equal(rulesFileOf(tmp), 'AGENTS.md');
      assert.match(geminiMd('App', 'AGENTS.md'), /@\[AGENTS\.md\]\(AGENTS\.md\)/);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('multi-agent local session reading', () => {
  it('aggregates Claude Code, Antigravity, and Codex local logs for the project', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'kit-agents-logs-'));
    try {
      const repo = join(tmp, 'my-app');
      const claudeDir = join(tmp, 'claude');
      const agyBrain = join(tmp, 'agy-brain');
      const codexHome = join(tmp, 'codex');
      mkdirSync(repo, { recursive: true });

      const claudeProj = join(claudeDir, 'projects', repo.replace(/[:\\/]/g, '-'));
      mkdirSync(claudeProj, { recursive: true });
      const now = new Date().toISOString();
      const old = new Date(Date.now() - 60 * 86400000).toISOString();
      writeFileSync(join(claudeProj, 'c1.jsonl'), JSON.stringify({
        timestamp: now, type: 'assistant', attributionSkill: 'work',
        message: { content: [
          { type: 'tool_use', name: 'Read', input: { file_path: join(repo, 'src/core/a.ts') } },
          { type: 'tool_use', name: 'Read', input: { file_path: join(tmp, 'my-app-feat', 'src/core/b.ts') } },
        ] },
      }) + '\n');

      // Antigravity transcript using real snake_case `created_at`
      const agyConv = join(agyBrain, 'conv-1', '.system_generated', 'logs');
      mkdirSync(agyConv, { recursive: true });
      writeFileSync(join(agyConv, 'transcript.jsonl'), [
        JSON.stringify({ created_at: now, type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '/next' }),
        JSON.stringify({ created_at: now, type: 'TOOL_CALL', args: { Path: join(repo, 'workflow/guides/WORKFLOW.md'), CommandLine: 'npm run gate' } }),
      ].join('\n') + '\n');

      // Sibling repo with shared prefix (my-app-other) must NOT be attributed to my-app
      const agyOther = join(agyBrain, 'conv-other', '.system_generated', 'logs');
      mkdirSync(agyOther, { recursive: true });
      writeFileSync(join(agyOther, 'transcript.jsonl'), [
        JSON.stringify({ created_at: now, type: 'USER_INPUT', content: '/spike' }),
        JSON.stringify({ created_at: now, type: 'TOOL_CALL', args: { Path: join(tmp, 'my-app-other', 'src/core/x.ts') } }),
      ].join('\n') + '\n');

      // Old / undated transcript must NOT be counted
      const agyOld = join(agyBrain, 'conv-old', '.system_generated', 'logs');
      mkdirSync(agyOld, { recursive: true });
      writeFileSync(join(agyOld, 'transcript.jsonl'), [
        JSON.stringify({ created_at: old, type: 'USER_INPUT', content: '/retro' }),
        JSON.stringify({ type: 'TOOL_CALL', args: { Path: join(repo, 'src/core/old.ts') } }),
      ].join('\n') + '\n');

      const codexSess = join(codexHome, 'sessions', '2026', '12');
      mkdirSync(codexSess, { recursive: true });
      writeFileSync(join(codexSess, 's1.jsonl'), JSON.stringify({
        timestamp: now, payload: { cwd: repo, text: '$tidy and npm run board' },
      }) + '\n');

      const res = readAgentSessions(repo, Date.now() - 86400000, {
        ...process.env,
        CLAUDE_CONFIG_DIR: claudeDir,
        ANTIGRAVITY_BRAIN_DIR: agyBrain,
        CODEX_HOME: codexHome,
      });
      assert.equal(res.chats, 3);
      assert.deepEqual(res.byAgent, { claude: 1, antigravity: 1, codex: 1 });
      assert.ok(res.skills.has('work') && res.skills.has('next') && res.skills.has('tidy'));
      assert.ok(!res.skills.has('spike') && !res.skills.has('retro'), 'sibling prefix and old logs are excluded');
      assert.ok(res.scripts.has('gate') && res.scripts.has('board'));
      assert.ok(res.paths.has('src/core/a.ts') && res.paths.has('src/core/b.ts') && res.paths.has('workflow/guides/workflow.md'));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
