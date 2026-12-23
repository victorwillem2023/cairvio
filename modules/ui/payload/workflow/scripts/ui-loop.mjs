// Local reverse proxy + automatic queue worker for the live UI loop (ui module). Plain Node ESM, zero external packages.
// Proxies HTTP + WebSocket upgrades to the app's dev server, injects /__kit/overlay.js into HTML responses,
// serves /__kit/prompts, /__kit/revert, and /__kit/events (SSE for live queue status + CSS hot-swap),
// and runs an automatic one-by-one worker that applies queued UI notes as soon as they are submitted.
// Usage: node workflow/scripts/ui-loop.mjs [--target http://127.0.0.1:8788] [--port 8799] [--host 127.0.0.1]
//        [--agent <claude|codex|opencode|gemini>] [--model <name>] [--no-worker] [--no-dev] [--no-worktree] [--allow-main]
import '../tools/lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { existsSync, watch } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchesAny } from '../tools/lib/glob.mjs';
import { overlayScript } from './ui-loop-overlay.mjs';
import { ensureDevServer, ensureUiWorktree, resolveTargetUrl } from './ui-loop-launch.mjs';
import {
  claimNext,
  enqueuePrompt,
  listQueue,
  markDone,
  markNeedsCard,
  queueFilePath,
  readQueue,
  readUiLoopConfig,
  restoreCheckpoint,
  revertTo,
  writeQueue,
} from './ui-loop-queue.mjs';
import { inMode } from '../tools/lib/standalone.mjs';

export const OVERLAY_TAG = '<script src="/__kit/overlay.js"></script>';
export const WORKER_AGENTS = ['agy', 'gemini', 'codex', 'opencode', 'claude'];
export const DEFAULT_WORKER_MODELS = { agy: 'gemini-4-hydrogen-low' };
const WIN = process.platform === 'win32';

/** Parses CLI arguments for ui-loop.mjs. */
export function parseUiLoopArgs(argv) {
  const opts = {
    target: 'http://127.0.0.1:8788',
    targetExplicit: false,
    port: 8799,
    portExplicit: false,
    host: '127.0.0.1',
    allowMain: false,
    worker: true,
    dev: true,
    worktree: true,
    agent: undefined,
    model: undefined,
  };
  const val = (i, name) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`--${name} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--allow-main') { opts.allowMain = true; continue; }
    if (a === '--no-worker') { opts.worker = false; continue; }
    if (a === '--no-dev') { opts.dev = false; continue; }
    if (a === '--no-worktree') { opts.worktree = false; continue; }
    if (a === '--target') { opts.target = val(i++, 'target'); opts.targetExplicit = true; continue; }
    if (a === '--host') { opts.host = val(i++, 'host'); continue; }
    if (a === '--agent') { opts.agent = val(i++, 'agent'); continue; }
    if (a === '--model') { opts.model = val(i++, 'model'); continue; }
    if (a === '--port') {
      const raw = val(i++, 'port');
      const n = Number(raw);
      if (!/^\d+$/.test(raw) || n < 0 || n > 65535) throw new Error(`--port must be 0..65535, not "${raw}"`);
      opts.port = n;
      opts.portExplicit = true;
      continue;
    }
    throw new Error(`Unknown option ${a}`);
  }
  let parsed;
  try { parsed = new URL(opts.target); } catch { throw new Error(`Invalid --target URL "${opts.target}"`); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`--target must be http:// or https://, not "${opts.target}"`);
  }
  return opts;
}

