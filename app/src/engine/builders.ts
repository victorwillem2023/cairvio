import type { AgentDefinition, HookJSONOutput, PreToolUseHookInput } from '@anthropic-ai/claude-agent-sdk';
import { createHash } from 'node:crypto';
import { isAbsolute, relative, resolve } from 'node:path';
import { BUILDS, modelName } from '../shared/agents';
import type { BuildJob, BuildPart, Model, SessionInfo, Who } from '../shared/types';
import { Part, type Desk } from './desk';
import { KIND, saidYes, startsBuild } from './goahead';
import { UNFINISHED } from './report';
import { writesWork } from './scripted';
import type { Timeline } from './timeline';
import type { Work } from './work';

/** What Claude calls the helper for each part of the building. */
export const HELPER: Record<BuildJob, string> = { build: 'code-builder', design: 'creative-builder', hard: 'stronger-builder' };
const FOR: Record<BuildJob, string> = {
  build: 'Writes and repairs code: logic, data, tests.',
  design: 'Makes creative work: screens, pictures, music, stories.',
  hard: 'Takes over work on which two tries failed.',
};
const RULES = `You build one part of a card for the chat that started you. It gives you the approved plan, the folder to work in and how to check the work.
- Work only in that folder, and read the CLAUDE.md of each folder you touch first. Build nothing the plan doesn't ask for.
- Run the checks that belong to what you changed, and the project's gate once at the end. Put \`cairvio turn --\` before a heavy command outside the gate, when that command exists.
- Never commit, push or sign off. Leave a failing sign-off for the person.
- When a step is held back with a reason, follow that reason.
- End with what you changed, what the checks said, and what is still open.`;
/** After so many tries the stronger model takes over. */
const TRIES = 2;
const EDITS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const SHELLS = new Set(['Bash', 'PowerShell']);
const FAMILY = /opus|sonnet|haiku|fable/i;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

const plain = (id: string) => id.replace(/\[[^\]]*\]$/, '').replace(/-\d{8}$/, '');
const same = (a: string | undefined, b: string | undefined) => Boolean(a && b) && plain(a!) === plain(b!);
const no = (why: string): HookJSONOutput => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } });

const stamp = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/**
 * Which model builds this card. One agent builds all of it: measured, a helper for each part took longer and used more.
 * So the chat itself goes on with the picked model, once, and a helper only comes after failed tries or when the person asks.
 */
export class Builders extends Part {
  constructor(s: Desk, private work: Work) { super(s); }

  private who: Who[] = [];
  /** The model each helper was made with when the program opened. */
  private made: Partial<Record<BuildJob, string>> = {};
  /** The model it was last put on, so one that can't be used isn't tried at each step. */
  private tried = '';
  /** Who changed something since the last checks. The chat's own changes count with the code. */
  private stirred = new Set<'code' | 'creative'>();

  private get claude() { return (this.info.agent ?? 'claude') === 'claude'; }
  /** Reads the person's list again. One that can't be read keeps nobody from working, and one that takes long is there for the next step. */
  async read(patience = 5000) {
    const { who } = this.tools;
    if (!who || !this.claude) return;
    let late: ReturnType<typeof setTimeout> | undefined;
    const reads = who(this.info.project).then((list) => {
      // nothing came back though there is a list: that wasn't an answer
      if (!list.length && this.who.length && (this.tools.listed?.() ?? false)) return;
      this.who = list;
      this.touch();
    }).catch(() => undefined);
    await Promise.race([reads, new Promise<void>((done) => { late = setTimeout(done, patience); })]);
    clearTimeout(late);
  }

