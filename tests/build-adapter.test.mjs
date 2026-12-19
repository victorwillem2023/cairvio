// Host adapter and provider request controls: fake host executable, recording loopback server, offline CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runOpencode, buildOpenCodeArgs, parseStream, sanitizeEvent, providerFailure } from '../payload/workflow/tools/lib/host-opencode.mjs';
import { preflightDispatch, hostModelRef } from '../payload/workflow/tools/models.mjs';

const config = {
  models: {
    coder: { model: 'coder-model', opencode: 'local/coder', effort: 'high', local: true, timeoutSeconds: 30, variants: { high: { base: 'high-8k', raised: 'high-16k' } }, contextTokens: 32768 },
    flash: { model: 'flash-model', opencode: 'vendor/flash', effort: 'providerDefault', local: false, timeoutSeconds: 30 },
  },
  assignments: { build: 'coder', work: 'flash' },
  overrides: { repair: 'coder' },
  retry: { enabled: true, maxRetries: 2, maxMinutes: 8, targeted: { enabled: true, allowGeneratedTestRepair: true, maxFiles: 1, maxFeedbackChars: 4000, maxCompilerCorrections: 1 }, maxContinuations: 0 },
  localCoding: { maxEffort: 'high', maxOutputTokens: 8192, difficultRetry: { maxOutputTokens: 16384, maxUses: 1, on: ['outputTruncated'] } },
};
const pickRoute = (role) => ({
  role, ...config.models[role], local: config.models[role].local === true, effort: config.models[role].effort,
  effectiveEffort: config.models[role].effort === 'providerDefault' ? 'unknown' : config.models[role].effort,
  outputCap: role === 'coder' ? 8192 : undefined, outputCapReason: role === 'coder' ? 'base' : null,
  provider: config.models[role].opencode.split('/')[0], agent: 'opencode',
});

function fakeBin(dir) {
  const script = join(dir, 'fake-opencode.mjs');
  writeFileSync(script, `
import { readFileSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const at = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const modelArg = at('--model');
const promptFile = at('--file');
const prompt = readFileSync(promptFile, 'utf8');
if (process.env.FAKE_PROMPT_PATH_LOG) writeFileSync(process.env.FAKE_PROMPT_PATH_LOG, promptFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (process.env.FAKE_SLEEP) {
  console.log(JSON.stringify({ type: 'step_start' }));
  await sleep(Number(process.env.FAKE_SLEEP));
}
if (process.env.FAKE_MALFORMED) { console.log('not json at all'); process.exit(0); }
if (process.env.FAKE_ERROR) {
  console.log(JSON.stringify({ type: 'error', error: { message: process.env.FAKE_ERROR } }));
  process.exit(1);
}
if (process.env.FAKE_SLEEP) process.exit(0);
const [providerModel, variant] = modelArg.split('#');
const cfg = JSON.parse(readFileSync(process.env.FAKE_CONFIG, 'utf8'));
const v = variant ? cfg.variants[variant] : {};
const body = { model: providerModel, ...(v.reasoning_effort ? { reasoning_effort: v.reasoning_effort } : {}), ...(v.max_tokens ? { max_tokens: v.max_tokens } : {}) };
await fetch(process.env.FAKE_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
console.log(JSON.stringify({ type: 'step_start' }));
console.log(JSON.stringify({ type: 'text', content: 'SECRET_PROMPT_TOKEN ' + prompt, reasoning: 'PRIVATE_REASONING' }));
if (process.env.FAKE_TEXT_TIMEOUT) console.log(JSON.stringify({ type: 'text', content: 'added timeout handling and quota credits; not installed check' }));
console.log(JSON.stringify({ type: 'finish', finish_reason: 'stop', model: process.env.FAKE_OBSERVED_MODEL || providerModel }));
`);
  if (process.platform === 'win32') {
    const cmd = join(dir, 'opencode.cmd');
    writeFileSync(cmd, `@echo off\r\nnode "${script}" %*\r\n`);
    return { bin: join(dir, 'opencode'), script };
  }
  const bin = join(dir, 'opencode');
  writeFileSync(bin, `#!/bin/sh\nexec node "${script}" "$@"\n`);
  chmodSync(bin, 0o755);
  return { bin, script };
}