/** Injects the overlay script tag into an HTML document (idempotent). */
export function injectOverlay(html) {
  if (html.includes('/__kit/overlay.js')) return html;
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${OVERLAY_TAG}</body>`);
  if (/<\/html>/i.test(html)) return html.replace(/<\/html>/i, `${OVERLAY_TAG}</html>`);
  return `${html}${OVERLAY_TAG}`;
}

/** Derives concrete root directories to watch from a list of glob patterns. */
export function watchRootsForGlobs(cwd, globs) {
  const dirs = new Set();
  for (const g of globs ?? []) {
    const norm = String(g).replace(/\\/g, '/').replace(/^\.\//, '');
    const cut = norm.search(/[*?{]/);
    const prefix = cut === -1 ? dirname(norm) : norm.slice(0, cut).replace(/\/$/, '');
    const full = resolve(cwd, prefix || '.');
    if (existsSync(full)) dirs.add(full);
  }
  return [...dirs];
}

/** Builds the prompt handed to the automatic UI worker for one queued item. */
export function buildWorkerPrompt(item, { uiPaths, targetUrl }) {
  const ctx = item.context ?? {};
  const lines = [
    `Apply UI/UX note #${item.id} from the live UI loop.`,
    '',
    `Note: ${item.prompt}`,
    '',
    `Allowed files (ui.paths): ${uiPaths.join(', ')}`,
    'Guardrails:',
    '- Edit ONLY files matching ui.paths above.',
    '- Do NOT hack around core, pipeline, server, or API changes in the UI. If this note needs changes outside ui.paths, make no edits and reply with a single line: NEEDS_CARD: <short reason>',
    inMode`- If you genuinely need to inspect rendered pixels, you may run: node workflow/scripts/shots.mjs ${ctx.url || targetUrl}`,
    '- Keep changes minimal and focused. When done, reply with one short sentence describing what changed.',
  ];
  if (ctx.selector || ctx.html || ctx.styles || ctx.bbox) {
    lines.push('', 'Picked element:');
    if (ctx.selector) lines.push(`- Selector: ${ctx.selector}`);
    if (ctx.tag) lines.push(`- Tag: <${ctx.tag}>${ctx.classes?.length ? ` classes=[${ctx.classes.join(', ')}]` : ''}`);
    if (ctx.bbox) lines.push(`- Box: x=${ctx.bbox.x}, y=${ctx.bbox.y}, w=${ctx.bbox.width}, h=${ctx.bbox.height}`);
    if (ctx.text) lines.push(`- Text: ${ctx.text}`);
    if (ctx.html) lines.push(`- HTML: ${ctx.html}`);
    if (ctx.styles) lines.push(`- Computed styles: ${JSON.stringify(ctx.styles)}`);
  }
  if (ctx.url || ctx.viewport) {
    lines.push('', `Page: ${ctx.url || targetUrl}${ctx.viewport ? ` (${ctx.viewport.width}x${ctx.viewport.height})` : ''}`);
  }
  if (ctx.consoleErrors?.length) {
    lines.push(`Recent console errors: ${ctx.consoleErrors.join(' | ')}`);
  }
  if (ctx.appContext !== undefined) {
    lines.push(`App context: ${JSON.stringify(ctx.appContext)}`);
  }
  return lines.join('\n');
}

/** CLI arguments for spawning a UI worker agent. */
export function workerCliArgs(cmd, model, opts = {}) {
  const base = String(cmd ?? '').replace(/^.*[\\/]/, '').replace(/\.(?:exe|cmd|ps1|bat)$/i, '').toLowerCase();
  const resolvedModel = model ?? DEFAULT_WORKER_MODELS[base];
  const m = resolvedModel ? ['--model', resolvedModel] : [];
  if (base === 'agy') {
    const resume = opts.sessionId ? ['--resume', opts.sessionId] : [];
    return ['--dangerously-skip-permissions', '--disable-slash-commands', '--output-format', 'json', ...m, ...resume, '--print', opts.prompt ?? ''];
  }
  if (base === 'claude') return ['-p', ...m, '--max-turns', '25', '--allowedTools', inMode`Read,Edit,Write,Grep,Glob,Bash(node workflow/scripts/shots.mjs:*)`];
  if (base === 'codex') {
    if (opts.sessionId) return ['exec', 'resume', opts.sessionId, '--dangerously-bypass-approvals-and-sandbox', ...m, '-'];
    return ['exec', '--dangerously-bypass-approvals-and-sandbox', ...m, '-'];
  }
  if (base === 'opencode') return ['run', ...m];
  if (base === 'gemini') return [...m, '-p', ''];
  return ['-p', ...m];
}

function hasCli(cmd, pre = []) {
  try { return spawnSync(cmd, [...pre, '--version'], { stdio: 'ignore', shell: WIN, windowsHide: true }).status === 0; } catch { return false; }
}

function pickWorkerAgent(explicit) {
  const chosen = String(explicit ?? process.env.KIT_UI_LOOP_AGENT ?? '').trim();
  if (chosen) {
    const [cmd, ...pre] = chosen.split(' ');
    return hasCli(cmd, pre) ? chosen : null;
  }
  return WORKER_AGENTS.find((a) => hasCli(a)) ?? null;
}

