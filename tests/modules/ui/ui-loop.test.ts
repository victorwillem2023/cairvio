// Live UI loop (workflow/scripts/ui-loop.mjs, ui-loop-queue.mjs, ui-loop-overlay.mjs):
// HTML injection, UI-path guardrails, main-branch refusal, queue lifecycle, git write-tree checkpoint/revert,
// HTTP proxy + SSE + CSS hot-swap, and automatic one-by-one queue worker.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  OVERLAY_TAG,
  buildWorkerPrompt,
  injectOverlay,
  parseUiLoopArgs,
  startUiLoop,
} from '../../../modules/ui/payload/workflow/scripts/ui-loop.mjs';
import {
  ensureDevServer,
  ensureUiWorktree,
  readEnvPort,
  resolveTargetUrl,
} from '../../../modules/ui/payload/workflow/scripts/ui-loop-launch.mjs';
import {
  claimNext,
  enqueuePrompt,
  isUiPath,
  markDone,
  markNeedsCard,
  partitionUiPaths,
  queueFilePath,
  revertTo,
} from '../../../modules/ui/payload/workflow/scripts/ui-loop-queue.mjs';

function git(args: string[], cwd: string) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
}

function makeTempRepo(branch = 'session/ui-polish') {
  const dir = mkdtempSync(join(tmpdir(), 'ui-loop-test-'));
  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.name', 'Test'], dir);
  git(['config', 'user.email', 'test@example.com'], dir);
  git(['config', 'core.autocrlf', 'false'], dir); // Windows git may restore a file with \r\n otherwise
  mkdirSync(join(dir, 'src/web/css'), { recursive: true });
  mkdirSync(join(dir, 'src/core'), { recursive: true });
  writeFileSync(join(dir, 'src/web/app.ts'), 'export const label = "v1";\n');
  writeFileSync(join(dir, 'src/web/css/01-base.css'), 'body { color: #111; }\n');
  writeFileSync(join(dir, 'src/core/engine.ts'), 'export const core = 1;\n');
  git(['add', '.'], dir);
  git(['commit', '-q', '-m', 'init'], dir);
  if (branch !== 'main') git(['checkout', '-q', '-b', branch], dir);
  return dir;
}

