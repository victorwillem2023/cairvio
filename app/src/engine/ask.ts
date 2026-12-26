import type { Asks, Choice, Offered, Question } from '../shared/types';
import { actionsFrom, besides, isYes, stripActions } from './actions';
import { matchesOffered, offeredFrom } from './own-choices';
import { readPlanReply } from './own-words';
export { ACTIONS_HINT, runReplyAction, stripActions } from './actions';
export type { Offered };
/** Choices really offered by an agent turn, always computed on the full text before stripping. */
export const offeredIn = (text: string): Offered => offeredFrom(text, askFrom(text, ''));

const plain = (s: string) => stripActions(s).replace(/[*_`]/g, '').replace(/^>\s?/gm, '').trim();

/**
 * The question at the end of a turn. Cairvio's skills close with "Needed from you:", so that line leads;
 * without it, a closing question counts. The buttons only ever send words the person could have typed.
 */
export function askFrom(text: string, id: string): Question | null {
  const buttons = actionsFrom(text, id), own = ownFrom(text, id, buttons);
  return buttons && own?.kind === 'reply' ? { ...own, choices: besides(own.choices, { ...buttons, title: own.title }) } : own;
}
/** The same question with only the buttons Cairvio reads out of the words themselves. */
function ownFrom(text: string, id: string, buttons = actionsFrom(text, id)): Question | null {
  const own = inWords(plain(text), id);
  // the words lead where they ask for a yes, or for more than one answer
  if (!buttons || (own?.kind === 'reply' && (own.each || own.choices.some(isOwn)))) return own;
  const asked = inWords(plain(`Needed from you: ${buttons.title}`), id);
  return { ...buttons, choices: asked?.kind === 'reply' ? asked.choices.filter(isOwn) : [] };
}
const isOwn = (c: Choice) => c.key === 'done' || c.key === 'push' || c.key === 'yes';

function inWords(clean: string, id: string): Question | null {
  const at = clean.toLowerCase().lastIndexOf('needed from you:');
  if (at < 0) {
    const last = clean.split('\n').filter(Boolean).at(-1) ?? '';
    const title = last.split(/(?<=[.!?])\s+/).at(-1) ?? last;
    // another question before it needs words as well, so no button answers them both
    const more = /^\s*\d[.)].*\?\s*$/m.test(clean) || clean.split('\n').filter(Boolean).slice(-3).join(' ').slice(0, -1).includes('? ');
    const choices = approvals(title.toLowerCase()).filter((c) => !more || c.key !== 'yes');
    const arch = choices.length ? [] : archProposal(last);
    // "Reply "commit" to go ahead." asks as well, without a question mark
    return last.endsWith('?') || arch.length || (/^(?:just |please |then )*(?:say|reply|type|answer)\b/i.test(title) && choices.length) ? { kind: 'reply', id, title, choices: choices.length ? choices : arch } : null;
  }
  const rest = clean.slice(at + 'needed from you:'.length).trim();
  const raw = ownLines(clean.slice(at + 'needed from you:'.length)), lines = raw.map((l) => l.trim());
  const numbered = lines.map((l) => /^(\d)[.)]\s+(.+)$/.exec(l)).filter((m) => m !== null);
  const first = lines.findIndex((l) => /^\d[.)]\s/.test(l));
  // what stands under the numbers is no title for them
  const intro = lines.find((l, i) => !/^\d[.)]\s/.test(l) && (numbered.length < 2 || i < first));
  // numbered questions and requests are answered in words, so they are no choices to press
  const open = numbered.some((m) => /\?$/.test(m[2]!) || /^(?:say|tell|send|give|look|check|open|answer|let me know)\b/i.test(m[2]!));
  const asked = rest.toLowerCase();
  const yes = approvals(asked).filter((c) => c.key !== 'yes' || numbered.length < 2);
  // "Which one?" over a button that commits is another question than the button answers
  const beside = numbered.length > 1 && !open && yes.length > 0;
  const title = (intro ?? (numbered.length > 1 ? (open ? `${numbered.length} things need your answer` : beside ? 'Read these before you answer' : 'Which one?') : numbered[0]?.[2] ?? 'Your answer')).replace(/^(?:a|your) yes to (.+?)\.?$/i, 'say yes to $1?');
  // Beside a "say done", numbers are questions to answer in words, not choices to press.
  if (numbered.length > 1 && !open && !yes.length) {
    const choices = numbered.map((m, i): Choice => ({ key: m[1]!, label: m[2]!, main: i === 0 }));
    // what stands above it is part of the question too: "I will erase the old data" changes what "Which one?" means
    const whole = lines.length === numbered.length + (intro ? 1 : 0) && (!intro || (first === 1 && title === intro)) && !clean.slice(0, at).trim();
    return { kind: 'reply', id, title, choices, ...(whole ? { whole: true as const } : {}) };
  }
  const each = open || beside ? questionsIn(raw) : [], ways = yes.length || numbered.length ? [] : waysIn(rest, clean.slice(0, at));
  if (ways.length) return { kind: 'reply', id, title: title[0]!.toUpperCase() + title.slice(1), choices: ways };
  const extra = yes.length || each.length > 1 ? [] : [...archProposal(clean), ...nextSteps(rest)];
  return { kind: 'reply', id, title: open && each.length > 1 && !intro ? `${each.length} things need your answer` : title[0]!.toUpperCase() + title.slice(1), choices: yes.length ? yes : extra, ...(each.length > 1 ? { each } : {}) };
}

/** 'Say "yes, with 1" or "yes, with 2"': a yes that also picks a way. What the way is stands above it, under that number. */
function waysIn(rest: string, above: string): Choice[] {
  const said = [...new Set([...rest.matchAll(/["“](yes,? (?:with|to|for) [^"“”\n]{1,40})["”]/gi)].map((m) => m[1]!.trim()))];
  if (said.length < 2 || said.length > 4 || said.some((s) => isYes(`reply:${s}`) || BEYOND.test(s.toLowerCase()))) return [];
  return said.map((s): Choice => {
    const nr = /\b(\d)$/.exec(s)?.[1], way = nr && new RegExp(`^\\s*${nr}[.)]\\s+([^\\n]+)`, 'm').exec(above)?.[1]?.split(/(?<=[.:])\s/)[0]?.replace(/[.:]$/, '').slice(0, 80);
    return { key: `reply:${s}`, label: s[0]!.toUpperCase() + s.slice(1), ...(way ? { hint: way } : {}) };
  });
}

/** The lines, with numbers that stand deeper joined to the question above them: those are its options, and no questions. */
function ownLines(rest: string): string[] {
  const all = rest.replace(/\t/g, '    ').split('\n'), deep = (l: string) => /^ *(?=\d[.)]\s)/.exec(l)?.[0].length ?? -1;
  // what stands on the line of "Needed from you:" itself says nothing about how deep the others are
  const least = Math.min(...all.slice(1).map(deep).filter((n) => n >= 0));
  const out: string[] = [];
  all.forEach((l, i) => {
    if (!l.trim()) return;
    if (i && out.length && deep(l) > least + 1) out[out.length - 1] += ` ${l.trim()}`; else out.push(i ? l : l.trim());
  });
  return out;
}

/** Each numbered question with its own buttons, and a "say done" under them. Without buttons it is answered in words. */
function questionsIn(raw: string[]): Asks[] {
  const all: { n: string; text: string }[] = [];
  for (const l of raw) {
    const m = /^\s*(\d)[.)]\s+(.+)$/.exec(l), last = all.at(-1);
    if (m) all.push({ n: m[1]!, text: m[2]!.trim() });
    else if (last?.n && /^\s/.test(l)) last.text += ` ${l.trim()}`;
    else if (last && approvals(l.trim().toLowerCase()).length) all.push({ n: '', text: l.trim() });
  }
  return all.map((q) => ({ ...q, choices: approvals(q.text.toLowerCase()).flatMap(({ main: _main, ...c }): Choice[] => (c.key === 'yes' ? [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }] : [c])) }));
}

const quoted = (s: string) => { const words = s.replace(/["“”]/g, '').replace(/\s+/g, ' ').trim(); return words && `“${words}”`; };
/** What the person answered, as they would type it: under the agent's own numbers, and only the ones they answered. `keys`: "0:yes" for a button, "1=blue" for words. Typed words stand between quotes: a "done" about something else is no yes to a commit. */
export function answersTo(each: Asks[], keys: string[]): string {
  return each.flatMap((q, i) => {
    const key = keys.find((k) => k.startsWith(`${i}:`) || k.startsWith(`${i}=`));
    const said = key?.slice(`${i}:`.length) ?? '';
    const text = key?.[`${i}`.length] === '=' ? quoted(said) : q.choices.some((c) => c.key === said) ? said : '';
    return text ? [q.n ? `${q.n}. ${text}` : text] : [];
  }).join('\n');
}

/** "Does it work?", "Are you happy with it?" or "Tell me if anything looks off": those are about the hand-over itself. */
const ABOUT = /(?:^|[\s:,(*])(?:(?:does|do|is|are) (?:it|this|that|these|they|everything|all)\b.*\b(?:works?|right|good|ok(?:ay)?|fine|looks?)|(?:do|can) you (?:see|notice)\b|are you happy\b|(?:works?|looks?|all) (?:good|right|ok(?:ay)?|fine)\b|(?:tell me|let me know) (?:if (?:any|some)thing|what(?: is|’s|'s) wrong|how it|what you (?:think|see))|\b(?:commit|push|github)\b)/i;
/** A question that asks something else than the hand-over does. One to choose something always is. */
const ownQuestion = (text: string) => !approvals(text.toLowerCase()).some((c) => c.key === 'done' || c.key === 'push') && (!ABOUT.test(text) || /\b(?:which|or)\b/i.test(text));
/** Whether the hand-over asks something of its own beside "say done": then that waits for the person first. `answered`: what they answered already. */
export function asksMore(q: Question, said: string, answered: string[] = []): boolean {
  if (q.kind !== 'reply') return false;
  if (q.each) return q.each.some((e) => !answered.includes(e.text) && (e.text.includes('?') || /^(?:tell|send|give|answer|let me know)\b/i.test(e.text)) && ownQuestion(e.text));
  const clean = plain(said), at = clean.toLowerCase().lastIndexOf('needed from you:');
  return (at < 0 ? [] : clean.slice(at + 'needed from you:'.length).match(/[^.!?\n]+\?/g) ?? []).some(ownQuestion);
}

/** A yes to the plan itself, and to nothing beside it. */
const PLAN_YES = /^(?:say yes to (?:(?:go on with |start (?:on |with )?)?(?:this|the) plan|(?:go on and )?build (?:it|this)(?: (?:that|this) way)?)|(?:shall|should|may) i (?:build (?:it|this)|go on with (?:this|the) plan)(?: (?:that|this) way)?(?: now)?)\?$/i;
/** It asks for words, without a question mark. */
const FOR_WORDS = /\b(?:(?:tell|let|give|send) me|your (?:call|choice|answer)|up to you|unless you|needs? your|waits? for you|say ["“'\w]|reply|(?:please|you|first) (?:choose|pick|decide|confirm|check|approve))\b|(?:^|[.!:]\s+|\n\s*(?:[-*]\s+|\d[.)]\s+)?)(?:choose|pick|decide|confirm|answer|approve)\b/i;
/** More than building: what goes out, costs something or is hard to take back. In doubt the question comes, and that costs one press. */
const BEYOND = /\b(?:push|commit|merg|delet|remov|eras|wip(?:e|ing)|drop(?:s|ped)? |empt(?:y|ies)|clear(?:s|ed)? |reset|overwrit|replac|releas|publish|deploy|ship|send|sent|mail|pay|paid|buy|charg|cost|upgrad|cancel|throw|online|verwijder|wis |leegma|overschrijf|publice|verstu|stuur|betaal|koop)\w*/i;
/** Whether the agent asks only for a yes to its plan. "Build it as planned" is that yes already, so it counts only when nothing else is asked or announced. `before`: what it said earlier in this turn. */
export function asksPlan(q: Question | null, said: string, before: string[] = []): boolean {
  if (q?.kind !== 'reply' || q.each || q.choices.length !== 1 || q.choices[0]!.key !== 'yes' || !PLAN_YES.test(q.title)) return false;
  const clean = plain(said), parts = clean.split(/needed from you:/i);
  if (parts.length > 2) return false;
  // the closing question itself, and everything around it
  const end = (parts[1] ?? clean.split('\n').at(-1)!).trim(), last = parts.length === 2 ? end : end.split(/(?<=[.!?])\s+/).at(-1)!;
  if (end.includes('\n') || !PLAN_YES.test(last.replace(/^(?:a|your) yes to (.+?)\.?$/i, 'say yes to $1?'))) return false;
  const around = parts.length === 2 ? parts[0]! : clean.slice(0, clean.lastIndexOf(last));
  return ![around, ...before.map(plain)].some((t) => t.includes('?') || FOR_WORDS.test(t) || BEYOND.test(t));
}

/** The text without its closing "Needed from you:" part, which stands above the chat as the question. */
export function withoutAsk(text: string): string {
  const clean = stripActions(text);
  const at = [...clean.matchAll(/^[>*_\s]*needed from you\b/gim)].at(-1);
  return at ? clean.slice(0, at.index).replace(/[>\s]+$/, '') : clean;
}

const POLITE = String.raw`(?:(?:now|also|then|just|please|go ahead and)\s+)*`;
/** "Shall I …", and what it would do. */
const SHALL = new RegExp(String.raw`(?:^|[\s,(])(?:shall i|should i|may i|can i|do you want me to|want me to|would you like me to|(?:is it )?ok(?:ay)? (?:to|if i)|ready for me to|ready to)\s+${POLITE}(.+)\?$`);
/** Questions about what stands above them. */
const RIGHT = /(?:^|[\s,(])(?:(?:does|do) (?:this|that|the plan|these) (?:look|sound|work)(?: (?:good|right|ok|okay|fine))?|(?:is|are) (?:this|that|these|the plan) (?:ok|okay|good|fine|right)|(?:looks?|sounds?) (?:good|right|ok|okay)|do you agree)(?: (?:to|with|for) (?:you|this|that|it|(?:the|this) plan))?\?$/;
/** Cairvio's own short way to ask: "Needed from you: try the map files first?" */
const TRY = /^(?:try|start|fix|build|make|add|keep|use|go on|continue|go ahead)\b(.*)\?$/;
/** What makes a yes say nothing: a choice, a question for words, or something the person has to give. */
const OPEN = /\bor\b(?! not\b)|\s\/\s|\b(?:which|what|how|where|when|who|whose|why|anything|something|is there|are there)\b|^(?:ask|see|have|get|know)\b/;
const WAITS = /\b(?:before|until|without|instead|not|later|leave|after)\b/;
const IT = String.raw`(?:it|this|that|them|everything|(?:this|the|these) (?:changes?|work|fix|repair))`;
/** "commit this change to the ring": which part of the work it is, in one or two words. More words can be another place, another time or an exception. */
const PART = String.raw`(?<=^commit )(?:this|that|the|these|those|your) (?:changes?|work|fix(?:es)?|repairs?) (?:to|in|on|of|for) (?:the|your|this) (?!(?:\S+ )?(?:main|github|origin|branch|fork|repo|repository|remote|folder|copy|line|dev|develop|staging|production|release|server|and|then|but|with|without|before|after|until|while|except|later|not)\b)[\w’'-]+(?: (?!now\b)[\w’'-]+)?`;
/** "commit the coin game to this project": the whole of it, by its name. Any other word than game or app can be a part of the work. */
const NAMED = String.raw`(?<=^commit )(?:the|this|your) (?:(?!(?:other|rest|first|second|half|part|old|or|and|but|not)\b)[\w’'-]+ )?(?:game|app|site|website) to (?:this|the|your) project(?:(?:’s|'s) history)?`;
/** What Cairvio's own save does anyway: the folder of the work goes when it is on main. */
const CLOSE = String.raw`,? and (?:then )?(?:close|finish|remove|clean up) (?:the|this|its) (?:trial(?: version)?|work ?tree|session|(?:trial|work) folder)`;
/** The act itself, and nothing around it: "commit to one colour" and "push the title down" are something else. */
const SEND = new RegExp(String.raw`^(commit|push)(?: (?:${PART}|${NAMED}|${IT}))?(?: now)?(,? and (?:then )?push(?: ${IT})?)?(?: (?:to|on) (?:local |the )?(?:main|github|origin|branch|main branch))?(?:${CLOSE})?(?: now)?$`);
const ASKED_FOR = /\b(?:a|your) (?:yes|go|ok|okay|approval)\b|\b(?:you|please|to) approve (?:this|that|it|the plan)\b|^approve (?:this|that|it|the plan)\b/;

/** "Do you say yes to this plan, so I can build it?" With a choice or a thing to do first in it, a bare yes says too little. */
const YES_TO_PLAN = /\byes to (?:this|the) plan\b/, NOT_BARE = /\b(?:or|which|what|how|where|when|before|after|first)\b/;
const yesToPlan = (ask: string) => YES_TO_PLAN.test(ask) && !NOT_BARE.test(ask);

/** The words the agent asks for: say "done", or "push" to send it too. What stands on a button of the app, or goes in a terminal, is not for here. */
function words(ask: string): Set<string> {
  const out = new Set<string>();
  for (const line of ask.split(/(?<=[.!?])\s+|\n/)) {
    if (/\?$/.test(line) && !/\b(?:can|could|will|would) you\b/.test(line)) continue;
    const at = /^(?=["“'])|\b(?:say|reply|answer|type|respond)\b/.exec(line);
    const from = at && line.slice(at.index + at[0].length);
    // "don't say done yet", "before you say done": not now
    if (!from || /\b(?:not|don['’]?t|never|before|until|i will|i['’]ll|must|should)\b/.test(line.slice(0, at.index)) || /\b(?:terminal|console|field|box|prompt)\b/.test(from)) continue;
    for (const m of from.matchAll(/["“'](yes|go|ok|go ahead|done|save it|save|commit|finish it|push)["”']/g)) out.add(m[1]!);
    const bare = /^ (?:with )?(done|push|yes|go)\b/.exec(from)?.[1];
    if (bare) out.add(bare);
  }
  return out;
}

/** Owner-only Cairvio confirmations that should be a button right in Cairvio instead of a terminal command. */
function archProposal(clean: string): Choice[] {
  const n = /\barch\b[^\n]*--approve\s+(\d+)\b/i.exec(clean)?.[1] ?? (/\bterminal\b/i.test(clean) && /\bapprove\b/i.test(clean) ? /\bproposal\s+(\d+)\b/i.exec(clean)?.[1] : undefined);
  if (n) return [{ key: `arch-approve:${n}`, label: `Approve Proposal ${n}`, main: true }];
  if (/--ok-loosened\b/i.test(clean)) return [{ key: 'ok-loosened', label: 'Accept looser rules', main: true }];
  return [];
}
/** Offers to commit/push (or open a PR) and/or start a named card in its own separate session. */
function nextSteps(rest: string): Choice[] {
  const out: Choice[] = [];
  if (/\b(?:whether you (?:would like|want) (?:me )?to|would you like (?:me )?to)\s+commit\b(?!\s+to\b)/i.test(rest) && !/\b(?:before|until|not|don['’]?t)\s+(?:you\s+|i\s+)?(?:commit|push)|\blocally\b|\b(?:no|without)\s+(?:a\s+)?push/i.test(rest)) {
    out.push({ key: 'commit-push', label: 'Save it and push', main: true });
  }
  const card = /\b(?:start(?:ing)?(?:\s+working)?\s+on|work(?:ing)?\s+on|begin)\s+card\s*#?(\d+)\b/i.exec(rest)?.[1];
  if (card) out.push({ key: `start-card:${card}`, label: `Start card #${card}` });
  return out;
}

