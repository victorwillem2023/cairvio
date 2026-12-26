import { saidInPrompt } from '../../../payload/workflow/scripts/owner-words.mjs';
import { branchOfSync, formatSaveScope, projectMark, treeOfSync, type SaveScope } from '../../../payload/workflow/scripts/save-scope.mjs';
import type { Changes, Choice, Question, Stage } from '../shared/types';
import { runReplyAction, type ActionTools } from './actions';
import { UNKEPT } from './work';

/** Plain-English notice shown when the person presses a Save button after the work changed. */
export const CHANGED_SINCE_SHOWN = 'The work changed after “Save it” was shown, so it wasn’t saved. Check the newest changes first.';

/** What was shown when Cairvio placed a Save button on the screen. */
export interface ShownSave { id: string; key: string; fromChanges: boolean; scope: SaveScope | null }

/** Whether a button label unambiguously talks about saving/committing finished work (never a design answer about a draft or list). */
export function isWorkSaveLabel(label: string): boolean {
  const clean = label.trim().toLowerCase();
  if (!saidInPrompt(clean).commit) return false;
  return /\b(?:it works|works|looks good|all good|perfect|great|commit|ship it|finish it|save (?:the |my |this )?(?:work|changes?))\b/.test(clean)
    || /^(?:yes|yep|yeah|ok|okay|done)[,!.\s]+(?:save|commit|ship|finish)\b/.test(clean);
}

