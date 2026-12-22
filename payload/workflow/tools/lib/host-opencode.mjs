// OpenCode host adapter: bounded fresh run with explicit model/variant, safe prompt file transport and sanitized events.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const joinWin = (dir, name) => join(dir, name);
import { redactSecrets } from './buildrepair.mjs';

const QUOTA = /quota|rate.?limit|\b429\b|insufficient|billing|credit|out of tokens|usage limit/i;
const UNAVAILABLE = /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|model unavailable|provider.*(?:down|unavailable|inactive)|not installed|ENOENT|is not recognized|not recognized as an internal|cannot find/i;
const TIMEOUT = /timed? ?out|ETIMEDOUT|deadline exceeded/i;
const LENGTH = new Set(['length', 'max_tokens', 'max_output_tokens', 'max_tokens_reached', 'output_length']);
const finishOf = (ev) => {
  for (const key of ['finishReason', 'finish_reason', 'stopReason', 'stop_reason', 'reason']) {
    const v = ev?.[key];
    if (typeof v === 'string' && v) return v;
  }
  if (typeof ev?.finish === 'string') return ev.finish;
  return null;
};

/** Parses our adapter request into OpenCode argv (no prompt text in argv; prompt travels in a private temp file). */
export function buildOpenCodeArgs({ modelRef, promptFile, title, agent = 'build' }) {
  const safeTitle = String(title ?? 'workflow-build-loop').replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80) || 'workflow-build-loop';
  return ['run', '--model', modelRef, '--agent', agent, '--format', 'json', '--title', safeTitle, '--file', promptFile, 'Follow the attached instructions exactly.'];
}