/** The buttons for a question. The agent may only commit or push after those very words, and takes a bare yes for a commit too: so in doubt there is none, and the person types. */
function approvals(ask: string): Choice[] {
  const said = words(ask), act = SHALL.exec(ask)?.[1] ?? /^((?:commit|push)\b.*)\?$/.exec(ask.trim())?.[1] ?? '';
  const send = SEND.exec(act);
  const done = said.has('done') || said.has('save it') || said.has('save') || said.has('commit') || said.has('finish it') || send?.[1] === 'commit';
  const push = said.has('push') || send?.[1] === 'push' || Boolean(send?.[2]);
  const both: Choice[] = [];
  if (done) both.push({ key: 'done', label: 'Save it', main: true });
  if (push) both.push({ key: 'push', label: 'Push it', main: !done });
  if (both.length) return both;
  const yes = said.has('yes') || said.has('go') || said.has('ok') || said.has('go ahead') || ASKED_FOR.test(ask) || yesToPlan(ask) || yesNo(ask, act);
  return yes && !/\b\d\b.*\b(?:or|both)\b/.test(ask) ? [{ key: 'yes', label: 'Yes, go ahead', main: true }] : [];
}
function yesNo(ask: string, act: string): boolean {
  if ((ask.match(/\?/g)?.length ?? 0) !== 1 || OPEN.test(ask) || OPEN.test(act)) return false;
  if (/^(?:commit|push)\b/.test(act) || (/\b(?:commit|push)\b/.test(ask) && WAITS.test(ask))) return false;
  return Boolean(act) || RIGHT.test(ask) || TRY.test(ask);
}