function runAgentCli(agent, model, prompt, cwd, sessionId, onChild) {
  const [cmd, ...pre] = agent.split(' ');
  const base = String(cmd ?? '').replace(/^.*[\\/]/, '').replace(/\.(?:exe|cmd|ps1|bat)$/i, '').toLowerCase();
  const rawArgs = [...pre, ...workerCliArgs(cmd, model, { sessionId, prompt })];
  const useShell = WIN && base !== 'agy';
  const quote = (a) => (useShell && /[\s"&|<>^()*]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  const args = rawArgs.map(quote);
  return new Promise((ok, fail) => {
    const child = spawn(cmd, args, { cwd, shell: useShell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    onChild(child);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', fail);
    child.on('close', (code) => {
      let text = stdout.trim();
      let nextSessionId = sessionId;
      if (base === 'agy' && text) {
        try {
          const parsed = JSON.parse(text);
          if (typeof parsed.conversation_id === 'string' && parsed.conversation_id) nextSessionId = parsed.conversation_id;
          if (typeof parsed.response === 'string') text = parsed.response.trim();
          if (Array.isArray(parsed.denied_actions) && parsed.denied_actions.length && !text) {
            return ok({
              code: 1,
              stdout: '',
              stderr: `Denied actions: ${parsed.denied_actions.map((a) => a.display_name || a.action).join(', ')}`,
              sessionId: nextSessionId,
            });
          }
        } catch { /* non-JSON output */ }
      } else if (base === 'codex') {
        const m = /session id:\s*([a-zA-Z0-9-]+)/i.exec(stderr || stdout);
        if (m) nextSessionId = m[1];
      }
      ok({ code: code ?? 1, stdout: text, stderr: stderr.trim(), sessionId: nextSessionId });
    });
    if (base === 'agy') child.stdin.end();
    else child.stdin.end(prompt);
  });
}

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 512 * 1024) {
  return new Promise((ok, fail) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) { fail(new Error('Request body too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) { ok({}); return; }
      try { ok(JSON.parse(text)); } catch { fail(new Error('Invalid JSON body')); }
    });
    req.on('error', fail);
  });
}

function proxyHttp(req, res, targetUrl) {
  const client = targetUrl.protocol === 'https:' ? https : http;
  const headers = { ...req.headers, host: targetUrl.host, 'accept-encoding': 'identity' };
  const upReq = client.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: req.url,
      headers,
    },
    (upRes) => {
      const ct = String(upRes.headers['content-type'] ?? '');
      const ce = String(upRes.headers['content-encoding'] ?? '');
      const isHtml = ct.toLowerCase().includes('text/html') && (!ce || ce === 'identity');
      const outHeaders = { ...upRes.headers };
      if (typeof outHeaders.location === 'string' && outHeaders.location.startsWith(targetUrl.origin)) {
        outHeaders.location = outHeaders.location.slice(targetUrl.origin.length) || '/';
      }
      if (!isHtml) {
        res.writeHead(upRes.statusCode ?? 502, outHeaders);
        upRes.pipe(res);
        return;
      }
      const chunks = [];
      upRes.on('data', (c) => chunks.push(c));
      upRes.on('end', () => {
        const html = injectOverlay(Buffer.concat(chunks).toString('utf8'));
        const buf = Buffer.from(html, 'utf8');
        delete outHeaders['content-length'];
        delete outHeaders['content-encoding'];
        delete outHeaders['transfer-encoding'];
        delete outHeaders.etag;
        outHeaders['content-length'] = String(buf.length);
        outHeaders['cache-control'] = 'no-cache';
        res.writeHead(upRes.statusCode ?? 200, outHeaders);
        res.end(buf);
      });
    },
  );
  upReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`UI loop proxy could not reach ${targetUrl.origin}: ${err.message}`);
    } else {
      res.end();
    }
  });
  req.pipe(upReq);
}

function proxyUpgrade(req, socket, head, targetUrl) {
  const isTls = targetUrl.protocol === 'https:';
  const port = Number(targetUrl.port) || (isTls ? 443 : 80);
  const onConnect = () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i];
      const v = k.toLowerCase() === 'host' ? targetUrl.host : req.rawHeaders[i + 1];
      lines.push(`${k}: ${v}`);
    }
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head?.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  };
  const upstream = isTls
    ? tls.connect({ port, host: targetUrl.hostname, servername: targetUrl.hostname }, onConnect)
    : net.connect(port, targetUrl.hostname, onConnect);
  const teardown = () => { try { upstream.destroy(); } catch {} try { socket.destroy(); } catch {} };
  upstream.on('error', teardown);
  socket.on('error', teardown);
  upstream.on('close', () => { try { socket.end(); } catch {} });
  socket.on('close', () => { try { upstream.end(); } catch {} });
}