/** Turns one OpenCode JSON event into sanitized metadata (never text, reasoning, prompts or credentials). */
export function sanitizeEvent(ev, at = Date.now()) {
  if (!ev || typeof ev !== 'object') return null;
  const type = String(ev.type ?? ev.event ?? ev.kind ?? 'event');
  const out = { at, type, sanitized: true };
  if (/step.*start/i.test(type)) out.stepStart = true;
  if (/text|message|content|assistant/i.test(type) && !/reason|think/i.test(type)) out.textEvent = true;
  const finish = finishOf(ev);
  if (finish) out.finishReason = finish;
  if (ev.reasoningLimitReached === true || ev.reasoning_limit === true) out.reasoningLimit = true;
  for (const key of ['model', 'modelId', 'modelID']) if (typeof ev[key] === 'string' && ev[key].length < 160) { out.model = ev[key]; break; }
  if (typeof ev.variant === 'string' && ev.variant.length < 80) out.variant = ev.variant;
  if (typeof ev.error === 'string') out.error = redactSecrets(ev.error).slice(0, 300);
  else if (ev.error && typeof ev.error === 'object') {
    const msg = ev.error.message ?? ev.error.code ?? ev.error.name ?? 'error';
    out.error = redactSecrets(String(msg)).slice(0, 300);
    if (ev.error.code) out.errorCode = String(ev.error.code).slice(0, 80);
  }
  if (ev.type === 'error' && typeof ev.message === 'string') out.error = redactSecrets(ev.message).slice(0, 300);
  const cap = ev.maxOutputTokens ?? ev.max_output_tokens ?? ev.maxTokens ?? ev.max_tokens ?? ev.outputLimit;
  if (typeof cap === 'number' && Number.isFinite(cap)) out.observedCap = cap;
  const usage = ev.usage ?? ev.tokens ?? ev.part?.usage ?? ev.part?.tokens;
  if (usage && typeof usage === 'object') {
    const nums = {};
    for (const k of ['input', 'output', 'reasoning', 'cacheRead', 'cacheWrite', 'total', 'totalTokens', 'input_tokens', 'output_tokens', 'reasoning_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'total_tokens']) {
      if (typeof usage[k] === 'number' && Number.isFinite(usage[k])) nums[k] = usage[k];
    }
    if (usage.cache && typeof usage.cache === 'object') {
      if (typeof usage.cache.read === 'number' && Number.isFinite(usage.cache.read) && nums.cacheRead === undefined) nums.cacheRead = usage.cache.read;
      if (typeof usage.cache.write === 'number' && Number.isFinite(usage.cache.write) && nums.cacheWrite === undefined) nums.cacheWrite = usage.cache.write;
    }
    if (Object.keys(nums).length) out.usage = nums;
  }
  if (ev.retry != null || ev.retries != null || /retry/i.test(type)) out.retry = typeof ev.retry === 'number' ? ev.retry : 1;
  return out;
}

const DECISION_FENCE_RE = /```cairvio-decision-report\s*\r?\n([\s\S]{1,16384}?)\r?\n```/g;

/** Extracts the last explicit `cairvio-decision-report` fenced JSON block from bounded assistant text, if present. */
export function extractDecisionReportFence(text) {
  let last = null;
  for (const m of String(text ?? '').matchAll(DECISION_FENCE_RE)) last = m[1];
  if (last === null) return undefined;
  try {
    return JSON.parse(last.trim());
  } catch {
    return { __malformed: true };
  }
}

function assistantTextFromEvent(ev) {
  if (!ev || typeof ev !== 'object') return '';
  const type = String(ev.type ?? ev.event ?? '');
  const role = String(ev.role ?? ev.message?.role ?? '').toLowerCase();
  if (/reason|think|user|tool|system|input/i.test(type)) return '';
  if (role && role !== 'assistant') return '';
  if (!role && !/assistant|text|delta|message/i.test(type)) return '';
  if (typeof ev.text === 'string') return ev.text;
  if (typeof ev.part?.text === 'string' && !/reason|think|tool|user/i.test(String(ev.part?.type ?? ''))) return ev.part.text;
  if (typeof ev.delta === 'string') return ev.delta;
  if (typeof ev.content === 'string') return ev.content;
  if (Array.isArray(ev.message?.content)) {
    return ev.message.content
      .filter((p) => p && p.type === 'text' && typeof p.text === 'string')
      .map((p) => p.text)
      .join('\n');
  }
  if (typeof ev.message?.content === 'string') return ev.message.content;
  return '';
}

/** Parses JSON-lines stdout into sanitized event metadata plus wire observations. */
export function parseStream(stdout) {
  const events = [];
  let nonJsonLines = 0;
  let assistantBuf = '';
  for (const line of String(stdout ?? '').split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try {
      const parsed = JSON.parse(t);
      const chunk = assistantTextFromEvent(parsed);
      if (chunk) assistantBuf = (assistantBuf + chunk).slice(-32768);
      const s = sanitizeEvent(parsed);
      if (s) events.push(s);
    } catch { nonJsonLines++; }
  }
  const finish = [...events].reverse().find((e) => e.finishReason)?.finishReason ?? null;
  const error = [...events].reverse().find((e) => e.error)?.error ?? null;
  const observedModel = [...events].reverse().find((e) => e.model)?.model ?? null;
  const observedCap = [...events].reverse().find((e) => typeof e.observedCap === 'number')?.observedCap ?? null;
  const reasoningLimit = events.some((e) => e.reasoningLimit === true || /reasoning.*limit/i.test(String(e.error ?? '')));
  const stepStarts = events.filter((e) => e.stepStart).length;
  const decisionReport = extractDecisionReportFence(assistantBuf);
  return { events, nonJsonLines, finishReason: finish, error, observedModel, observedCap, reasoningLimit, stepStarts, ...(decisionReport !== undefined ? { decisionReport } : {}) };
}

export function providerFailure({ timedOut, exitCode, signal, stderr, stdout, parsed }) {
  if (timedOut) return 'timeout';
  const failedProcess = exitCode !== 0 || Boolean(signal);
  const errorText = `${parsed?.error ?? ''}\n${stderr ?? ''}`;
  // On a clean exit, stdout holds JSON events (including assistant text); only error evidence may classify a failure.
  if (failedProcess || parsed?.error) {
    const text = failedProcess ? `${errorText}\n${stdout ?? ''}` : errorText;
    if (QUOTA.test(text)) return 'quota';
    if (TIMEOUT.test(text)) return 'timeout';
    if (UNAVAILABLE.test(text)) return 'unavailable';
  }
  if (parsed?.nonJsonLines > 0 && parsed.events.length === 0) return 'malformed';
  if (failedProcess) return 'hostFailure';
  if (!parsed?.events.length && !String(stdout ?? '').trim()) return 'malformed';
  return null;
}

function quoteWin(arg) {
  const s = String(arg);
  if (!/[\s"&|<>^()*]/.test(s)) return s;
  return '"' + s.replace(/"/g, '\\"') + '"';
}

/** Spawns the CLI without a shell where possible; on Windows .cmd wrappers fall back to a quoted cmd.exe line. */
export function startProcess(bin, args, opts, handlers) {
  let child, settled = false, fellBack = false;
  const launch = (cmd, cmdArgs, extra = {}) => {
    const proc = spawn(cmd, cmdArgs, { cwd: opts.cwd, env: opts.env, stdio: [opts.input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'], windowsHide: true, ...extra });
    child = proc;
    if (opts.input != null) {
      proc.stdin.on('error', () => {}); // early CLI exit is reported by close
      proc.stdin.end(opts.input);
    }
    proc.stdout?.on('data', (d) => handlers.stdout?.(String(d)));
    proc.stderr?.on('data', (d) => handlers.stderr?.(String(d)));
    proc.on('error', onError);
    proc.on('close', (code, signal) => { if (!settled) { settled = true; handlers.close?.(code, signal); } });
  };
  const fallback = () => {
    fellBack = true;
    const exe = /\.(?:cmd|bat)$/i.test(bin) ? bin : bin + '.cmd';
    const inner = [quoteWin(exe), ...args.map(quoteWin)].join(' ');
    const line = '"' + inner + '"';
    try { launch(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', line], { windowsVerbatimArguments: true }); }
    catch (e) { settled = true; handlers.error?.(e); }
  };
  const onError = (err) => {
    if (settled) return;
    if (!fellBack && process.platform === 'win32' && ['ENOENT', 'EINVAL', 'UNKNOWN'].includes(err?.code)) { fallback(); return; }
    settled = true; handlers.error?.(err);
  };
  if (process.platform === 'win32' && !/\.exe$/i.test(bin)) {
    let exe = null;
    if (!/\.[a-z0-9]+$/i.test(bin)) {
      if (bin.includes('/') || bin.includes('\\')) { if (existsSync(bin + '.exe')) exe = bin + '.exe'; }
      else {
        for (const dir of String(process.env.PATH ?? '').split(';').filter(Boolean)) {
          const candidate = joinWin(dir, bin + '.exe');
          if (existsSync(candidate)) { exe = candidate; break; }
        }
      }
    }
    if (exe) {
      try { launch(exe, args, {}); }
      catch (err) { settled = true; handlers.error?.(err); }
    } else fallback();
  } else {
    try { launch(bin, args, {}); }
    catch (err) {
      if (process.platform === 'win32' && ['ENOENT', 'EINVAL', 'UNKNOWN'].includes(err?.code)) fallback();
      else { settled = true; handlers.error?.(err); }
    }
  }
  return () => {
    if (process.platform === 'win32' && child?.pid) {
      try { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* best effort */ }
    }
    try { child?.kill(); } catch { /* already gone */ }
  };
}

/**
 * Runs one bounded OpenCode implementation turn. Resolves with sanitized events and observations; never throws for a provider
 * error (the runner classifies and stops). Prompt is written to a private temp file and removed afterwards.
 */
export function runOpencode({ cwd, prompt, request, timeoutMs, title, onEvent, bin = 'opencode', env = process.env }) {
  const temp = mkdtempSync(join(tmpdir(), 'kit-loop-prompt-'));
  const promptFile = join(temp, 'instructions.txt');
  writeFileSync(promptFile, String(prompt ?? ''), { mode: 0o600 });
  const args = buildOpenCodeArgs({ modelRef: request.modelRef, promptFile, title, agent: request.agent === 'plan' ? 'plan' : 'build' });
  const started = Date.now();
  let stdout = '', stderr = '', lineBuf = '', timedOut = false, kill = null;
  const events = [];
  const nonJson = [];
  return new Promise((resolve) => {
    let completed = false;
    const finish = (code, signal, error) => {
      if (completed) return;
      completed = true;
      if (timer) clearTimeout(timer);
      try { rmSync(temp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* temp leftover */ }
      const parsed = parseStream(stdout);
      const allEvents = events.length ? events : parsed.events;
      const failure = error?.code === 'ENOENT' ? 'unavailable' : providerFailure({ timedOut, exitCode: code, signal, stderr, stdout, parsed: { ...parsed, events: allEvents } });
      const finishReason = parsed.finishReason;
      const truncated = !failure && (LENGTH.has(finishReason) || /length|max_tokens|truncated/i.test(String(parsed.error ?? '')));
      resolve({
        ok: !failure && !truncated, exitCode: code, signal: signal ?? null, timedOut, failure, finishReason,
        truncated, events: allEvents, observedModel: parsed.observedModel, observedCap: parsed.observedCap,
        reasoningLimit: parsed.reasoningLimit, stepStarts: parsed.stepStarts, usage: allEvents.filter((e) => e.usage).map((e) => e.usage),
        ...(parsed.decisionReport !== undefined ? { decisionReport: parsed.decisionReport } : {}),
        error: error ? String(error.code ?? error.message).slice(0, 120) : null, stderrTail: redactSecrets(String(stderr).slice(-500)),
        seconds: (Date.now() - started) / 1000,
      });
    };
    let timer = null;
    kill = startProcess(bin, args, { cwd, env: { ...env } }, {
      stdout: (chunk) => {
        stdout += chunk;
        lineBuf += chunk;
        let idx;
        while ((idx = lineBuf.indexOf('\n')) >= 0) {
          const line = lineBuf.slice(0, idx); lineBuf = lineBuf.slice(idx + 1);
          const t = line.trim();
          if (!t) continue;
          try { const s = sanitizeEvent(JSON.parse(t)); if (s) { events.push(s); onEvent?.(s); } } catch { nonJson.push(t); }
        }
      },
      stderr: (chunk) => { stderr += chunk; if (stderr.length > 20000) stderr = stderr.slice(-20000); },
      error: (err) => finish(null, null, err),
      close: (code, signal) => { if (lineBuf.trim()) { try { const s = sanitizeEvent(JSON.parse(lineBuf.trim())); if (s) { events.push(s); onEvent?.(s); } } catch { /* partial line at exit */ } } finish(code, signal, null); },
    });
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => { timedOut = true; kill?.(); finish(null, null, null); }, timeoutMs);
      if (timer.unref) timer.unref();
    }
  });
}
