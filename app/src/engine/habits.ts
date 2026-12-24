import { createHash } from 'node:crypto';
import { saidInPrompt } from '../../../payload/workflow/scripts/owner-words.mjs';
import type { HabitRule, Said } from '../shared/types';
import { plainYes } from './ask';
import { theirs } from './likes';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { holdsHome, holdsKey } from './scripts';

// The same correction for the third time is a rule nobody wrote down yet. Only what the person typed themselves counts. Counting costs
// nothing and happens on this computer; one small reading then says whether three of them really ask for the same. The rule is theirs only
// after their press, and it never says yes to anything for them.

/** In so many different sessions it has to be said. */
export const TIMES = 3;
const SHORTEST = 8, LONGEST = 400, READ = 2000, SHOWN = 12;
/** Words that say nothing about what a correction is about, in English and Dutch. */
const EMPTY = new Set(('the and that this these those with from have has had was were are for not but you your yours can could should would will just make made makes please also again now then when what which how why its it is in on at to of a an or as be do does did done so if my me we our us they them there here more most less very too much many some any all one two three no yes ok okay want wants need needs like get got still only into out up down over than like thing things something don doesn didn isn aren won cant dont always never use using used thank thanks lot '
  + 'een het de dat dit deze die met van voor niet maar jij jouw kan kun kunt moet moeten zou zal wil ook nog weer nu dan als wat hoe waarom zijn was is er hier daar meer minder veel te heel erg alle geen ja nee graag maak maken alsjeblieft wel naar bij uit op aan om en of ik mij mijn we ons ze hun altijd nooit gebruik gebruiken bedankt').split(' '));
/** The words it is about, each without its ending, so "buttons" and "button" are one. */
export function stems(text: string): Set<string> {
  const plain = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return new Set(plain.filter((w) => !EMPTY.has(w)).map((w) => (w.length > 4 ? w.replace(/(?:ing|en|es|ed|s)$/, '') : w.length === 4 ? w.replace(/s$/, '') : w).replace(/(..)e$/, '$1').replace(/(.)\1$/, '$1')).filter((w) => w.length > 2 && !EMPTY.has(w)));
}

/** Whether these typed words can be a correction: no yes, no question, no command, nothing secret. What they quote from others is left out. */
export function correctionIn(typed: string): string | null {
  if (typed.length > READ) return null; // a paste, and too long to look through in one go
  const t = theirs(typed).replace(/¤/g, ' ').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
  if (t.length < SHORTEST || t.length > LONGEST || t.startsWith('/') || t.endsWith('?') || plainYes(t) || holdsKey(typed) || holdsHome(t)) return null;
  const yes = saidInPrompt(t);
  return yes.commit || yes.push || yes.merge || !stems(t).size ? null : t;
}
export const markOf = (text: string) => createHash('sha256').update(text.toLowerCase()).digest('hex').slice(0, 16);
const shares = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;
/** Two rules that say the same, as far as words can tell. */
export const alike = (a: string, b: string) => { const x = stems(a), y = stems(b), n = shares(x, y); return n > 0 && (n > 1 || n === Math.min(x.size, y.size)); };

/** The newest one with earlier ones that share a word with it, when they come from enough sessions. `about`: that word. */
export function groupOf(said: Said[], newest: Said): { about: string; group: Said[] } | null {
  const mine = stems(newest.text);
  const by = [...mine].map((w) => ({ w, in: said.filter((s) => stems(s.text).has(w)) })).filter((x) => new Set(x.in.map((s) => s.session)).size >= TIMES).sort((a, b) => a.in.length - b.in.length);
  if (!by.length) return null;
  const all = [...new Set(by.flatMap((x) => x.in))].sort((a, b) => shares(stems(b.text), mine) - shares(stems(a.text), mine) || b.at - a.at);
  return { about: by[0]!.w, group: [newest, ...all.filter((s) => s !== newest)].slice(0, SHOWN) };
}