  private listed(job: BuildJob) { return this.who.find((w) => w.step === job); }
  /** What the list says, without a choice for this card. */
  private fromList(job: BuildJob): string | undefined {
    const w = this.listed(job);
    return w ? (w.agent === 'claude' && !w.off ? w.id : undefined) : job === 'design' ? this.fromList('build') : undefined;
  }
  /** The model for a part: what the person picked for this card, or else what is in their list. */
  private idFor(job: BuildJob): string | undefined {
    return this.info.parts?.[job] ?? (job === 'design' && !this.listed(job) ? this.idFor('build') : this.fromList(job));
  }
  private jobOf(helper: unknown) { return BUILDS.find((j) => HELPER[j] === helper); }
  /** The helper for a part can be started now, on the model the person picked. */
  private ready(job: BuildJob) {
    const id = this.idFor(job), made = this.made[job];
    return Boolean(id && made && (id === made || FAMILY.test(id)));
  }
  /** Something was picked since the program opened that it can only do by halves. Only Claude has these helpers. */
  get stale() { return this.claude && BUILDS.some((j) => this.idFor(j) !== undefined && this.idFor(j) !== this.made[j]); }
  /** What the chat runs on. Right after another choice it hasn't said so itself yet. */
  private get model() {
    const { wants } = this.info, m = wants ? this.tools.models?.list().find((x) => x.value === wants) : undefined;
    return this.s.model ?? (m ? m.full ?? m.value : wants);
  }

  /** The helpers Claude can start, each with its own model. All three, so one the person only picks later is there too. */
  agents(): Record<string, AgentDefinition> {
    this.made = {};
    if (!this.claude || !BUILDS.some((j) => this.idFor(j))) return {};
    return Object.fromEntries(BUILDS.map((job) => {
      const id = this.idFor(job), model = id ?? 'inherit', effort = this.info.parts?.[job] || !id ? undefined : EFFORTS.find((e) => e === this.listed(job)?.effort);
      this.made[job] = model;
      return [HELPER[job], { description: id ? FOR[job] : 'Only when Cairvio itself tells you to start it.', prompt: RULES, model, ...(effort ? { effort } : {}) }];
    }));
  }

  /** What Claude has to know about them. */
  hint(): string {
    const has = this.claude ? BUILDS.filter((j) => this.made[j] && this.idFor(j)) : [];
    if (!has.length) return '';
    return `You build an approved plan yourself in this chat, the code and the creative part. Cairvio puts this chat on the model the person picked for the work, so start no builder subagent for it, also when /build says so. These helpers are for when the person asks for a helper, or when Cairvio tells you to start one: ${has.map((j) => `"${HELPER[j]}" (${FOR[j]})`).join(' ')} Each already runs on the model the person picked, so give no model. Give a helper the approved plan, the folder and how to check it, not the whole talk.`;
  }

  /** The plan of the work at hand. After a commit in the same talk the next one is only something the agent says, with the line about the kind of work in it. */
  private get plan(): string {
    const last = this.t.items.findLast((it) => (it.kind === 'say' || (it.kind === 'plan' && it.state !== 'older')) && KIND.test(it.text));
    return last && 'text' in last ? last.text : this.work.plan;
  }

  /** The kinds of work in that plan. What it was at the first change stays until the commit, whatever is said meanwhile. */
  private get kinds(): BuildJob[] { return this.info.kinds ?? this.planned; }
  private get planned(): BuildJob[] {
    const { plan } = this, old = Boolean(this.info.built) && stamp(plan) === this.info.built;
    const said = old ? '' : KIND.exec(plan)?.[1]?.trim() ?? '';
    if (/^both\b/i.test(said) || (/\bcode\b/i.test(said) && /\bcreative\b/i.test(said) && !/\bnot\b|\bno\b/i.test(said))) return ['build', 'design'];
    if (/^creative\b/i.test(said)) return ['design'];
    const asked = old ? this.t.items.findLast((it) => it.kind === 'you') : this.t.items.find((it) => it.kind === 'you');
    return !said && asked?.kind === 'you' && /^\/ui\b/.test(asked.text) ? ['design'] : ['build'];
  }

  private inWork(path: string, cwd: string) {
    const at = resolve(cwd, path), roots = [this.info.project, ...(this.s.topic ? [`${this.info.project}-${this.s.topic}`] : []), cwd];
    return !/\.(?:md|mdx|txt)$/i.test(at) && roots.some((r) => { const to = relative(r, at); return Boolean(to) && !to.startsWith('..') && !isAbsolute(to); });
  }

