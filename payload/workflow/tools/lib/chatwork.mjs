// What one feature took in Claude Code's own chat records (no I/O here; workflow/tools/shipped.mjs reads the records at --finish):
// the tokens of the answers that worked on it and the rounds with the owner, counted from facts, never from the builder's memory.
// A /build or /work chat runs in the main folder, so a chat's folder alone does not say which feature it served. An answer works
// on a feature when its tool calls name the feature's session folder or its topic in a session.mjs command, or when the chat was
// opened with /work, /build or /ship naming the topic or one of its cards; from there on the chat's answers count for it, until
// one names another session folder. A chat run inside the session folder counts whole, as before.

import { inMode } from './standalone.mjs';

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

/** The owner's own typed words in a record line, or null (a tool result, a command's output, a reminder, a summary). */
export function typedText(line) {
  if (line?.type !== 'user' || line.isMeta || line.isSidechain) return null;
  const c = line.message?.content;
  // words with a pasted screenshot are typed too; a tool's result is not
  const text = typeof c === 'string' ? c : Array.isArray(c) && c.some((x) => x?.type === 'text') && c.every((x) => ['text', 'image'].includes(x?.type)) ? c.filter((x) => x.type === 'text').map((x) => x.text).join(' ') : null;
  if (!text || /^\s*<(local-command|system-reminder|task-notification|bash-)/.test(text) || /^\s*(\[Request interrupted|This session is being continued)/.test(text)) return null;
  return text;
}

const toolCalls = (line) => (line?.type === 'assistant' && Array.isArray(line.message?.content) ? line.message.content.filter((c) => c?.type === 'tool_use') : []);
const said = (call) => JSON.stringify(call.input ?? {});

/**
 * What the chats say about one feature: { tokens, tokensWhy, rounds, reviewed }.
 * `chats`: [{ lines: [record line objects, in order], side?: true for a subagent's own record }]; a subagent with no mark of its
 * own follows the chat it was started from (same sessionId) at the time it started.
 * `folder`: the session folder's own name (trailsmith-wind-first); `others`: the names of the other session folders (those there
 * now and those of features shipped before); `dir`: the folder's path, for chats run inside it; `cards`: its card numbers;
 * `since`, `until`: Dates. The main chats are read oldest first, so feedback given in a new chat after the hand-over counts.
 * `rounds`: after the first `--handover <topic>`, each message of the owner that the builder answered with a change to a code
 * file in the folder (docs left out), until the owner says done; null when no hand-over ran.
 * `reviewed`: a fresh review was started on it (a subagent told to follow .claude/skills/review/SKILL.md).
 * `tokenParts`: { cached, fresh, written, output }, the total's parts: cached re-reads cost about a tenth of fresh input, so
 * fresh + output says what a chat really cost; `turns`: the answers counted (null, as tokens, when no chat was found).
 */
const PARTS = ['cached', 'fresh', 'written', 'output'];

export function chatWork(chats, { topic, folder, others = [], prefix = null, dir = null, cards = [], since = null, until = null }) {
  // the topic in the session.mjs command itself: up to its end (a quote, &&, ;, | or a new line, written \n in a call's JSON)
  const own = new RegExp(`${esc(folder)}(?![\\w.-])|session\\.mjs\\b(?:(?!\\\\n)[^"&;|])*?\\s'?${esc(topic)}'?(?![\\w./-])`);
  const names = others.filter((n) => n && n !== folder);
  // another folder, or another feature's topic in a session.mjs command (its folder's name less the prefix)
  const topics = prefix ? names.filter((n) => n.startsWith(`${prefix}-`)).map((n) => n.slice(prefix.length + 1)) : [];
  const other = names.length ? new RegExp(`(${names.map(esc).join('|')})(?![\\w.-])${topics.length ? `|session\\.mjs\\b(?:(?!\\\\n)[^"&;|])*?\\s'?(${topics.map(esc).join('|')})'?(?![\\w./-])` : ''}`) : null;
  const opening = /<command-name>\/(work|build|spec|ship|ui)<\/command-name>/;
  const handover = new RegExp(`--handover\\s+'?${esc(topic)}'?(?![\\w./-])`);
  const opens = new RegExp(`<command-name>/(work|build|spec|ship|ui)</command-name>[\\s\\S]*<command-args>[^<]*((?<![\\w.-])${esc(topic)}(?![\\w./-])${cards.map((n) => `|(?<![\\w.-])#?${Number(n)}(?![\\w.-])`).join('')})`);
  const sameDir = (p) => dir && String(p ?? '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase() === String(dir).replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  const otherNamed = (text) => Boolean(other?.test(text));
  const within = (at) => !at || ((!since || new Date(at) >= since) && (!until || new Date(at) <= until));
  const answers = new Map(); // a message id -> its parts: one answer can be written over several lines
  const length = new Map(); // a main chat (sessionId) -> the ids of every answer it re-reads: all of it, since its last compaction
  const loose = [];
  let rounds = null;
  let reviewed = false;
  const timeline = new Map(); // sessionId -> [[at, ours]] each time it changed, for its subagents
  const startOf = (chat) => chat.lines?.find((l) => l?.timestamp)?.timestamp ?? '';
  const ordered = [...chats].sort((a, b) => Number(Boolean(a.side)) - Number(Boolean(b.side)) || startOf(a).localeCompare(startOf(b)));
  // the rounds, from what happened in time order over every chat: the hand-over in one chat, the owner's feedback in the next,
  // the change made by the builder's subagent; the owner's words count from a chat that worked on the feature
  const events = []; // [at, 'handover' | 'heard' | 'done' | 'edit']
  const touches = new Set(); // the chats (by sessionId) that worked on it
  for (const chat of ordered) {
    const lines = chat.lines ?? [];
    const first = lines.find((l) => l?.timestamp);
    const parent = chat.side ? (timeline.get(first?.sessionId) ?? []).filter(([at]) => !first?.timestamp || at <= first.timestamp).at(-1) : null;
    let ours = Boolean(parent?.[1]);
    for (const line of lines) {
      if (!chat.side && line?.sessionId && !line.isSidechain) {
        if (line.isCompactSummary || line.subtype === 'compact_boundary') length.set(line.sessionId, new Set());
        else if (line.type === 'assistant' && line.message?.usage) length.set(line.sessionId, (length.get(line.sessionId) ?? new Set()).add(line.message.id ?? line.uuid));
      }
      const text = typedText(line);
      // a command opened for this feature starts it; one opened for another card ends it
      // (a command with no arguments, a bare /ship, leaves it as it was)
      if (!chat.side && text && opening.test(text) && (opens.test(text) || /<command-args>\s*[^<\s]/.test(text))) ours = opens.test(text);
      if (chat.side && line === lines[0]) { const s = JSON.stringify(line.message ?? {}); if (own.test(s)) ours = true; else if (otherNamed(s)) ours = false; }
      const calls = toolCalls(line);
      for (const call of calls) { const s = said(call); if (own.test(s)) ours = true; else if (otherNamed(s)) ours = false; }
      if (!chat.side && line?.sessionId) { const t = timeline.get(line.sessionId) ?? []; if (t.at(-1)?.[1] !== ours) { t.push([line.timestamp ?? '', ours]); timeline.set(line.sessionId, t); } }
      const inside = sameDir(line?.cwd);
      // "done" is the owner's whole message (done, finish it, ship it, commit and push) or /ship, said while the chat is on this feature
      if (!chat.side && text && within(line.timestamp)) { events.push([line.timestamp ?? '', ours && /^\s*(done|finish it|ship it|commit and push|it works,? done)\W*$|<command-name>\/ship<\/command-name>/i.test(text) ? 'done' : 'heard', line.sessionId]); continue; }
      if (!(ours || inside) || !within(line?.timestamp)) continue;
      if (line?.sessionId) touches.add(line.sessionId);
      const u = line?.type === 'assistant' ? line.message?.usage : null;
      if (u) {
        const n = { cached: u.cache_read_input_tokens ?? 0, fresh: u.input_tokens ?? 0, written: u.cache_creation_input_tokens ?? 0, output: u.output_tokens ?? 0,
          session: chat.side ? null : (line.sessionId ?? null), at: line.timestamp ?? '' };
        if (line.message.id) answers.set(line.message.id, n); else loose.push(n);
      }
      for (const call of calls) if (/^(Task|Agent)$/.test(call.name) && /skills[\\/]review[\\/]SKILL\.md/.test(String(call.input?.prompt ?? ''))) reviewed = true;
      for (const call of calls) {
        if (handover.test(String(call.input?.command ?? ''))) { events.push([line.timestamp ?? '', 'handover']); continue; }
        const s = said(call);
        const path = String(call.input?.file_path ?? '');
        const edits = EDITS.has(call.name) ? own.test(path) && !/\.md$/i.test(path)
          : own.test(s) && (/\b(edit|write)\(/.test(String(call.input?.code ?? '')) || /\bsed -i|\bperl -pi|\btee\b/.test(String(call.input?.command ?? '')));
        if (edits) events.push([line.timestamp ?? '', 'edit']);
      }
    }
  }
  let handed = false; let waiting = false;
  for (const [, what, session] of events.sort((a, b) => a[0].localeCompare(b[0]))) {
    if (what === 'handover') { handed = true; rounds ??= 0; } else if (!handed) continue;
    else if (what === 'done' && touches.has(session)) break;
    else if (what === 'heard' && touches.has(session)) waiting = true;
    else if (what === 'edit' && waiting) { rounds += 1; waiting = false; }
  }
  const all = [...loose, ...answers.values()];
  const tokenParts = Object.fromEntries(PARTS.map((k) => [k, all.reduce((s, n) => s + n[k], 0)]));
  const tokens = PARTS.reduce((s, k) => s + tokenParts[k], 0);
  // the length of the main chat that worked on it last, all of it (other cards too) since its last compaction: what each of its
  // turns re-reads (a subagent's, or an earlier chat's, do not count)
  const last = all.filter((n) => n.session).reduce((a, n) => (!a || n.at >= a.at ? n : a), null);
  const chatTurns = last ? (length.get(last.session)?.size ?? null) : null;
  return { tokens: tokens || null, tokenParts: tokens ? tokenParts : null, turns: tokens ? all.length : null, chatTurns, tokensWhy: tokens ? null : `no chat${since ? ` since ${since.toISOString().slice(0, 10)}` : ''} names its folder (${folder}), its topic in a session.mjs command or its cards in /work, /build or /ship`, rounds, reviewed };
}

/** A card's chat this long (its answers, `chatTurns` from chatWork) re-read so much each turn that a fix costs less in a fresh chat. */
export const LONG_TURNS = 150;
/** The hand-over's line for a card whose chats are long: a send-back is fixed in a fresh chat (session.mjs --chat), not here. null otherwise. */
export const freshChatLine = (topic, turns) => (turns >= LONG_TURNS ? inMode`long chat: ${turns} answers in this chat. When the owner sends it back, take the round in a fresh chat, not here: node workflow/scripts/session.mjs --chat "Feedback round on ${topic}, built in its session folder (.claude/skills/build/SKILL.md step 6, then step 5; change it in this chat, even if a subagent built it): <the owner's words>"; say so in one line and stop` : null);

/** The hand-over's line from the second send-back on (session-live.mjs says it once): rounds alone cannot identify a repeated failure. null otherwise. */
export const thirdRoundLine = (rounds) => (rounds >= 2 ? 'third round on this card: compare feedback privately. For the same failure, reproduce and trace the previous fix before editing. Unrelated requests need no design review.' : null);
