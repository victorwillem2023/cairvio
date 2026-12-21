// One fresh Pi process per attempt. Only retain counters and model identity from its JSON stream.
import { fileURLToPath } from 'node:url';
import { extractDecisionReportFence, providerFailure, startProcess } from './host-opencode.mjs';

export function piArgs(request) {
  return ['--mode', 'json', '--print', '--no-session', '--no-extensions', '--no-mcp', '--no-skills', '--no-prompt-templates',
    '--model', request.modelRef, ...(request.variant ? ['--thinking', request.variant] : []),
    ...(request.readOnly || request.agent === 'plan' ? ['--no-tools'] : request.taskFiles ? ['--tools', 'read,edit,write,grep,find,ls'] : []),
    ...(request.outputCap ? ['--extension', fileURLToPath(new URL('./pi-budget.mjs', import.meta.url))] : [])];
}

export function runPi({ cwd, prompt, request, timeoutMs, onEvent, bin = 'pi', env = process.env }) {
  const started = Date.now(), events = [], usage = [];
  let line = '', stderr = '', stepStarts = 0, observedModel, finishReason, error = '', mismatch = false, decisionReport;
  function consume(raw) {
    if (!raw.trim()) return;
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    let event;
    if (data.type === 'turn_start') {
      stepStarts++;
      finishReason = null;
      event = { type: 'step_start', stepStart: true };
    } else if (data.type === 'message_end' && data.message?.role === 'assistant') {
      const m = data.message;
      observedModel = m.provider + '/' + m.model;
      mismatch ||= observedModel !== request.modelRef;
      finishReason = ['stop', 'length', 'toolUse', 'error', 'aborted'].includes(m.stopReason) ? m.stopReason : null;
      error = String(m.errorMessage ?? '');
      const text = typeof m.content === 'string'
        ? m.content
        : Array.isArray(m.content)
          ? m.content.filter((p) => p && p.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n')
          : '';
      const foundReport = extractDecisionReportFence(text);
      if (foundReport !== undefined) decisionReport = foundReport;
      const counts = {};
      for (const key of ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens']) {
        if (Number.isSafeInteger(m.usage?.[key])) counts[key] = m.usage[key];
      }
      usage.push(counts);
      event = { type: 'step_finish', finishReason, usage: counts };
    } else return;
    event.sanitized = true;
    event.at = Date.now();
    events.push(event);
    onEvent?.(event);
  }
  return new Promise(resolve => {
    let timer, done = false;
    function finish(exitCode, signal, timedOut = false) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      consume(line);
      const truncated = finishReason === 'length';
      const failure = providerFailure({ timedOut, exitCode, signal, stderr: exitCode !== 0 ? stderr : '', parsed: { error, events } })
        ?? (mismatch ? 'model-mismatch' : !finishReason ? 'malformed' : truncated || finishReason === 'stop' ? null : 'hostFailure');
      resolve({ ok: !failure && !truncated, exitCode, signal, timedOut, failure, finishReason, truncated, events,
        observedModel: mismatch ? null : observedModel, stepStarts, usage,
        ...(decisionReport !== undefined ? { decisionReport } : {}),
        seconds: (Date.now() - started) / 1000 });
    }
    const kill = startProcess(bin, piArgs(request), { cwd, env: { ...env, KIT_PI_CAP: String(request.outputCap ?? ''), KIT_PI_FILES: JSON.stringify(request.taskFiles ?? null) }, input: prompt }, {
      stdout(chunk) {
        const lines = (line + chunk).split('\n');
        line = lines.pop();
        for (const part of lines) consume(part);
      },
      stderr(chunk) { stderr = (stderr + chunk).slice(-4096); },
      close: finish,
      error(err) { stderr = err.code; finish(1, null); },
    });
    if (timeoutMs > 0) timer = setTimeout(() => { kill(); finish(null, null, true); }, timeoutMs);
  });
}