  /** The person said yes to a plan, so a script that writes files builds it. Before that it can be a note for the plan. */
  private get building() { return this.t.stages.includes('build') || saidYes(this.t.items) || this.t.items.some((it) => it.kind === 'plan' && it.state === 'approved'); }
  /** A step that changes something of the card itself. */
  private changes(h: PreToolUseHookInput) {
    const input = (h.tool_input ?? {}) as Record<string, unknown>, path = String(input.file_path ?? input.notebook_path ?? '');
    if (SHELLS.has(h.tool_name)) return !this.s.spiking && this.building && writesWork(String(input.command ?? ''), (p) => this.inWork(p, h.cwd) && !this.tools.held?.(p));
    return EDITS.has(h.tool_name) && (this.work.planned || this.building) && !this.s.spiking && this.inWork(path, h.cwd) && !this.tools.held?.(path);
  }

  /** Looks at a step before Claude takes it. */
  before(h: PreToolUseHookInput): HookJSONOutput {
    const input = (h.tool_input ?? {}) as Record<string, unknown>;
    if (h.tool_name === 'Agent' || h.tool_name === 'Task') return this.starts(input);
    if (!this.changes(h)) return {};
    const helper = h.agent_id ? this.jobOf(h.agent_type) : undefined, { model } = this;
    const by = helper ? this.idFor(helper) : model, hard = this.ready('hard') ? this.idFor('hard') : undefined;
    if (this.tries >= TRIES && hard && helper !== 'hard' && !same(by, hard)) {
      return no(`Two tries didn’t get ${this.info.failed!.names.join(' and ')} right, so the person’s stronger model takes over. ${h.agent_id ? 'Stop here, and end with what you tried and what the checks said. The chat then starts' : 'Start'} the helper "${HELPER.hard}" with the plan, the folder, what was tried and what the checks said.`);
    }
    this.stirred.add(helper === 'design' ? 'creative' : 'code');
    return {};
  }

  /**
   * The model that builds this card. For a plan with both kinds it is the one for the creative part, where a lesser one shows most.
   * On a model the person picked for the chat by hand, only what they picked for this card itself comes before it.
   */
  private get fit(): string | undefined {
    const { byHand, parts } = this.info;
    return this.kinds.toReversed().map((j) => (byHand ? parts?.[j] ?? (j === 'design' && !this.listed(j) ? parts?.build : undefined) : this.idFor(j))).find(Boolean);
  }

  /** Right at the yes to the plan, because the step that writes the first file holds its code already, and often all of it. */
  async begin() { if (!this.s.spiking && startsBuild(this.t.items)) await this.shift(); }
  /** And just before it changes the first file, for a yes that wasn't clear and a model that was picked after it. */
  async move(h: PreToolUseHookInput) { if (!h.agent_id && this.claude && this.changes(h)) await this.shift(); }

  /** Puts the chat on the model for the work. What the person picked for this chat by hand stays. */
  private async shift() {
    if (!this.claude || this.info.over) return;
    this.info.kinds ??= this.planned;
    const { fit, model } = this;
    if (!fit || !model || same(model, fit) || this.tried === fit) return;
    this.tried = fit;
    const had = this.info.wants, was = this.info.moved ?? (had ? { from: had } : {});
    const next = this.valueOf(fit);
    // the person can pick another one in the meantime
    const still = () => this.claude && this.info.wants === next && this.fit === fit;
    try { await this.s.goOn(next); if (still()) this.info.moved = was; } catch { if (still()) await this.s.goOn(had).catch(() => undefined); }
    this.touch();
  }

  private keep(parts: NonNullable<SessionInfo['parts']>) { if (Object.keys(parts).length) this.info.parts = parts; else delete this.info.parts; }
  /** How the agent calls a model, the very same one first. */
  private valueOf(id: string) {
    const all = this.tools.models?.list().filter((m) => m.value !== 'default') ?? [], full = (m: Model) => m.full ?? m.value;
    return (all.find((m) => full(m) === id) ?? all.find((m) => same(full(m), id)))?.value ?? id;
  }

  /** The person picked the model of this chat, or left it to the list again. */
  pick(byHand: boolean) {
    if (byHand) this.info.byHand = true; else delete this.info.byHand;
    delete this.info.moved;
    // the last thing they picked counts
    if (byHand) this.keep(this.info.parts?.hard ? { hard: this.info.parts.hard } : {});
    this.tried = '';
  }

