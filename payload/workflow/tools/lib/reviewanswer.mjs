// Reads the answer of a reviewer: a whole JSON object with evidence for each thing it had to look at, or an error that says what is missing.
import { FINDINGS } from './shipped.mjs';

export const dimensions = ['requirements','architecture','maintainability','edgeCases','tests','uncertainty'];
const words = s => typeof s === 'string' && s.trim().length > 0;
function jsonObject(raw) {
  const text = String(raw ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  try {
    const v = JSON.parse(text);
    if (v && typeof v === 'object') return v;
  } catch { /* a transcript can wrap the answer in prose or a fence */ }
  let first = null;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') continue;
    let depth = 0, str = false;
    for (let j = i; j < text.length; j++) {
      const ch = text[j];
      if (str) { if (ch === '\\') j++; else if (ch === '"') str = false; continue; }
      if (ch === '"') str = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        try {
          const v = JSON.parse(text.slice(i, j + 1));
          if (v && Array.isArray(v.findings)) return v;
          first ??= v;
        } catch { /* not the answer */ }
        break;
      }
    }
  }
  return first;
}
export function parseVerdict(raw, security = false) {
  const v = jsonObject(raw);
  const missing = [...dimensions, ...(security ? ['security'] : [])].filter((k) => !words(v?.[k]));
  if (!v || !Array.isArray(v.findings)) missing.push('findings');
  if (missing.length) throw Error('Incomplete review. Require evidence for each dimension and an explicit findings array; missing: ' + (v ? missing.join(', ') : 'the whole JSON object'));
  for (const f of v.findings) {
    if (!FINDINGS.includes(f?.kind) || !['block','owner','advice'].includes(f.action) ||
        !words(f.location) || !words(f.evidence)) throw Error('Invalid finding. Supply kind, action, location and evidence.');
  }
  return v;
}
