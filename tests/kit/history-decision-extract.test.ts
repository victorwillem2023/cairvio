// Deterministic decision extraction from plans/amendments and offline history display (Milestone 2B).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractDecisionsFromText } from '../../payload/workflow/tools/lib/history-decisions.mjs';
import { captureBoardPlanSave, recordLocalAmendment, captureImportedBoardPlan } from '../../payload/workflow/tools/lib/history-capture.mjs';
import { captureSessionStart } from '../../payload/workflow/tools/lib/history-session.mjs';
import { buildCardReport, buildSessionReport } from '../../payload/workflow/tools/lib/history-diff.mjs';
import { renderHistoryReport } from '../../payload/workflow/tools/lib/history-render.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeRepo(t: { after: (fn: () => void) => void }) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-m2b-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'workflow', 'config'), { recursive: true });
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'workflow', 'config', 'board.json'), JSON.stringify({
    board: { owner: 'someone', repo: 'someone/app', project: 1, columns: ['Backlog', 'In progress', 'Done'] },
  }));
  writeFileSync(join(repo, 'src', 'store.ts'), 'export const s = 1;\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  return { temp, home, repo };
}

describe('history-decisions: deterministic extraction from plan markdown', () => {
  it('extracts decisions and reasons from ## Decisions sections and inline markers without inventing from filenames', () => {
    const plan = [
      '# Card 42 plan',
      'Update `src/store.ts` and `src/server.ts`.',
      '',
      '## Decisions',
      '- Keep local SQLite storage — avoids external server setup',
      '- Rejected: Sync to cloud automatically (reason: must stay local-only)',
      '- Proposed: Compact old snapshots after 90 days — saves disk space',
      '',
      '## Files that change',
      '- `src/store.ts`',
    ].join('\n');

    const extracted = extractDecisionsFromText(plan);
    assert.equal(extracted.length, 3);
    assert.deepEqual(extracted[0], {
      statement: 'Keep local SQLite storage',
      reason: 'avoids external server setup',
      hintStatus: 'approved',
    });
    assert.deepEqual(extracted[1], {
      statement: 'Sync to cloud automatically',
      reason: 'must stay local-only',
      hintStatus: 'rejected',
    });
    assert.deepEqual(extracted[2], {
      statement: 'Compact old snapshots after 90 days',
      reason: 'saves disk space',
      hintStatus: 'proposed',
    });

    // Inline markers outside any ## Decisions section, fenced code ignored, and inline code `--` preserved.
    const inlinePlan = [
      '- Decision: Run `npm test -- --watch`',
      '- Rejected: Add remote cache — must stay offline',
      '- Proposed: Cache parsed AST locally',
      '```md',
      '- Decision: Ignore fenced example',
      '```',
      '## Decisions to make',
      '- Should we use SQLite?',
    ].join('\n');
    const inlineRes = extractDecisionsFromText(inlinePlan);
    assert.deepEqual(inlineRes, [
      { statement: 'Run `npm test -- --watch`', reason: null, hintStatus: 'approved' },
      { statement: 'Add remote cache', reason: 'must stay offline', hintStatus: 'rejected' },
      { statement: 'Cache parsed AST locally', reason: null, hintStatus: 'proposed' },
    ]);

    // Plain prose with filenames but no decision section/markers extracts nothing.
    assert.deepEqual(extractDecisionsFromText('Edit `src/store.ts` and run tests.'), []);
  });
});

describe('history-decisions: automatic capture on plan save/amendment and offline history rendering', () => {
  it('captures workflow-confirmed decisions from approved plans and agent suggestions from unapproved amendments', (t) => {
    const { temp, home, repo } = makeRepo(t);

    const v1 = captureBoardPlanSave(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Plan v1\n\n## Decisions\n- Keep local SQLite storage — avoids external server\n- Rejected: Use remote DB — must work offline',
      touches: ['src/store.ts'],
      approvedOn: '2026-12-20',
      commentId: 'issuecomment-1',
    });

    const wt = join(temp, 'app-dev');
    git(repo, 'worktree', 'add', '-q', '-b', 'dev', wt, 'main');
    const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt, topic: 'dev', cards: [42], origin: 'session:make' });
    assert.ok(sess);

    // Local amendment with a decision must stay proposed + agent_suggestion (never self-approved!).
    recordLocalAmendment(repo, {
      home,
      sessionId: sess.sessionId,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Plan v1\n\n## Decisions\n- Replace stored data when ID is reused — simpler upsert',
      paths: ['src/store.ts'],
      parentRevisionId: v1.revision.revisionId,
    });

    // Imported board plan records imported_board_marker authority.
    captureImportedBoardPlan(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 99,
      plan: {
        body: '<!-- kit:plan -->\n**Approved plan** (2026-12-19)\n- Decision: Keep JSON schema stable — avoids breaking scripts',
        approvedOn: '2026-12-19',
        commentId: 'issuecomment-99',
      },
      touches: ['src/store.ts'],
    });

    const sessReport = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.equal(sessReport.found, true);
    assert.ok(sessReport.decisions && sessReport.decisions.length >= 3);
    const confirmed = sessReport.decisions.filter((d) => d.status === 'approved' && d.authority === 'workflow_recorded');
    const rejected = sessReport.decisions.filter((d) => d.status === 'rejected' && d.authority === 'workflow_recorded');
    const suggestions = sessReport.decisions.filter((d) => d.status === 'proposed' && d.authority === 'agent_suggestion');
    assert.equal(confirmed.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(suggestions.length, 1);
    assert.equal(suggestions[0].statement, 'Replace stored data when ID is reused');

    const text = renderHistoryReport(sessReport, { details: true });
    assert.match(text, /Decisions ·/);
    assert.match(text, /suggestion/i);
    assert.match(text, /Keep local SQLite storage/);
    assert.match(text, /Replace stored data when ID is reused/);
    for (const line of text.split('\n')) {
      assert.ok(line.length <= 100, `line exceeds 100 chars: ${line}`);
    }

    const card99 = buildCardReport(repo, { home, boardRepo: 'someone/app', cardNumber: 99 });
    assert.equal(card99.decisions?.length, 1);
    assert.equal(card99.decisions?.[0].authority, 'imported_board_marker');
  });
});