describe('live UI loop', () => {
  it('injects the overlay script once before </body>', () => {
    const html = '<!doctype html><html><body><h1>Hi</h1></body></html>';
    const injected = injectOverlay(html);
    assert.equal(injected, `<!doctype html><html><body><h1>Hi</h1>${OVERLAY_TAG}</body></html>`);
    assert.equal(injectOverlay(injected), injected, 'idempotent when already injected');
    assert.equal(injectOverlay('<html><p>hi</p></html>'), `<html><p>hi</p>${OVERLAY_TAG}</html>`);
  });

  it('parses CLI options and rejects invalid ports or targets', () => {
    const d = parseUiLoopArgs([]);
    assert.equal(d.target, 'http://127.0.0.1:8788');
    assert.equal(d.port, 8799);
    assert.equal(d.worker, true);
    const custom = parseUiLoopArgs(['--target', 'http://localhost:3000', '--port', '9000', '--no-worker', '--agent', 'claude']);
    assert.deepEqual([custom.target, custom.port, custom.worker, custom.agent], ['http://localhost:3000', 9000, false, 'claude']);
    assert.throws(() => parseUiLoopArgs(['--port', '99999']), /0\.\.65535/);
    assert.throws(() => parseUiLoopArgs(['--target', 'ftp://127.0.0.1']), /http:\/\/ or https:\/\//);
  });

  it('enforces ui.paths guardrails', () => {
    const paths = ['src/web/**', 'index.html'];
    assert.equal(isUiPath('src/web/css/01-base.css', paths), true);
    assert.equal(isUiPath('index.html', paths), true);
    assert.equal(isUiPath('src/core/engine.ts', paths), false);
    const part = partitionUiPaths(['src/web/app.ts', 'src/core/engine.ts', 'src/web/css/01-base.css'], paths);
    assert.deepEqual(part.inside, ['src/web/app.ts', 'src/web/css/01-base.css']);
    assert.deepEqual(part.outside, ['src/core/engine.ts']);
  });

  it('refuses edits and reverts on main by default', () => {
    const dir = makeTempRepo('main');
    try {
      enqueuePrompt(dir, { prompt: 'Tighten header padding' });
      assert.throws(() => claimNext(dir), /Refusing UI loop edit on "main"/);
      assert.throws(() => revertTo(dir), /Refusing UI loop edit on "main"/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('snapshots with git write-tree, validates ui.paths, and reverts cleanly without polluting git log', () => {
    const dir = makeTempRepo('session/ui-tweak');
    try {
      const commitsBefore = git(['rev-list', '--count', 'HEAD'], dir);
      const q1 = enqueuePrompt(dir, { prompt: 'Change label to v2 and add badge css' });
      const q2 = enqueuePrompt(dir, { prompt: 'Change label to v3' });
      assert.equal(existsSync(queueFilePath(dir)), true);
      assert.equal(git(['status', '--porcelain'], dir), '', 'queue file stays untracked inside git dir');

      // Step 1: claim, edit existing UI file + add new UI file, mark done
      const c1 = claimNext(dir);
      assert.equal(c1?.id, q1.id);
      assert.ok(c1?.checkpoint?.tree);
      writeFileSync(join(dir, 'src/web/app.ts'), 'export const label = "v2";\n');
      writeFileSync(join(dir, 'src/web/css/99-badge.css'), '.badge { color: red; }\n');
      const d1 = markDone(dir, q1.id, { summary: 'Updated label and added badge css' });
      assert.equal(d1.status, 'done');
      assert.deepEqual(d1.files.sort(), ['src/web/app.ts', 'src/web/css/99-badge.css']);

      // Step 2: claim, edit UI file + accidentally edit non-UI file -> guardrail refuses markDone
      const c2 = claimNext(dir);
      assert.equal(c2?.id, q2.id);
      writeFileSync(join(dir, 'src/web/app.ts'), 'export const label = "v3";\n');
      writeFileSync(join(dir, 'src/core/engine.ts'), 'export const core = 2;\n');
      assert.throws(() => markDone(dir, q2.id), /outside ui\.paths \(src\/core\/engine\.ts\)/);

      // Revert to before #1: restores src/web/app.ts to v1, removes 99-badge.css, leaves src/core/engine.ts intact
      const rev = revertTo(dir, q1.id);
      assert.deepEqual(rev.revertedIds, [q1.id, q2.id]);
      assert.equal(readFileSync(join(dir, 'src/web/app.ts'), 'utf8'), 'export const label = "v1";\n');
      assert.equal(existsSync(join(dir, 'src/web/css/99-badge.css')), false, 'newly created UI file removed');
      assert.equal(readFileSync(join(dir, 'src/core/engine.ts'), 'utf8'), 'export const core = 2;\n', 'non-UI file untouched');
      assert.equal(git(['rev-list', '--count', 'HEAD'], dir), commitsBefore, 'git log untouched');

      // Needs-card lifecycle
      const q3 = enqueuePrompt(dir, { prompt: 'Add new server endpoint for saved routes' });
      const nc = markNeedsCard(dir, q3.id, 'Requires API + database changes outside src/web');
      assert.equal(nc.status, 'needs-card');
      assert.match(nc.reason ?? '', /API/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('proxies HTML with overlay injection, serves /__kit endpoints, and runs the automatic queue worker', async () => {
    const dir = makeTempRepo('session/ui-proxy');
    const upstream = http.createServer((req, res) => {
      if (req.url === '/styles.css') {
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
        res.end(readFileSync(join(dir, 'src/web/css/01-base.css'), 'utf8'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><link rel="stylesheet" href="/styles.css"></head><body><main>App</main></body></html>');
    });
    await new Promise<void>((ok) => upstream.listen(0, '127.0.0.1', ok));
    const upAddr = upstream.address();
    const upPort = typeof upAddr === 'object' && upAddr ? upAddr.port : 0;

    const handled: number[] = [];
    let allHandled!: () => void;
    const bothDone = new Promise<void>((ok) => { allHandled = ok; });

    const loop = await startUiLoop({
      cwd: dir,
      target: `http://127.0.0.1:${upPort}`,
      port: 0,
      workerRunner: async (item, prompt) => {
        handled.push(item.id);
        assert.match(prompt, new RegExp(`note #${item.id}`));
        if (item.prompt.includes('pipeline')) {
          return { code: 0, stdout: 'NEEDS_CARD: Needs route pipeline support' };
        }
        writeFileSync(join(dir, 'src/web/css/01-base.css'), 'body { color: #222; }\n');
        return { code: 0, stdout: 'Darkened body text color' };
      },
    });

    try {
      // 1. HTML injection + overlay script
      const html = await (await fetch(`${loop.url}/`)).text();
      assert.ok(html.includes(OVERLAY_TAG), 'HTML response includes overlay script tag');
      const overlayRes = await fetch(`${loop.url}/__kit/overlay.js`);
      assert.equal(overlayRes.status, 200);
      assert.ok((await overlayRes.text()).includes('__kit-ui-loop-host'));

      // 2. Non-HTML passthrough
      const css = await (await fetch(`${loop.url}/styles.css`)).text();
      assert.equal(css, 'body { color: #111; }\n');

      // 3. Reject cross-origin or non-JSON POSTs to /__kit/prompts
      const csrfRes = await fetch(`${loop.url}/__kit/prompts`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain', Origin: 'https://evil.example' },
        body: JSON.stringify({ prompt: 'hijack' }),
      });
      assert.equal(csrfRes.status, 403);

      // 4. Open SSE stream BEFORE submitting prompts and assert on delivered SSE queue payloads
      const sseDone = new Promise<void>((ok, fail) => {
        const req = http.get(`${loop.url}/__kit/events`, (res) => {
          let buf = '';
          res.on('data', (chunk) => {
            buf += chunk.toString('utf8');
            const blocks = buf.split('\n\n');
            buf = blocks.pop() ?? '';
            for (const block of blocks) {
              if (!block.includes('event: queue')) continue;
              const dataLine = block.split('\n').find((l) => l.startsWith('data: '));
              if (!dataLine) continue;
              const payload = JSON.parse(dataLine.slice(6));
              const items = payload.items ?? [];
              if (items.length === 2 && items[0].status === 'done' && items[1].status === 'needs-card') {
                res.destroy();
                allHandled();
                ok();
              }
            }
          });
          res.on('error', fail);
        });
        req.on('error', fail);
      });

      // Submit two prompts via HTTP -> worker processes them automatically one-by-one
      const r1 = await fetch(`${loop.url}/__kit/prompts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Darken body text', context: { selector: 'body' } }),
      });
      assert.equal(r1.status, 201);
      const r2 = await fetch(`${loop.url}/__kit/prompts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Add elevation filter in pipeline' }),
      });
      assert.equal(r2.status, 201);

      await sseDone;
      await bothDone;

      assert.deepEqual(handled, [1, 2]);
      assert.equal(readFileSync(join(dir, 'src/web/css/01-base.css'), 'utf8'), 'body { color: #222; }\n');

      // 4. Revert via HTTP restores CSS
      const revRes = await fetch(`${loop.url}/__kit/revert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(revRes.status, 200);
      assert.equal(readFileSync(join(dir, 'src/web/css/01-base.css'), 'utf8'), 'body { color: #111; }\n');

      // 5. Worker prompt builder includes picked element details
      const samplePrompt = buildWorkerPrompt(
        {
          id: 9, prompt: 'Tighter gap', status: 'working', createdAt: '', updatedAt: '',
          context: { selector: '.toolbar', html: '<div class="toolbar"></div>', styles: { gap: '12px' } },
          checkpoint: { tree: 'abc' }, files: [], reason: null, summary: null,
        },
        { uiPaths: ['src/web/**'], targetUrl: loop.target },
      );
      assert.match(samplePrompt, /\.toolbar/);
      assert.match(samplePrompt, /NEEDS_CARD:/);
    } finally {
      await loop.close();
      await new Promise<void>((ok) => upstream.close(() => ok()));
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads .env PORT, auto-starts dev server when absent, and respects launch flags', async () => {
    const dir = makeTempRepo('session/ui-launch');
    try {
      assert.equal(readEnvPort(dir), undefined);
      assert.equal(resolveTargetUrl(dir, parseUiLoopArgs([])), 'http://127.0.0.1:8788');
      writeFileSync(join(dir, '.env'), 'PORT="4317"\n');
      assert.equal(readEnvPort(dir), 4317);
      assert.equal(resolveTargetUrl(dir, parseUiLoopArgs([])), 'http://127.0.0.1:4317');
      assert.equal(
        resolveTargetUrl(dir, parseUiLoopArgs(['--target', 'http://127.0.0.1:9999'])),
        'http://127.0.0.1:9999',
      );
      const flags = parseUiLoopArgs(['--no-dev', '--no-worktree']);
      assert.deepEqual([flags.dev, flags.worktree], [false, false]);

      // Auto-start dev server on a free port, verify it answers, then stop cleanly
      const probe = http.createServer();
      await new Promise<void>((ok) => probe.listen(0, '127.0.0.1', ok));
      const freePort = (probe.address() as { port: number }).port;
      await new Promise<void>((ok) => probe.close(() => ok()));

      writeFileSync(join(dir, 'dev-srv.cjs'), `require('http').createServer((q,s)=>s.end('dev-ok')).listen(Number(process.env.PORT),'127.0.0.1');`);
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'node dev-srv.cjs' } }));
      const target = `http://127.0.0.1:${freePort}`;
      const dev = await ensureDevServer(dir, target, { timeoutMs: 10000 });
      try {
        assert.equal(dev.started, true, dev.error);
        assert.equal(await (await fetch(target)).text(), 'dev-ok');
        const again = await ensureDevServer(dir, target);
        assert.equal(again.started, false);
        assert.equal(again.alreadyRunning, true);
      } finally {
        await dev.stop();
      }
      let stillListening = true;
      for (let i = 0; i < 15 && stillListening; i++) {
        try { await fetch(target, { signal: AbortSignal.timeout(300) }); } catch { stillListening = false; break; }
        await new Promise((r) => setTimeout(r, 100)); // wait-ok: polling socket close after dev.stop()
      }
      assert.equal(stillListening, false, 'dev server stopped after dev.stop()');
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    }
  });

  it('auto-creates and reuses a ui-loop worktree when launched on main with session.mjs', () => {
    const dir = makeTempRepo('main');
    const wtDir = join(realpathSync(dir), '..', `ui-wt-${Date.now()}`); // git says the real name of a folder
    try {
      // Without session.mjs, stays on main without failing
      const noSess = ensureUiWorktree(dir);
      assert.equal(noSess.created, false);
      assert.equal(noSess.cwd, dir);

      // With --allow-main or --no-worktree, skips auto-worktree even if session.mjs exists
      mkdirSync(join(dir, 'workflow/scripts'), { recursive: true });
      writeFileSync(
        join(dir, 'workflow/scripts/session.mjs'),
        `import { execFileSync } from 'node:child_process';
const topic = process.argv[2];
const target = ${JSON.stringify(wtDir)};
execFileSync('git', ['worktree', 'add', '-q', '-b', topic, target, 'main'], { cwd: process.cwd() });
console.log('  folder: ' + target);`,
      );
      assert.equal(ensureUiWorktree(dir, { allowMain: true }).created, false);
      assert.equal(ensureUiWorktree(dir, { noWorktree: true }).created, false);

      // First launch on main creates the ui-loop worktree
      const created = ensureUiWorktree(dir);
      assert.equal(created.created, true, created.error);
      assert.equal(created.branch, 'ui-loop');
      assert.equal(created.cwd, wtDir);

      // Second launch on main reuses the existing ui-loop worktree
      const reused = ensureUiWorktree(dir);
      assert.equal(reused.created, false);
      assert.equal(reused.reused, true);
      assert.equal(reused.cwd, wtDir);
    } finally {
      try { git(['worktree', 'remove', '--force', wtDir], dir); } catch { /* ignore */ }
      rmSync(wtDir, { recursive: true, force: true });
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