function isSameOriginJsonPost(req, allowedOrigins) {
  const ct = String(req.headers['content-type'] ?? '').toLowerCase();
  if (!ct.startsWith('application/json')) return { ok: false, error: 'Content-Type must be application/json' };
  const sfs = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
  if (sfs && sfs !== 'same-origin' && sfs !== 'none') return { ok: false, error: 'Cross-origin request rejected' };
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.has(String(origin).toLowerCase())) {
    return { ok: false, error: `Cross-origin request from ${origin} rejected` };
  }
  return { ok: true };
}

/** Starts the UI loop reverse proxy, SSE stream, CSS/queue watchers, and optional automatic queue worker. */
export async function startUiLoop(options = {}) {
  const cwd = resolve(options.cwd ?? process.cwd());
  const targetUrl = new URL(options.target ?? 'http://127.0.0.1:8788');
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 8799;
  const allowMain = Boolean(options.allowMain);
  const cfg = readUiLoopConfig(cwd);
  const cssWatch = options.cssWatch ?? cfg.cssWatch;
  const overlayJs = Buffer.from(overlayScript(), 'utf8');
  const workerEnabled = options.worker !== false;
  const workerRunner = options.workerRunner;
  const workerAgent = workerEnabled && !workerRunner ? pickWorkerAgent(options.agent) : null;
  const workerModel = options.model ?? process.env.KIT_UI_LOOP_MODEL;

  const sseClients = new Set();
  const broadcast = (event, payload) => {
    const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try { client.write(msg); } catch { sseClients.delete(client); }
    }
  };

  const broadcastQueue = () => {
    try { broadcast('queue', listQueue(cwd)); } catch { /* not a git repo or transient read */ }
  };

  let closed = false;
  let workerBusy = false;
  let activeChild = null;
  let activeItemId = null;
  let activeDone = null;
  let workerSessionId = undefined;

  const stopActiveWorker = async () => {
    if (activeChild) {
      try { activeChild.kill(); } catch {}
    }
    if (activeDone) {
      try { await activeDone; } catch {}
    }
  };

  const drainQueue = async () => {
    if (closed || workerBusy || !workerEnabled || (!workerRunner && !workerAgent)) return;
    workerBusy = true;
    try {
      while (!closed) {
        let item;
        try { item = claimNext(cwd, { allowMain }); } catch { break; }
        if (!item) break;
        activeItemId = item.id;
        broadcastQueue();
        const prompt = buildWorkerPrompt(item, { uiPaths: cfg.paths, targetUrl: targetUrl.origin });
        let out;
        let finishActive;
        activeDone = new Promise((ok) => { finishActive = ok; });
        try {
          out = workerRunner
            ? await workerRunner(item, prompt)
            : await runAgentCli(workerAgent, workerModel, prompt, cwd, workerSessionId, (c) => { activeChild = c; });
          if (out?.sessionId) workerSessionId = out.sessionId;
        } catch (err) {
          out = { code: 1, stdout: '', stderr: err.message };
        } finally {
          activeChild = null;
          activeItemId = null;
          finishActive();
          activeDone = null;
        }
        if (closed) break;
        const latest = readQueue(cwd).items.find((x) => x.id === item.id);
        if (!latest || latest.status !== 'working') continue;
        const text = String(out?.stdout ?? '').trim();
        const needsMatch = /^NEEDS_CARD:\s*(.+)$/m.exec(text);
        if (needsMatch) {
          markNeedsCard(cwd, item.id, needsMatch[1].trim(), { allowMain, revert: true, revertAll: true });
          broadcast('css', { file: 'revert', ts: Date.now() });
        } else if (out && out.code && out.code !== 0) {
          const detail = (text || out.stderr || 'no output').split(/\r?\n/).filter(Boolean).pop()?.slice(0, 180) ?? 'no output';
          markNeedsCard(cwd, item.id, `Worker (${workerAgent ?? 'custom'}) failed (exit ${out.code}): ${detail}`, { allowMain, revert: true, revertAll: true });
          broadcast('css', { file: 'revert', ts: Date.now() });
        } else {
          const summary = text.split(/\r?\n/).filter(Boolean).pop()?.slice(0, 160);
          try {
            markDone(cwd, item.id, { summary });
          } catch (guardErr) {
            markNeedsCard(cwd, item.id, guardErr.message, { allowMain, revert: true, revertAll: true });
            broadcast('css', { file: 'revert', ts: Date.now() });
          }
        }
        broadcastQueue();
      }
    } finally {
      workerBusy = false;
    }
  };

  const watchers = [];
  let cssTimer = null;
  for (const dir of watchRootsForGlobs(cwd, cssWatch)) {
    try {
      const w = watch(dir, { recursive: true }, (_evt, filename) => {
        if (!filename) return;
        const rel = relative(cwd, join(dir, String(filename))).replace(/\\/g, '/');
        if (!matchesAny(rel, cssWatch)) return;
        clearTimeout(cssTimer);
        cssTimer = setTimeout(() => broadcast('css', { file: rel, ts: Date.now() }), 80);
      });
      w.on('error', () => { /* ignore transient watch errors */ });
      watchers.push(w);
    } catch { /* directory may not exist yet */ }
  }

  let queueTimer = null;
  try {
    const qFile = queueFilePath(cwd);
    const qDir = dirname(qFile);
    const qName = relative(qDir, qFile);
    const qw = watch(qDir, (_evt, filename) => {
      if (filename && String(filename) !== qName) return;
      clearTimeout(queueTimer);
      queueTimer = setTimeout(broadcastQueue, 50);
    });
    qw.on('error', () => { /* ignore */ });
    watchers.push(qw);
  } catch { /* ignore if not in a git repo */ }

  const heartbeat = setInterval(() => {
    for (const client of sseClients) {
      try { client.write(': ping\n\n'); } catch { sseClients.delete(client); }
    }
  }, 25000);
  heartbeat.unref?.();

  let allowedOrigins = new Set();

  const server = http.createServer(async (req, res) => {
    const urlPath = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (urlPath === '/__kit/overlay.js' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Content-Length': String(overlayJs.length),
        'Cache-Control': 'no-store',
      });
      res.end(overlayJs);
      return;
    }
    if (urlPath === '/__kit/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      sseClients.add(res);
      try { res.write(`event: queue\ndata: ${JSON.stringify(listQueue(cwd))}\n\n`); } catch { /* ignore */ }
      req.on('close', () => sseClients.delete(res));
      return;
    }
    if (urlPath === '/__kit/prompts' && req.method === 'GET') {
      try { sendJson(res, 200, { ...listQueue(cwd), cwd, target: targetUrl.origin }); } catch (e) { sendJson(res, 500, { error: e.message }); }
      return;
    }
    if (urlPath === '/__kit/prompts' && req.method === 'POST') {
      const check = isSameOriginJsonPost(req, allowedOrigins);
      if (!check.ok) { sendJson(res, 403, { error: check.error }); return; }
      try {
        const body = await readJsonBody(req);
        const item = enqueuePrompt(cwd, body);
        broadcastQueue();
        void drainQueue();
        sendJson(res, 201, item);
      } catch (e) {
        sendJson(res, 400, { error: e.message });
      }
      return;
    }
    if (urlPath === '/__kit/revert' && req.method === 'POST') {
      const check = isSameOriginJsonPost(req, allowedOrigins);
      if (!check.ok) { sendJson(res, 403, { error: check.error }); return; }
      try {
        const body = await readJsonBody(req);
        await stopActiveWorker();
        const result = revertTo(cwd, body.id, { allowMain });
        broadcastQueue();
        broadcast('css', { file: 'revert', ts: Date.now() });
        sendJson(res, 200, result);
      } catch (e) {
        sendJson(res, 400, { error: e.message });
      }
      return;
    }
    proxyHttp(req, res, targetUrl);
  });

  server.on('upgrade', (req, socket, head) => proxyUpgrade(req, socket, head, targetUrl));

  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, host, ok);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}`;
  allowedOrigins = new Set([`http://${host}:${actualPort}`.toLowerCase(), `http://localhost:${actualPort}`, `http://127.0.0.1:${actualPort}`]);

  // Pick up any prompts that were already pending before startup.
  void drainQueue();

  const close = async () => {
    closed = true;
    clearInterval(heartbeat);
    clearTimeout(cssTimer);
    clearTimeout(queueTimer);
    const interruptedId = activeItemId;
    await stopActiveWorker();
    if (interruptedId !== null) {
      try {
        const q = readQueue(cwd);
        const it = q.items.find((x) => x.id === interruptedId && x.status === 'working');
        if (it) {
          if (it.checkpoint?.tree) restoreCheckpoint(cwd, it.checkpoint.tree, null);
          it.status = 'pending';
          it.checkpoint = null;
          it.updatedAt = new Date().toISOString();
          writeQueue(cwd, q);
        }
      } catch { /* ignore cleanup errors during shutdown */ }
    }
    for (const w of watchers) { try { w.close(); } catch {} }
    for (const client of sseClients) { try { client.end(); } catch {} }
    sseClients.clear();
    await new Promise((ok) => server.close(() => ok()));
  };

  return { server, url, port: actualPort, target: targetUrl.origin, workerAgent: workerRunner ? 'custom' : workerAgent, broadcast, close };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  let opts;
  try { opts = parseUiLoopArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
  let stopDev = async () => {};
  let activeLoop = null;
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    Promise.resolve(activeLoop?.close()).finally(() => stopDev()).finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  (async () => {
    // Skip auto-worktree when --target was explicitly supplied so we never edit a new worktree while proxying another checkout.
    const wt = ensureUiWorktree(process.cwd(), {
      allowMain: opts.allowMain,
      worker: opts.worker,
      noWorktree: !opts.worktree || opts.targetExplicit,
    });
    if (wt.created) console.log(`Started UI session worktree: ${wt.cwd} (branch: ${wt.branch})`);
    else if (wt.reused) console.log(`Reusing UI session worktree: ${wt.cwd} (branch: ${wt.branch})`);
    else if (wt.error) console.log(`Note: could not auto-start UI session worktree (${wt.error}). Running on main (edits blocked; pass --allow-main to edit directly).`);

    const workDir = wt.cwd;
    const target = resolveTargetUrl(workDir, opts);
    const parsedTarget = new URL(target);
    const targetPort = Number(parsedTarget.port || (parsedTarget.protocol === 'https:' ? 443 : 80));
    const localTarget = /^(?:127\.0\.0\.1|localhost|::1|\[::1\])$/i.test(parsedTarget.hostname);
    let port = opts.port;
    if (localTarget && port > 0 && targetPort === port) {
      if (opts.portExplicit) throw new Error(`Proxy --port ${port} cannot match local --target port ${targetPort}.`);
      port = port + 1 <= 65535 ? port + 1 : port - 1;
    }

    const dev = await ensureDevServer(workDir, target, { noDev: !opts.dev, onStop: (fn) => { stopDev = fn; } });
    stopDev = dev.stop;
    if (stopping) { await stopDev(); return; }
    if (dev.started) console.log(`Started dev server at ${target}`);
    else if (dev.error) console.log(`Warning: dev server did not start (${dev.error}).`);

    let loop;
    try {
      loop = await startUiLoop({ ...opts, cwd: workDir, target, port });
    } catch (err) {
      await stopDev();
      throw err;
    }
    activeLoop = loop;
    if (stopping) { await loop.close(); await stopDev(); return; }
    const info = listQueue(workDir);
    console.log(`UI loop proxy listening at ${loop.url} -> ${loop.target}`);
    console.log(`Open: ${loop.url} (click the UI pill or press Alt+Shift+P)`);
    console.log(`Branch: ${info.branch || '(detached)'}${info.onMain && !opts.allowMain ? ' (main — edits blocked; use a session worktree or --allow-main)' : ''}`);
    console.log(`UI paths: ${info.uiPaths.join(', ')} | CSS watch: ${info.cssWatch.join(', ')}`);
    const resolvedModel = opts.model ?? process.env.KIT_UI_LOOP_MODEL ?? DEFAULT_WORKER_MODELS[loop.workerAgent];
    console.log(`Worker: ${opts.worker ? (loop.workerAgent ? `auto (${loop.workerAgent}${resolvedModel ? ` / ${resolvedModel}` : ''})` : 'idle (no agent CLI on PATH; consume via ui-loop-queue.mjs)') : 'disabled (--no-worker)'}`);
    if (wt.created || wt.reused) console.log(inMode`When done: node workflow/scripts/session.mjs --finish ${wt.branch}`);
  })().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