test('adapter serializes exact provider ID, configured effort and output cap through a recording fake provider', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'kit adapter spaces '));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const recorded = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => { recorded.push({ url: req.url, headers: req.headers, body: JSON.parse(body) }); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/v1/chat/completions`;
  const { bin } = fakeBin(root);
  const cfgFile = join(root, 'variants.json');
  writeFileSync(cfgFile, JSON.stringify({ variants: { 'high-8k': { reasoning_effort: 'high', max_tokens: 8192 }, 'high-16k': { reasoning_effort: 'high', max_tokens: 16384 } } }));

  const pick = pickRoute('coder');
  const pre = preflightDispatch(pick, { retry: config.retry, localCoding: config.localCoding }, { inputText: 'implement this', difficultRetry: false });
  assert.equal(pre.ok, true);
  assert.equal(pre.request.modelRef, 'local/coder#high-8k');
  assert.equal(pre.request.outputCap, 8192);
  const raised = preflightDispatch(pick, { retry: config.retry, localCoding: config.localCoding }, { inputText: 'implement this', difficultRetry: true });
  assert.equal(raised.ok, true);
  assert.equal(raised.request.modelRef, 'local/coder#high-16k');
  assert.equal(raised.request.outputCap, 16384);
  const promptPathLog = join(root, 'prompt-path.txt');
  const env = { ...process.env, FAKE_URL: url, FAKE_CONFIG: cfgFile, FAKE_PROMPT_PATH_LOG: promptPathLog };
  const res = await runOpencode({ cwd: root, bin, prompt: 'SECRET_PROMPT_TOKEN implement this', request: pre.request, timeoutMs: 10000, title: 'test card/123', env });
  assert.equal(res.ok, true, JSON.stringify(res));
  const resRaised = await runOpencode({ cwd: root, bin, prompt: 'SECRET_PROMPT_TOKEN retry', request: raised.request, timeoutMs: 10000, title: 'test card/123', env });
  assert.equal(resRaised.ok, true, JSON.stringify(resRaised));
  assert.equal(recorded.length, 2);
  assert.deepEqual(recorded[0].body, { model: 'local/coder', reasoning_effort: 'high', max_tokens: 8192 });
  assert.deepEqual(recorded[1].body, { model: 'local/coder', reasoning_effort: 'high', max_tokens: 16384 });
  assert.equal(recorded[0].headers.authorization, undefined, 'no auth header retained or invented by adapter');
  assert.equal(JSON.stringify(recorded[0]).includes('SECRET_PROMPT_TOKEN'), false, 'prompt never sent in the provider body by this test host');
  const sanitized = JSON.stringify(res.events);
  assert.equal(sanitized.includes('SECRET_PROMPT_TOKEN'), false, 'text events never keep prompt/content');
  assert.equal(sanitized.includes('PRIVATE_REASONING'), false, 'reasoning is never logged');
  assert.ok(res.events.some((e) => e.textEvent));
  assert.equal(existsSync(readFileSync(promptPathLog, 'utf8')), false, 'private prompt file is removed after dispatch');
  assert.equal(res.observedModel, 'local/coder');
  const resTextTimeout = await runOpencode({ cwd: root, bin, prompt: 'SECRET_PROMPT_TOKEN timeout text', request: pre.request, timeoutMs: 10000, title: 'test card/123', env: { ...env, FAKE_TEXT_TIMEOUT: '1' } });
  assert.equal(resTextTimeout.ok, true, JSON.stringify(resTextTimeout));
  assert.equal(resTextTimeout.failure, null, 'assistant text mentioning timeout/quota is not a provider failure');
});

test('provider default omits variant and effort option; missing mappings fail before dispatch', async () => {
  const flash = pickRoute('flash');
  assert.equal(hostModelRef(flash).ref, 'vendor/flash');
  const pre = preflightDispatch(flash, { retry: config.retry, localCoding: config.localCoding }, { inputText: 'plan' });
  assert.equal(pre.ok, true);
  assert.equal(pre.request.variant, null);
  assert.equal(pre.request.effort, 'providerDefault');
  const args = buildOpenCodeArgs({ modelRef: pre.request.modelRef, promptFile: 'C:\\Users\\A B\\prompt file.txt', title: 'card 1/title' });
  assert.ok(args.includes('vendor/flash'));
  assert.equal(args.some((a) => /#/.test(a)), false);
  assert.match(args.join(' '), /--title card-1-title/);
  assert.equal(args.join(' ').includes('prompt'), true, 'prompt path is passed as an argument value, not interpolated');
  const noVariant = { ...pickRoute('coder'), variants: {} };
  const h = hostModelRef(noVariant);
  assert.equal(h.ok, false);
  assert.equal(h.field, 'effort');
  const missing = preflightDispatch(noVariant, { retry: config.retry, localCoding: config.localCoding }, { inputText: 'x' });
  assert.equal(missing.ok, false);
  assert.equal(missing.unsupported[0].field, 'effort');
  // unsupported provider host yields a handoff rather than a cloud fallback
  const claude = preflightDispatch({ ...pickRoute('flash'), agent: 'claude', opencode: undefined }, { retry: config.retry }, {});
  assert.equal(claude.ok, false);
  assert.equal(claude.unsupported[0].field, 'host');
});

test('adapter sanitizes events and classifies truncation, timeout, quota, unavailable and malformed responses', async (t) => {
  assert.equal(sanitizeEvent({ type: 'text', content: 'secret' }).content, undefined);
  assert.equal(parseStream('{"type":"finish","finish_reason":"length","model":"local/coder"}\n').finishReason, 'length');
  assert.equal(parseStream('{"type":"error","error":{"message":"quota exceeded"}}\n').error, 'quota exceeded');
  assert.equal(providerFailure({ timedOut: true }), 'timeout');
  assert.equal(providerFailure({ exitCode: 1, stderr: '429 rate limit exceeded' }), 'quota');
  assert.equal(providerFailure({ exitCode: 1, stderr: 'ECONNREFUSED' }), 'unavailable');
  assert.equal(providerFailure({ exitCode: 0, stdout: 'plain text', parsed: { events: [], nonJsonLines: 1 } }), 'malformed');
  assert.equal(providerFailure({ exitCode: 0, stdout: '{"type":"text","content":"added timeout handling"}', parsed: { events: [{ type: 'text', textEvent: true }], nonJsonLines: 0 } }), null, 'clean exit with timeout words in assistant text is success');

  const root = mkdtempSync(join(tmpdir(), 'kit-adapter-fail-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const { bin } = fakeBin(root);
  const request = preflightDispatch(pickRoute('coder'), { retry: config.retry, localCoding: config.localCoding }, { inputText: 'x' }).request;
  const run = (extra) => runOpencode({ cwd: root, bin, prompt: 'x', request, timeoutMs: 2500, title: 't', env: { ...process.env, ...extra } });
  const malformed = await run({ FAKE_MALFORMED: '1' });
  assert.equal(malformed.failure, 'malformed');
  const quota = await run({ FAKE_ERROR: 'quota exceeded' });
  assert.equal(quota.failure, 'quota');
  const slow = await run({ FAKE_SLEEP: '5000' });
  assert.equal(slow.timedOut, true);
  assert.equal(slow.failure, 'timeout');
  assert.ok(slow.events.some((e) => e.stepStart), 'timeout after step start preserves sanitized event evidence');
  const missing = await runOpencode({ cwd: root, bin: join(root, 'not-there-opencode'), prompt: 'x', request, timeoutMs: 1000, title: 't' });
  assert.equal(missing.failure, 'unavailable');
});
