import { createHash } from 'node:crypto';

// A sentence that asks, or says "when you are done", is not the owner's word; a short yes is (the skills ask and wait for it:
// /setup's "on yes, one commit", /ship's subject). The word counts only when nothing about other work follows it: "done, looks
// good" and "done, push it" count; "done reading the plan", "done with lunch" and "a commit button" do not. Quoted text never counts.
const QUESTION = /^(?:what|how|why|is|are|was|does|do|did|can|could|should|would|will|when|where|which|who|have|has)\b/;
const CONDITION = /\b(?:if|when|whenever|once|after|before|until|unless|as soon as)\b/;
const NOT = /\b(?:not|niet|don'?t|do not|never|no|isn'?t|aren'?t|wait|hold on|stop)\b/;
const YES = /^(?:y|yes|yep|yeah|ok|okay|sure|go|go ahead|do it|please do|sounds good|lgtm|approved|yes please|ok go)(?:\s*,?\s*(?:please|thanks|thank you|go ahead|do it|commit(?: it)?))?$/;
// "yes, looks good", "yes save it", "yep, all good, go for it": more than one word, and each of them approves. With anything else in
// it ("yes, but smaller", "yes and make it blue") it is no yes, and praise without a yes ("looks good", "nice, thanks") isn't one either.
// "Save it" is a yes only this way: an app saves things too, so "trim the name, save it" is a feature.
const SAYS_YES = /^(?:y|yes|yep|yup|yeah|ja|ok|okay|sure(?: thing)?|alright|absolutely|definitely|of course|go for it|go ahead|do it|please do|lgtm|approved|sounds good|save (?:it|this|that|them|everything|(?:the|my|this) (?:work|changes?)))$/;
const AGREES = /^(?:please|thanks|thank you|now|then|you (?:can|may)|do that|perfect|great|nice|good|fine|cool|correct|right|exactly|awesome|(?:(?:it|this|that|everything|it all|all)(?:'s| is)? )?(?:all )?(?:looks?|works?|good|great|perfect|fine|right|correct)(?: (?:really |very |so )?(?:good|great|perfect|fine|nice|right|well))?(?: (?:now|to me))?|(?:and )?(?:save|commit|finish|keep|push)(?: (?:it|this|that|them|everything|the (?:work|change|changes)))?|done|finished|ship it|(?:and )?merge(?: (?:it|this|the (?:pull request|pr)))?|to main|on main|(?:great|good|nice) (?:work|job)|to (?:both|all|all of (?:it|them)|everything))$/;
/** Whether the whole text is made of yes and approval, with a yes in it. With `any` the approval is enough. */
function approves(text, any = false) {
  const words = text.replace(/[,.!;\s–-]+/g, ' ').trim().split(' ');
  if (words.length > 20 || words[0] === '') return false;
  // which phrases it can be read as, from each word on: whether that way holds a yes
  const ways = Array.from({ length: words.length + 1 }, () => new Set());
  ways[0].add(false);
  for (let i = 0; i < words.length; i++) for (const yes of ways[i]) for (let n = 1; n <= 6 && i + n <= words.length; n++) {
    const phrase = words.slice(i, i + n).join(' ');
    if (SAYS_YES.test(phrase)) ways[i + n].add(true);
    else if (AGREES.test(phrase)) ways[i + n].add(yes);
  }
  return any ? ways[words.length].size > 0 : ways[words.length].has(true);
}
const DONE = /\b(?:done|finish(?:ed)? (?:it|all|#\d+)|commit(?: it| this| that| them| the change| the work)?|ship it|land it|merge it)\b/;
// a pull request goes on main on a word of its own: "done" and "push" only open it
const MERGE = /\b(?:merge(?:$| (?:(?:the |this |that )?(?:pull request|pr)(?: ?#?\d+)?\b|#\d+|it|this))|(?:put|land) (?:it|this|that) on (?:main|the main branch)(?: branch)?)\b/;
const MERGE_SMALL = /^\s*(?:(?:now|then|please|too|as well|on github|(?:in|on)?to main)\b[\s,]*)*/;
// after it only more approval, or the next card: "merge this, then sort by date" is about something in the app
const MERGE_ENDS = { test: (after) => { const rest = after.replace(MERGE_SMALL, '').replace(/^[\s,!)–-]+/, ''); return !rest || (/^\s*:[^.!?]*\b(?:pull request|github)\b/.test(after) || (!/^\s*[:–-]/.test(after) && (approves(rest, true) || /^(?:and |then )*(?:go on|continue|(?:start|take|do|build|make) the next (?:one|card|step))\b/.test(rest)))); } };
// "please don't merge it yet", "wait with the merge": wherever it stands, and whatever else they say yes to
const NO_MERGE = /\b(?:don'?t|do not|not|never|niet|wait|wacht|stop|cancel|undo|hold (?:on|off))\b[^.!?;,\n]*\b(?:merg(?:e|ed|ing)|on (?:the )?main)\b/;
// what takes an earlier yes back, in both languages the owner may say it in: at the start of the message, or as "don't save it yet" anywhere
const BACK = /^(?:(?:please|oh|sorry|actually|hm+|hey|yes|ja|ok|okay)[\s,.!]+)*(?:wait|stop|hold (?:on|off)|not (?:yet|done|now)|no\b|nee\b|wacht|nog niet|niet (?:doen|nu|opslaan|bewaren|committen|pushen|mergen)|cancel(?: (?:it|that|the (?:save|commit|push|merge)))?(?=\s*(?:$|[,.!;]))|undo (?:it|that)\b)/;
const DONT = /\b(?:don'?t|do not) (?:save|keep|finish|commit|push|merge)(?: (?:it|this|that|them|anything|the (?:work|changes?)))?(?: (?:yet|now|please))*(?=\s*(?:$|[,.!;:]))|\b(?:(?:bewaar|commit|push|merge) (?:het|dit|dat) (?:nog )?niet|sla (?:het|dit|dat) (?:nog )?niet op)\b/;
const PUSH = /\bpush(?:ed)?\b/;
// what may follow the word: nothing, a comma or a stop, small words, or "and" with the next stop point or other work ("finish it
// and make a card"); work that must come first ("and fix the header first", "and ... before you commit") takes it back (saidAt)
const ENDS = /^\s*(?:(?:now|then|please|thanks|thank you|already|too|here|for real|it|this|that|them)\b[\s,]*)*(?:$|[,!:)–-]|and\b|so (?:commit|ship|push)\b)/;
const PUSH_ENDS = /^\s*(?:(?:it|this|that|them|now|please|too|as well)\b[\s,]*)*(?:$|[,!:)–-]|and\b|the (?:branch|change|changes|commit|commits|work|code|session|pr)\b|to (?:origin|the remote|remote|main|github|the branch)\b)/;
const NOUN_BEFORE = /\b(?:a|an|the|this|that|my|your|each|every|last|first|one)\s*$/;
const unquoted = (text) => text.replace(/["“”][^"“”]*["“”]/g, ' ').replace(/(^|\s)'[^'\n]*'(?=[\s.,!?;]|$)/g, '$1 ');
const sentences = (text) => text.split(/(?<=[.!?;\n])/).map((s) => s.trim()).filter(Boolean);

// what may stand before the word in its part of the sentence: nothing, or a short approving lead-in ("ok,", "yes", "it's",
// "that's all", "we're", "looks", "go ahead and", "please"). A description has more in front ("mark a ride as done", "rides
// that are done", "rename the button to commit"), and that is a feature, not the owner's word.
const LEAD = /^\s*(?:(?:ok|okay|yes|yeah|yep|great|good|perfect|nice|cool|thanks|thank you|lgtm|it works|works|looks good)\b[\s,!.]*)*(?:(?:it|that|this|we|i|everything|all|the change|the feature)(?:'s|'re|'m| is| are| am)?\s+)?(?:(?:all|looks|seems|really|now|finally|totally|so)\s+)?(?:(?:please|now|then|go ahead and|you can|you may|feel free to)\s+)?(?:(?:commit(?: it)?|done|finish it|ship it|merge it|squash|push(?: it)?)\s+(?:and|then|and then)\s+)?$/;

function saidIn(sentence, word, ends) {
  const plain = sentence.replace(/[.!;\s]+$/, '');
  if (sentence.endsWith('?') || QUESTION.test(plain)) return false;
  // every place the word stands, until one is the owner's word ("once it is done, commit and push" has two)
  return [...plain.matchAll(new RegExp(word.source, 'g'))].some((m) => saidAt(plain, m, ends));
}

function saidAt(plain, m, ends) {
  const before = plain.slice(0, m.index);
  if (!LEAD.test(before.split(/[,;:–-]/).pop() ?? '')) return false;
  if (/^commit/.test(m[0]) && NOUN_BEFORE.test(before)) return false; // "the commit", "a commit button": a thing, not the act
  const after = plain.slice(m.index + m[0].length);
  return ends.test(after) && !CONDITION.test(before) && !NOT.test(before.split(',').pop() ?? '')
    && !/\b(?:not|isn'?t|aren'?t) (?:yet )?done\b|\bnot finished\b/.test(plain)
    // "done, but the footer is still wrong": the rest takes it back
    && !/^[\s,;:–-]*(?:but|except|though|although|however|only|still|yet)\b|\b(?:but|except|still)\b.*\b(?:wrong|broken|off|missing|fix|change|left)\b/.test(after)
    // "finish it and fix the header first": the other work comes before the finish, so it is not the word yet
    && !/\band\b.*\b(?:first|before|beforehand)\b/.test(after)
    // "well done", "you said it was done", "I thought it was done": praise or someone else's word, not the owner's
    && !/\b(?:well|nicely|said|says|told me|thought|think|claimed|was|were)\s+(?:(?:it|that|this)\s+)?(?:(?:was|is)\s+)?$/.test(before);
}

/** What the owner's message allows: { commit, push, clear }, and { merge } or { noMerge } when they said that of a pull request (clear: they said wait or not yet, which takes an earlier word back). */
export function saidInPrompt(prompt) {
  const text = String(prompt ?? '').toLowerCase().replace(/[‘’]/g, "'").trim();
  // a slash command's arguments are a topic or a description (/spec let riders mark a ride as done, /ship done-button), never
  // the owner's approval: the skill asks for that, and the answer is its own message
  if (text.startsWith('/')) return { commit: false, push: false, clear: false };
  const parts = sentences(unquoted(text));
  // "go ahead and push" is a yes to just that
  const agreed = approves(text), forPush = PUSH.test(text) && !/\b(?:save|commit|finish|done)\b/.test(text);
  const commit = YES.test(text.replace(/[.!\s]+$/, '')) || (agreed && !forPush) || parts.some((s) => saidIn(s, DONE, ENDS));
  const push = parts.some((s) => saidIn(s, PUSH, PUSH_ENDS)) || (agreed && PUSH.test(text));
  const noMerge = NO_MERGE.test(unquoted(text)), merge = !noMerge && (parts.some((s) => saidIn(s, MERGE, MERGE_ENDS)) || (agreed && /\bmerge\b/.test(text)));
  const clear = !commit && !push && !merge && (BACK.test(text) || DONT.test(unquoted(text)));
  return { commit, push, clear, ...(merge ? { merge } : {}), ...(noMerge ? { noMerge } : {}) };
}

const unescaped = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/**
 * The owner's words in a project thread's message the platform relays: Claude Code marks the turn the person's (`origin: human`)
 * and the project's (`projectsUserTurn`), fields a tool's output cannot write, and the server's <wake> envelope holds the owner's
 * message as the trigger from the principal. Only those messages count: not one shown for context, the project assistant's,
 * another member's, or a session's <relay> note about what the owner said. null when there is none.
 */
function relayedWords(entry, text) {
  if (entry.origin?.kind !== 'human' || entry.projectsUserTurn !== true || !/^\s*<wake\b/.test(text)) return null;
  const own = [...text.matchAll(/<message\b([^>]*)>([\s\S]*?)<\/message>/g)]
    .filter(([, attrs]) => /\btrigger="true"/.test(attrs) && /\bfrom="human"/.test(attrs) && /\btrust="principal"/.test(attrs));
  return own.length ? own.map(([, , body]) => unescaped(body)).join('\n') : null;
}

/** The text a person typed, from one line of a transcript (Claude Code or Antigravity); null for anything else. */
export function typedText(entry) {
  // Antigravity's transcript: explicit user turns carry type 'USER_INPUT' and source 'USER_EXPLICIT', with the text in <USER_REQUEST>
  if (entry?.type === 'USER_INPUT') {
    if (entry.source !== 'USER_EXPLICIT' || typeof entry.content !== 'string') return null;
    const req = /<USER_REQUEST>\r?\n?([\s\S]*?)\r?\n?<\/USER_REQUEST>/.exec(entry.content);
    return req ? req[1].trim() : entry.content.trim();
  }
  if (entry?.type !== 'user' || entry.message?.role !== 'user') return null;
  // what the harness writes as a user turn: a summary after /compact, a subagent's own chat, meta lines
  if (entry.isMeta || entry.isCompactSummary || entry.isSidechain || entry.isVisibleInTranscriptOnly) return null;
  // Claude Code says who made each user turn: { kind: 'human' } for the person, 'task-notification' and others for the harness
  if (entry.origin && entry.origin.kind !== 'human') return null;
  const c = entry.message.content;
  if (Array.isArray(c) && c.some((b) => b?.type === 'tool_result')) return null;
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text ?? '').join('\n') : '';
  if (/^\s*<(?:wake|relay)\b/.test(text)) return relayedWords(entry, text);
  // a slash command the person typed is recorded as its name and arguments: what they typed was "/name args"
  const name = /<command-name>\/?([\w:-]+)<\/command-name>/.exec(text)?.[1];
  if (name) return `/${name} ${/<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? ''}`.trim();
  return /^\s*<(?:command-|local-command|system-reminder|task-notification|user-prompt-submit-hook|bash-)/.test(text)
    || /^\s*(?:This session is being continued from a previous conversation|Caveat: The messages below)/.test(text) ? null : text;
}

/** A short fingerprint of what someone typed (spaces and case aside), as the prompt hook notes it and the tool hook checks it. */
export const typedPrint = (text) => createHash('sha256').update(String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 20);

/**
 * What the owner said in a transcript (JSONL text), as the note would hold it: { commit, push } times, a "wait" clearing them.
 * Only the person's own turns count: the ones Claude Code marks `origin: human`, or, in a transcript without that mark, the ones
 * the prompt hook saw (`typed`: the fingerprints it noted; it runs on what the person types and on nothing else). A summary, a
 * task notice or a hook's message in the transcript can never say "done" for them.
 */
export function notedFromTranscript(jsonl, typed = new Set()) {
  let noted = {};
  for (const line of String(jsonl ?? '').split('\n')) {
    if (!line.trim()) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    const text = typedText(entry);
    // the harness's own mark that the person typed it is enough (Claude Code origin: human, Antigravity USER_EXPLICIT; the recorded
    // text can differ from what the prompt hook saw: an image, an @file); a turn without that mark needs its fingerprint
    const human = entry.origin?.kind === 'human' || (entry.type === 'USER_INPUT' && entry.source === 'USER_EXPLICIT');
    if (text == null || !(human || typed.has(typedPrint(text)))) continue;
    const at = Date.parse(entry.timestamp ?? entry.created_at ?? '') || 0;
    const said = saidInPrompt(text); // a slash command ("/ship done-button") is never the word: saidInPrompt says so
    if (said.clear) noted = {};
    if (said.noMerge) delete noted.merge;
    if (said.commit) noted.commit = at;
    if (said.push) noted.push = at;
    if (said.merge) noted.merge = at;
  }
  return noted;
}