/** A plain yes, and nothing more: "yes, but smaller" is not one. */
export const plainYes = (text: string) => readPlanReply(text) === 'yes';
/** Whether what the person said about a plan can be the yes to it. A choice only counts when `offered` shows it really stood in the plan or its buttons. */
export function agreed(text: string, _told: boolean, offered?: Offered | Question | string | null): boolean {
  const reply = readPlanReply(text);
  if (reply === 'yes') return true;
  if (!offered) return false;
  const choices = typeof offered === 'string' ? offeredFrom(offered, askFrom(offered, '')) : 'kind' in offered ? offeredFrom('', offered) : offered;
  return matchesOffered(text, choices);
}

const BUILD = new RegExp(String.raw`^(?:(?:go ahead|proceed|start|begin|continue)(?: with (?:it|this|that|the plan|the changes?))?$|(?:build|make|implement|apply|do|add|change|fix|start on)\s+(?:it|this|that|these|them|the (?:plan|changes?|fix|feature))\b)`);
/** "Say “yes” to build it", "a yes to go on with this plan": what the yes is for. */
const SAY_YES = /^(?:(?:say|reply|answer|type) (?:with )?)?(?:a |your )?["“'‘]?(?:yes|go|go ahead|ok|okay)["”'’]?,? (?:to|and i(?:['’]ll| will)) (.+?)[.?]?$/;
/** The plan itself, by name. */
const THE_PLAN = /^(?:(?:go on|go ahead|start|build|begin|continue)(?: with| on)? )?(?:this|the) plan(?: (?:that|this) way)?(?: now)?$/;
/**
 * Whether a closing question asks for a yes to build what stands above it, instead of to something small on the way.
 * `sure`: it says so in words Cairvio's own skills use, or there are points above it.
 */
