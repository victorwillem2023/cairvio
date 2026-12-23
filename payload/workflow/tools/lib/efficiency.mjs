import { sumUse } from './sessioncost.mjs';
import { inMode } from './standalone.mjs';

// Count identical read requests within a chat, without reading the requested files.
export function readCounts() {
  const calls = new Set(), seen = new Set(), repeats = new Map();
  function add(line, session) {
    if (line.type !== 'assistant' || !Array.isArray(line.message?.content)) return;
    for (const call of line.message.content) {
      if (call.type !== 'tool_use' || call.name !== 'Read' || !call.input?.file_path) continue;
      const { file_path: path, offset, limit, pages } = call.input;
      const chat = line.sessionId ?? session;
      const id = JSON.stringify([chat, call.id]);
      if (call.id && calls.has(id)) continue;
      if (call.id) calls.add(id);
      const key = JSON.stringify([chat, path, offset, limit, pages]);
      if (seen.has(key)) repeats.set(path, (repeats.get(path) ?? 0) + 1);
      seen.add(key);
    }
  }
  return { add, repeats };
}

export function efficiency(answers, since, repeats, records) {
  const { bySkill } = sumUse(answers, since);
  const out = ['Input context by command (fresh + cache writes + cache reads, tokens)'];
  for (const [skill, u] of bySkill) out.push(skill + '  ' + [u.input, u.cacheWrite, u.cacheRead].join(' + ') + ' over ' + u.answers + ' answers');
  if (!bySkill.size) out.push('No Claude usage in this period.');
  out.push('Repeated Read requests within a chat (same path and range, top 10)');
  for (const [path, count] of [...repeats].sort((a,b) => b[1] - a[1]).slice(0, 10)) out.push(count + '  ' + path);
  if (!repeats.size) out.push('None recorded.');
  const measured = records.filter(r => r.measure === 'chats' && r.tokens > 0 && new Date(r.at) >= since);
  out.push('Tokens per shipped change (including cached context)');
  for (const r of measured) out.push(r.tokens + '  ' + r.topic + '  kit ' + (r.kit ?? 'unknown'));
  if (measured.length) out.push('Mean ' + Math.round(measured.reduce((n,r) => n + r.tokens, 0) / measured.length));
  else out.push('No measured shipments in this period.');
  out.push(inMode`Compare command usage across releases with npm run cost -- --by-kit.`);
  return out;
}