/** Whether a question title is a handover or general next-step prompt rather than a question about a feature in the app. */
export function isHandoverTitle(title: string): boolean {
  const clean = title.trim();
  if (!clean) return true;
  return /^(?:what(?:’s|'s)? next|what would you like to do(?: next)?|how does (?:it|this|that) look|does (?:it|this|that) (?:work|look)|(?:is|are) (?:it|this|that|everything|all) (?:ok|okay|good|ready|right|fine)|(?:ready(?:\s+(?:to\s+(?:save|commit|push|ship|finish)|for\s+(?:you|review)))?|all (?:good|set)|looks? good|try it(?: out)?)[?!.\s]*$|are you happy\b|happy with\b|(?:shall|should|may|can|want me to|would you like me to) .*\b(?:save|commit|push|ship)\b)/i.test(clean);
}

/** Whether an agent's reply choice is trying to offer a commit/save button under this question. */
export function isAgentSaveChoice(title: string, c: Choice): boolean {
  if (!c.key.startsWith('reply:')) return false;
  return saidInPrompt(c.label).commit && (isWorkSaveLabel(c.label) || isHandoverTitle(title));
}

/** Whether an agent's reply choice is trying to offer a push button under this question. */
export function isAgentPushChoice(title: string, c: Choice): boolean {
  if (!c.key.startsWith('reply:')) return false;
  const said = saidInPrompt(c.label);
  return said.push && !said.commit && isHandoverTitle(title);
}

export interface SaveOfferState {
  playing: boolean;
  spiking: boolean;
  trouble: boolean;
  helped: boolean;
  wakeAt?: number;
  stages: Stage[];
  due?: 'commit' | 'push';
  planned: boolean;
  changes?: Changes[];
  halfway: boolean;
  checkedWork: boolean;
  loose?: boolean;
  pull: boolean;
  was?: string;
  nextId: () => string;
}

/**
 * Places Cairvio's own Save/Push button under finished work and removes any agent save button so an agent button never stands
 * there as if it saves. Keeps existing behaviour for non-save questions and mid-work app questions.
 */
export function applySaveButton(q: Question | null, s: SaveOfferState): { q: Question | null; added: string; replaced: boolean } {
  if (s.playing) return { q: null, added: '', replaced: false };
  if (s.spiking || s.trouble || s.helped || s.wakeAt || (q && (q.kind !== 'reply' || q.choices.some((c) => c.key !== 'yes' && !c.key.startsWith('reply:'))))) {
    return { q, added: '', replaced: false };
  }
  const hasAgentSave = q?.kind === 'reply' && q.choices.some((c) => isAgentSaveChoice(q.title, c));
  const hasAgentPush = q?.kind === 'reply' && q.choices.some((c) => isAgentPushChoice(q.title, c));
  const hasWork = Boolean(s.changes?.length) || Boolean(s.loose);
  const canCommit = !s.stages.includes('commit') && hasWork && !s.halfway
    && ((s.planned && Boolean(s.changes?.length) && (s.due === 'commit' || s.checkedWork)) || hasAgentSave);
  const canPush = !canCommit && !s.pull && !s.loose && s.stages.includes('commit') && !s.stages.includes('push')
    && (s.due === 'push' || hasAgentPush);
  if (canCommit) {
    const id = q?.id ?? s.was ?? s.nextId();
    if (q?.kind === 'reply' && hasAgentSave) {
      const rest = q.choices.filter((c) => !isAgentSaveChoice(q.title, c)).map(({ main: _m, ...c }) => c);
      return { q: { ...q, id, choices: [{ key: 'done', label: 'Save it', main: true }, ...rest] }, added: id, replaced: true };
    }
    const choice: Choice = { key: 'done', label: q ? 'Save it as it is' : 'Save it' };
    return { q: q ? { ...q, id, choices: [...q.choices, choice] } : { kind: 'reply', id, title: UNKEPT, choices: [{ ...choice, main: true }] }, added: id, replaced: false };
  }
  if (canPush) {
    const id = q?.id ?? s.was ?? s.nextId();
    if (q?.kind === 'reply' && hasAgentPush) {
      const rest = q.choices.filter((c) => !isAgentPushChoice(q.title, c)).map(({ main: _m, ...c }) => c);
      return { q: { ...q, id, choices: [{ key: 'push', label: 'Push it', main: true }, ...rest] }, added: id, replaced: true };
    }
    const choice: Choice = { key: 'push', label: 'Push it' };
    return { q: q ? { ...q, id, choices: [...q.choices, choice] } : { kind: 'reply', id, title: 'It is saved, and not on GitHub yet', choices: [{ ...choice, main: true }] }, added: id, replaced: false };
  }
  // Not ready to commit: never leave an obvious agent work-save button standing as if pressing it saves
  if (q?.kind === 'reply' && q.choices.some((c) => c.key.startsWith('reply:') && isWorkSaveLabel(c.label))) {
    const rest = q.choices.filter((c) => !(c.key.startsWith('reply:') && isWorkSaveLabel(c.label)));
    return { q: { ...q, choices: rest }, added: '', replaced: false };
  }
  return { q, added: '', replaced: false };
}

/** A deterministic key for the exact set of shown session changes. */
export const shownKeyOf = (changes?: Changes[]): string => (changes ?? []).map((c) => `${c.topic}=${c.tree}`).sort().join(' ');

/** Captures the exact work and project shown at the moment Cairvio displays a Save button. */
export function shownSaveOf(id: string, project: string, cwd: string, changes?: Changes[], loose?: boolean): ShownSave {
  if (changes?.length) {
    const mark = projectMark(project);
    const work = changes.map((c) => ({ topic: c.topic, tree: c.tree }));
    const scope = mark && work.every((w) => /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(w.tree)) ? { project: mark, work } : null;
    return { id, key: shownKeyOf(changes), fromChanges: true, scope };
  }
  if (loose) {
    const mark = projectMark(cwd), tree = treeOfSync(cwd), topic = branchOfSync(cwd);
    if (mark && tree) return { id, key: `${topic}=${tree}`, fromChanges: false, scope: { project: mark, work: [{ topic, tree }] } };
  }
  return { id, key: '', fromChanges: false, scope: null };
}

/** Appends Cairvio's save scope suffix to Cairvio's own Save button words when bound to a real Git snapshot. */
export const scopedSaveWords = (words: string, scope: SaveScope | null | undefined): string => {
  const suffix = formatSaveScope(scope);
  return suffix ? `${words}${suffix}` : words;
};

/**
 * Verifies right when the person clicks Cairvio's Save button that the work on disk still matches what was shown.
 * Returns `ok: false` (with any refreshed changes) when anything changed after the button was shown.
 */
export async function verifyShownBeforeSave(
  shown: ShownSave | null,
  now: {
    project: string;
    cwd: string;
    changes?: Changes[];
    touches: string[];
    look?: (project: string, topic: string, touches: string[]) => Promise<Changes | null>;
  },
): Promise<{ ok: true; scope: SaveScope | null } | { ok: false; updated?: Changes[] }> {
  if (!shown || !shown.key) return { ok: true, scope: null };
  if (shown.fromChanges && shownKeyOf(now.changes) !== shown.key) return { ok: false };
  if (now.look && now.changes?.length) {
    const live = await Promise.all(now.changes.map((c) => now.look!(now.project, c.topic, now.touches).catch(() => null)));
    if (live.some((c) => !c || !c.areas.length)) return { ok: false, updated: live.filter((c): c is Changes => Boolean(c && c.areas.length)) };
    const found = live as Changes[];
    if (shownKeyOf(found) !== shown.key) return { ok: false, updated: found };
  } else if (shown.scope) {
    const tree = treeOfSync(now.cwd), topic = branchOfSync(now.cwd);
    if (!tree || !shown.scope.work.some((w) => w.topic === topic && w.tree === tree)) return { ok: false };
  }
  return { ok: true, scope: shown.scope };
}

/** Handles a press on Cairvio's own Save button: verifies the work still matches what was shown, else refuses and refreshes. */
export async function runSaveAnswer(opts: {
  q: Extract<Question, { kind: 'reply' }>;
  key: string;
  shown: ShownSave | null;
  project: string;
  cwd: string;
  topic?: string;
  changes?: Changes[];
  touches: string[];
  tools: ActionTools & { look?: (project: string, topic: string, touches: string[]) => Promise<Changes | null> };
  stillOpen: () => boolean;
  commitWords: string;
  ownAdded: boolean;
  pullWords: string | null;
  onChanged: (updated?: Changes[]) => void;
  say: (text: string) => void;
}): Promise<void> {
  const check = await verifyShownBeforeSave(opts.shown, { project: opts.project, cwd: opts.cwd, changes: opts.changes, touches: opts.touches, look: opts.tools.look });
  if (!opts.stillOpen()) return;
  if (!check.ok) { opts.onChanged(check.updated); return; }
  const say = (t: string) => opts.say(scopedSaveWords(t, check.scope));
  if (opts.pullWords) { say(opts.pullWords); return; }
  if (opts.key === 'done' && opts.ownAdded) { say(opts.commitWords); return; }
  await runReplyAction(opts.key, { project: opts.project, topic: opts.topic, tools: opts.tools, say });
}