export function asksToBuild(text: string): { sure: boolean } | null {
  // the agent's buttons can say which way, and the question under the plan stays the same one
  const ask = ownFrom(text, '');
  if (ask?.kind !== 'reply' || !ask.choices.some((c) => c.key === 'yes')) return null;
  const clean = plain(text);
  const at = clean.toLowerCase().lastIndexOf('needed from you:');
  const asked = (at < 0 ? ask.title : clean.slice(at + 'needed from you:'.length)).trim().toLowerCase();
  if (ASKED_FOR.test(asked) || yesToPlan(asked)) return { sure: true };
  const above = (at < 0 ? clean.slice(0, clean.lastIndexOf(ask.title)) : clean.slice(0, at)).trim();
  const points = (above.match(/^\s*(?:[-+]|\d+[.)])\s+\S/gm) ?? []).length > 1;
  const act = SHALL.exec(asked)?.[1] ?? SAY_YES.exec(asked)?.[1] ?? '';
  if (above.length > 60 && THE_PLAN.test(act || asked.replace(/[.?]$/, ''))) return { sure: true };
  // POLITE takes "go ahead and" along, so "go ahead" that is left stands for the work itself
  return above.length > 60 && (BUILD.test(act) || (points && RIGHT.test(asked))) ? { sure: points } : null;
}
