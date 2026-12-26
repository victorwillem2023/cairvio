import { createHash } from 'node:crypto';
import { splitSaveScope } from './save-scope.mjs';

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
const SAYS_YES = /^(?:y|yes|yep|yup|yeah|ja|ok|oke|okay|doe maar|sure(?: thing)?|alright|absolutely|definitely|of course|go for it|go ahead|do it|please do|lgtm|approved|sounds good|save (?:it|this|that|them|everything|(?:the|my|this) (?:work|changes?)))$/;
const AGREES = /^(?:please|thanks|thank you|now|then|you (?:can|may)|do that|perfect|great|nice|good|fine|cool|correct|right|exactly|awesome|(?:(?:it|this|that|everything|it all|all)(?:'s| is)? )?(?:all )?(?:looks?|works?|good|great|perfect|fine|right|correct)(?: (?:really |very |so )?(?:good|great|perfect|fine|nice|right|well))?(?: (?:now|to me))?|(?:and )?(?:save|commit|finish|keep|push)(?: (?:it|this|that|them|everything|the (?:work|change|changes)))?|done|finished|ship it|(?:and )?merge(?: (?:it|this|the (?:pull request|pr)))?|to main|on main|(?:great|good|nice) (?:work|job)|to (?:both|all|all of (?:it|them)|everything)|(?:i(?:'ve| have)? )?(?:tested|tried|checked|reviewed) (?:it|this|that|everything)(?: myself)?|i(?:'m| am) (?:really |very )?(?:happy|fine|ok|okay)(?: with (?:it|this|that))?|(?:all )?(?:the )?(?:checks|tests)(?: are| all)? (?:green|good|ok|pass|passed|passing)|(?:and )?it works|bedankt|dank je|graag|top|prima|mooi|goed zo|(?:het|alles) (?:werkt|is goed))$/;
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
const DONE = /\b(?:done|finish(?:ed)? (?:it|all|#\d+)|commit(?: it| this| that| them| the change| the work| het| maar)?|ship it|land it|merge it)\b/;
// a pull request goes on main on a word of its own: "done" and "push" only open it
const MERGE = /\b(?:merge(?:$| (?:(?:the |this |that )?(?:pull request|pr|branch)(?: ?#?\d+)?\b|#\d+|it|this))|merge (?:now|please|them|maar|nu|(?:this|the) branch)|(?:put|land) (?:it|this|that) on (?:main|the main branch)(?: branch)?|merge (?:het|dit|dat)|voeg (?:het|dit|dat) (?:maar )?samen|zet (?:(?:het|dit|dat|maar|nu) )+op (?:de )?main)\b/;
const MERGE_SMALL = /^\s*(?:(?:now|then|please|too|as well|on github|(?:in|on)?to main|naar (?:de )?main|maar|nu|graag|(?:(?:and|en|&)\s+)?(?:(?:pr|pull request)\s+)?#\d+)\b[\s,]*)*/;
// what goes with a merge: tidying up behind it
const TIDY = /^(?:(?:and|then)\s+)*(?:(?:delete|remove) (?:the|this|that|its) branch|close (?:the|this|that|its) (?:card|session|issue|pr|pull request))\b[\s,]*/;
// after it only more approval, or the next card: "merge this, then sort by date" is about something in the app. With a colon only
// Cairvio's own buttons say it (app/src/shared/pull.ts)
const MERGE_ENDS = { test: (after) => {
  if (/^\s*:/.test(after)) return /^\s*:\s*(?:put this pull request on main|github has it on main)\b/.test(after);
  const rest = after.replace(MERGE_SMALL, '').replace(/^[\s,!)–-]+/, '').replace(TIDY, '');
  if (/^keep (?:this|that|them)\b/.test(rest)) return false;
  return !rest || approves(rest, true) || /^(?:and |then )*(?:go on|continue|(?:start|take|do|build|make) the next (?:one|card|step))\b/.test(rest);
} };
// before it, in the same sentence, no other work: "sort by date, merge it" and "add a button: merge it" are about the app too
const WORK = '(?:add|build|change|combine|copy|create|filter|find|fix|group|hide|join|let|list|make|move|open|put|remove|rename|replace|show|sort|split|take|turn|use|write)\\b(?! (?:looks|works|is|was)\\b)';
const OTHER_WORK = new RegExp(`^\\s*(?:(?:and|then|please|first)\\s+)*${WORK}`);
function aboutTheApp(before) {
  const colon = before.lastIndexOf(':'), parts = before.split(/[,;]/), last = parts.pop();
  if (colon >= 0 && !approves(before.slice(0, colon), true)) return true;
  // "players tap two gems, then merge it" goes on about what happens there
  return parts.some((p) => OTHER_WORK.test(p)) || (/^\s*(?:and )?then\s*$/.test(last) && parts.some((p) => p.trim() && !approves(p, true)));
}
// "please don't merge it yet", "wait with the merge": wherever it stands, and whatever else they say yes to
const NO_MERGE = /\b(?:don'?t|do not|not|never|niet|wait|wacht|stop|cancel|undo|hold (?:on|off))\b[^.!?;,\n]*\b(?:merg(?:e|ed|ing)|on (?:the )?main)\b|\bmerge (?:(?:het|dit|dat|nog|maar|toch) )*niet\b|\bzet (?:het|dit|dat) (?:(?:nog|maar|toch) )*niet op (?:de )?main\b|\bniet samenvoegen\b|\bvoeg (?:(?:het|dit|dat|nog|maar|toch) )*niet samen\b/;
// what takes an earlier yes back, in both languages the owner may say it in: as a sentence or a part of one that says only that, or as
// "don't save it yet" anywhere. "no problem", "stop the music when paused" and "never mind the header" take nothing back
const END = '(?=\\s*(?:$|[,.!;:)–-]))', LEADS = '^(?:(?:please|oh|sorry|actually|hm+|hey|yes|ja|ok|oke|okay|but|maar|and|en|just|nu|now|nee|no|liever)[\\s,.!]+)*';
const STAYS = '(?:save|commit|push|merge|work)\\b';
const BACK = new RegExp(`${LEADS}(?:${[
  `(?:wait|hold (?:on|off|it)|hang on|not (?:yet|done|now)|nope|nah|no|nee|never ?mind)(?: (?:please|a (?:sec|second|moment|minute|bit)|even|for now))*${END}`,
  '(?:no|nee) (?:no|wait|don\'?t|do not|not|stop|hold|never|the|it|i|that|this|you|commit|push|merge|de|het|dit|dat|ik|je|wacht|niet|nog|toch)\\b', '(?:wait|hold (?:on|off)) (?:until|till|with|for me|before)\\b',
  `stop(?:${END}| (?:it|that|this|now|please|there|committing|pushing|merging)\\b| (?:the |de |het )?${STAYS})`,
  `(?:don'?t|do not)(?: do (?:it|this|that))?(?: (?:yet|now))?${END}`, "i(?:'ve| have)? changed my mind",
  `(?:let me|i want to|i(?:'d| would) like to) (?:first )?(?:look|see|check|try|test)\\b[^,.!;]*\\bfirst${END}`, '(?:let me|i want to) first\\b',
  `(?:even )?wacht(?:en)?(?: (?:even|nog|maar))*${END}`, 'wacht (?:tot|met)\\b', 'nog (?:even |een )?(?:wachten|niet)\\b', `niet (?:doen|nu|opslaan|bewaren|committen|pushen|mergen|samenvoegen)${END}`, `(?:toch|liever) (?:maar )?niet${END}`, `(?<=liever )niet${END}`,
  `(?:doe|laat) (?:(?:het|dit|dat|maar|nog|toch) )*niet${END}`, `laat maar${END}`, 'ik wil (?:het |dit |dat )?eerst\\b', 'ik (?:heb me bedacht|bedenk me)\\b',
  `cancel(?: (?:it|that|the ${STAYS}))?${END}`, `undo (?:it|that)${END}`,
].join('|')})`);
// at the start of a message these say it whatever follows: "wait for Anna"
const WAITS = /^(?:(?:please|oh|sorry|actually|yes|ja|ok|oke|okay)[\s,.!]+)*(?:wait|wacht|hold (?:on|off))\b/;
const DONT = /\b(?:don'?t|do not) (?:save|keep|finish|commit|push|merge)(?: (?:it|this|that|them|anything|the (?:work|changes?)))?(?: (?:yet|now|please))*(?=\s*(?:$|[,.!;:]))|\b(?:bewaar|commit|push|merge) (?:(?:het|dit|dat|nog|maar|toch) )*niet\b|\bsla (?:(?:het|dit|dat|nog|maar|toch) )*niet op\b/;
// "merge it. But first fix the title."
const FIRST = new RegExp(`^(?:but|maar)\\b|^(?:first|eerst) ${WORK}`);
/** Whether these words take a yes back, in any part of them: "looks good, but not yet". */
const takesBack = (words) => DONT.test(words) || words.split(/[,;]|\b(?=(?:but|maar)\b)/).some((part) => BACK.test(part.trim())) || BACK.test(words);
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
const LEAD = /^\s*(?:(?:ok|oke|okay|ja|prima|top|yes|yeah|yep|great|good|perfect|nice|cool|thanks|thank you|lgtm|it works|works|looks good)\b[\s,!.]*)*(?:(?:it|that|this|we|i|everything|all|the change|the feature)(?:'s|'re|'m| is| are| am)?\s+)?(?:(?:all|looks|seems|really|now|finally|totally|so)\s+)?(?:(?:please|now|then|just|let'?s|go ahead and|you can|you may|feel free to)\s+)*(?:(?:commit(?: it)?|done|finish it|ship it|merge it|squash|push(?: it)?)\s+(?:and|then|and then)\s+)?$/;

function saidIn(sentence, word, ends, elsewhere = () => false) {
  const plain = sentence.replace(/[.!;\s]+$/, '');
  if (sentence.endsWith('?') || QUESTION.test(plain)) return false;
  // every place the word stands, until one is the owner's word ("once it is done, commit and push" has two)
  return [...plain.matchAll(new RegExp(word.source, 'g'))].some((m) => !elsewhere(plain.slice(0, m.index)) && saidAt(plain, m, ends));
}

function saidAt(plain, m, ends) {
  const before = plain.slice(0, m.index);
  if (!LEAD.test(before.split(/[,;:–-]/).pop() ?? '')) return false;
  if (/^commit/.test(m[0]) && NOUN_BEFORE.test(before)) return false; // "the commit", "a commit button": a thing, not the act
  const after = plain.slice(m.index + m[0].length);
  return ends.test(after) && !CONDITION.test(before) && !NOT.test(before.split(',').pop() ?? '')
    // "done, no wait"
    && !takesBack(after.replace(/^[\s,!:)–-]+/, ''))
    && !/\b(?:not|isn'?t|aren'?t) (?:yet )?done\b|\bnot finished\b/.test(plain)
    // "done, but the footer is still wrong": the rest takes it back
    && !/^[\s,;:–-]*(?:but|except|though|although|however|only|still|yet)\b|\b(?:but|except|still)\b.*\b(?:wrong|broken|off|missing|fix|change|left)\b/.test(after)
    // "finish it and fix the header first": the other work comes before the finish, so it is not the word yet
    && !/\band\b.*\b(?:first|before|beforehand)\b/.test(after)
    // "well done", "you said it was done", "I thought it was done": praise or someone else's word, not the owner's
    && !/\b(?:well|nicely|said|says|told me|thought|think|claimed|was|were)\s+(?:(?:it|that|this)\s+)?(?:(?:was|is)\s+)?$/.test(before);
}

/** The words of a message as they are read here: in small letters, without smileys. A thumb alone is a yes; "stop asking and merge it" is about the asking. */
function plainWords(prompt) {
  const text = String(prompt ?? '').toLowerCase().replace(/[‘’]/g, "'").replace(/oké/g, 'oke').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (/^(?:(?:👍|✅|👌)[\u{1F3FB}-\u{1F3FF}\uFE0F]?\s*)+$/u.test(text)) return 'yes';
  return text.replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F]+/gu, ' ').replace(/(^|\s)[:;]-?[)d](?=\s|$)/g, '$1').replace(/\bstop asking(?: me)?(?:,| and)?(?= |[.!]|$)/g, '').trim();
}

/** What the owner's message allows: { commit, push, clear }, and { merge } or { noMerge } when they said that of a pull request (clear: they said wait or not yet, which takes an earlier word back). */
export function saidInPrompt(prompt) {
  const { text: raw, scope, malformed } = splitSaveScope(prompt);
  if (malformed) return { commit: false, push: false, clear: false };
  const text = plainWords(raw);
  // a slash command's arguments are a topic or a description (/spec let riders mark a ride as done, /ship done-button), never
  // the owner's approval: the skill asks for that, and the answer is its own message
  if (text.startsWith('/')) return { commit: false, push: false, clear: false };
  const parts = sentences(unquoted(text));
  // the word counts unless a later sentence takes it back: "merge it. no wait, don't"
  const holds = (own, is) => { const last = own.findLastIndex(is); return last >= 0 && !own.slice(last + 1).some((s) => takesBack(s) || FIRST.test(s)); };
  // answers under numbers are each about their own question: a no to the second takes nothing from the first
  const each = /^\d+[.)] /.test(text) ? text.split(/\n(?=\d+[.)] )/).map((one) => sentences(unquoted(one))) : [parts];
  const said = (is) => each.some((own) => holds(own, is));
  // "go ahead and push" is a yes to just that
  const agreed = approves(text), forPush = PUSH.test(text) && !/\b(?:save|commit|finish|done)\b/.test(text);
  const commit = YES.test(text.replace(/[.!\s]+$/, '')) || (agreed && !forPush) || said((s) => saidIn(s, DONE, ENDS, aboutTheApp));
  const push = said((s) => saidIn(s, PUSH, PUSH_ENDS)) || (agreed && PUSH.test(text));
  const noMerge = NO_MERGE.test(unquoted(text)), merge = !noMerge && (said((s) => saidIn(s, MERGE, MERGE_ENDS, aboutTheApp)) || (agreed && /\bmerge\b/.test(text) && !/\bkeep (?:this|that|them)\b/.test(text)));
  const clear = !commit && !push && !merge && (WAITS.test(text) || parts.some(takesBack));
  return { commit, push, clear, ...(merge ? { merge } : {}), ...(noMerge ? { noMerge } : {}), ...(commit && scope ? { scope } : {}) };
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
    if (said.commit) { noted.commit = at; if (said.scope) noted.scope = said.scope; else delete noted.scope; }
    if (said.push) noted.push = at;
    if (said.merge) noted.merge = at;
  }
  return noted;
}