  /** After the commit the next thing is planned again, on the model the chat had before. Says whether that changed something. */
  home(): boolean {
    const { moved } = this.info;
    if (!this.info.over) return false;
    delete this.info.over; delete this.info.kinds; delete this.info.moved;
    this.tried = '';
    if (!moved) return false;
    if (moved.from) this.info.wants = moved.from; else delete this.info.wants;
    return true;
  }

  /** A helper of ours always gets the model the person picked, also when that changed since the program opened. */
  private starts(input: Record<string, unknown>): HookJSONOutput {
    const job = this.jobOf(input.subagent_type), wants = job && this.idFor(job);
    if (!job || !wants) return {};
    const { model: _own, ...rest } = input;
    const family = wants === this.made[job] ? undefined : FAMILY.exec(wants)?.[0].toLowerCase();
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { ...rest, ...(family ? { model: family } : {}) } } };
  }

  /** How often the same one tried in vain: two helpers that each found it red once are no second try. */
  private get tries() { return Math.max(0, ...Object.values(this.info.failed?.by ?? {})); }

  /** Counts the tries: checks that stay red after something was changed for them. */
  checked(before: Timeline) {
    if (before.loose && !this.t.loose) { delete this.info.failed; this.stirred.clear(); this.info.built = stamp(this.plan); this.info.over = true; } // committed: what comes next is new work
    const last = (t: Timeline) => t.items.findLast((it) => it.kind === 'checks');
    const now = last(this.t);
    if (now?.kind !== 'checks' || now === last(before) || now.checks.some((c) => c.name === UNFINISHED)) return;
    const red = now.checks.filter((c) => c.state === 'failed' && !/sign-?off/i.test(c.name)).map((c) => c.name), good = now.checks.filter((c) => c.state === 'ok').map((c) => c.name);
    const was = this.info.failed, open = was?.names.filter((n) => !good.includes(n)) ?? [], still = open.filter((n) => red.includes(n));
    const once = (by: Record<string, number>) => { const next = { ...by }; for (const who of this.stirred) next[who] = (next[who] ?? 0) + 1; return next; };
    if (still.length) this.info.failed = { names: still, by: once(was!.by) };
    else if (open.length) return; // this run says nothing about it
    else if (red.length) this.info.failed = { names: red, by: once({}) }; // red before anyone changed something is no try
    else delete this.info.failed;
    this.stirred.clear();
    // the stronger one starts anew, so the tries before it don't stop it as if it were stuck
    if (this.tries === TRIES && this.ready('hard')) this.t = { ...this.t, fails: {} };
  }

  /** Another model for one part of this card; without one, what is in the list. */
  give(job: BuildJob, value?: string) {
    if (!BUILDS.includes(job) || !this.claude) return;
    const m = value ? this.tools.models?.list().find((x) => x.value === value) : undefined;
    if (value && !m) return;
    const { [job]: _was, ...rest } = this.info.parts ?? {}, parts = m ? { ...rest, [job]: m.full ?? m.value } : rest;
    this.keep(parts);
    this.tried = '';
    const { moved } = this.info;
    // nothing is picked for it anymore, so the chat goes back to what it had
    if (!m && moved && !this.fit) { delete this.info.moved; void this.s.goOn(moved.from).catch(() => undefined); }
    this.touch();
  }

  /** Who builds what, for the person to see. */
  get shown(): BuildPart[] {
    if (!this.claude) return [];
    return BUILDS.flatMap((job): BuildPart[] => {
      const own = this.info.parts?.[job], w = this.listed(job), id = this.fromList(job), listed = w?.model ?? (id && modelName(id));
      if (own) return [{ job, model: modelName(own), id: own, own: true, ...(listed ? { listed } : {}) }];
      if (w && (w.off || w.agent !== 'claude')) return [{ job, model: w.model, listed: w.model, ...(w.off ? {} : { by: w.agent! }) }];
      return id ? [{ job, model: modelName(id), id, listed: modelName(id) }] : [];
    });
  }
}