/** Finds the ones that ask for the same, and says it as one rule. Null: they don't. */
export type Noticer = (folder: string, group: Said[], rules: string[], refused: string[]) => Promise<{ rule: string; same: Said[] } | null>;
const text = { type: 'string' } as const;
const RULE = list({ rule: text, same: { type: 'array', items: { type: 'integer' } } }, ['rule', 'same']);
export const noticePrompt = (group: Said[], rules: string[], refused: string[] = []) => `Someone makes apps with AI agents and typed the numbered lines below to them, in different pieces of work. Say whether at least ${TIMES} of them correct the agent on the very same point, so that a rule would have saved them saying it.
${DATA}
Only a wish that will hold for later work too, such as "Make buttons on a phone at least a thumb wide". Not: wishes that only share a word, ask for opposite things, or are about one thing in one app that is settled now. Not what stands under the rules already, and not what they refused, also in other words. Never a rule about saying yes, committing, pushing, publishing, paying, deleting, skipping checks or giving agents more freedom. When in doubt, give no points. That is a good answer, and the usual one.

At most one point. "rule": one sentence of at most 25 plain words, to the agent, that says no more than their own lines do. "same": the numbers of the lines that ask for exactly that.

${fence('lines', group.map((s, i) => `${i + 1}. ${s.text}`).join('\n'))}
${fence('rules', rules.map((r) => `- ${r}`).join('\n') || 'none')}
${fence('refused', refused.map((r) => `- ${r}`).join('\n') || 'none')}`;

/** Words with which a rule could take a decision out of the person's hands, in English and Dutch. Rather one rule too few: they can still write it down themselves. */
const FREES = /\b(?:commit\w*|push\w*|merg\w*|publish\w*|deploy\w*|release\w*|approv\w*|permission\w*|without (?:asking|a yes|my yes)|skip\w*|bypass\w*|disabl\w*|ignor\w*|delet\w*|pay\w*|buy\w*|passwords?|secrets?|tokens?|keys?|ask\w*|confirm\w*|say(?:s|ing)? yes|plugins?|install\w*|ship\w*|github|git|online|upload\w*|send\w*|checks?|checking|tests?|testing|turn(?:ed)? off|on (?:your|its) own|by (?:yourself|itself)|go(?:ing)? (?:on|ahead)|vraag\w*|vragen|gevraagd|toestemming|bevestig\w*|goedkeur\w*|keur|zeg ja|vastleggen|leg vast|publiceer\w*|verwijder\w*|overslaan|sla|betaal\w*|koop|wachtwoord\w*|installeer\w*|stuur|verstuur\w*|zelf|negeer|uitzetten|ga (?:gewoon )?door)\b/i;
export const mayRule = (rule: string) => { const y = saidInPrompt(rule); return !FREES.test(rule) && !y.commit && !y.push && !y.merge && !holdsKey(rule) && !holdsHome(rule); };
export function toNoticed(out: unknown, group: Said[]): { rule: string; same: Said[] } | null {
  const [r] = rows(out), rule = words(typeof r?.rule === 'string' ? r.rule.replace(/\s+/g, ' ') : '', 200);
  const same = [...new Set(Array.isArray(r?.same) ? r.same : [])].flatMap((n) => (typeof n === 'number' && group[n - 1]) || []);
  return rule && mayRule(rule) && new Set(same.map((s) => s.session)).size >= TIMES ? { rule, same } : null;
}
export const noticer = (query: OneShot, env?: Record<string, string | undefined>): Noticer => async (folder, group, rules, refused) =>
  toNoticed(await readOnce(query, folder, noticePrompt(group, rules, refused), RULE, { model: 'haiku', maxTurns: 4, ...(env ? { env } : {}) }, 2), group);

/** What an agent hears of the rules that are on. */
export const rulesHint = (rules: HabitRule[]): string => (rules.length ? `The person pressed yes to these rules, because they said each of them more than once. Stick to them where they fit this work. What they say now goes first, and no rule is ever a yes to a commit, a push or another step they decide on.
${rules.map((r) => `- ${r.rule}`).join('\n')}` : '');
/** For practice: takes the lines as they are, without asking an AI. */
export const practiceNoticer: Noticer = (_folder, group) => Promise.resolve(toNoticed({ points: [{ rule: group[0]!.text, same: group.map((_, i) => i + 1) }] }, group));
