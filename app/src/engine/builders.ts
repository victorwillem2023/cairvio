import type { AgentDefinition, HookJSONOutput, PreToolUseHookInput } from '@anthropic-ai/claude-agent-sdk';
import { isAbsolute, relative, resolve } from 'node:path';
import { BUILDS, modelName } from '../shared/agents';
import type { BuildJob, BuildPart, Who } from '../shared/types';
import { Part, type Desk } from './desk';
import { UNFINISHED } from './report';
import type { Timeline } from './timeline';
import type { Work } from './work';

/** What Claude calls the helper for each part of the building. */
export const HELPER: Record<BuildJob, string> = { build: 'code-builder', design: 'creative-builder', hard: 'stronger-builder' };
const FOR: Record<BuildJob, string> = {
  build: 'Writes and repairs code: logic, data, tests.',
  design: 'Makes creative work: screens, pictures, music, stories.',
  hard: 'Takes over work on which two tries failed, or when the person asks for the stronger model.',
};
const RULES = `You build one part of a card for the chat that started you. It gives you the approved plan, the folder to work in and how to check the work.
- Work only in that folder, and read the CLAUDE.md of each folder you touch first. Build nothing the plan doesn't ask for.
- Run the checks that belong to what you changed, and the project's gate once at the end. Put \`cairvio turn --\` before a heavy command outside the gate, when that command exists.
- Never commit, push or sign off. Leave a failing sign-off for the person.
- When a step is held back with a reason, follow that reason.
- End with what you changed, what the checks said, and what is still open.`;
/** So much the chat changes itself after each thing the person says: a helper costs more than a small repair. */
const SMALL = 3;
/** After so many tries the stronger model takes over. */
const TRIES = 2;
const EDITS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const FAMILY = /opus|sonnet|haiku|fable/i;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

const plain = (id: string) => id.replace(/\[[^\]]*\]$/, '').replace(/-\d{8}$/, '');
const same = (a: string | undefined, b: string | undefined) => Boolean(a && b) && plain(a!) === plain(b!);
const no = (why: string): HookJSONOutput => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } });

/** Which model builds which part of this card, and that it really is that one. */
export class Builders extends Part {
  constructor(s: Desk, private work: Work) { super(s); }

  private who: Who[] = [];
  /** The model each helper was made with when the program opened. */
  private made: Partial<Record<BuildJob, string>> = {};
  /** What the chat changed itself since the person last spoke. */
  private own = { after: '', count: 0 };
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
    return this.s.model ?? (m ? m.full ?? m.value : undefined);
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
    return `To build an approved plan, start the helper for that kind of work: ${has.map((j) => `"${HELPER[j]}" (${FOR[j]})`).join(' ')} Each already runs on the model the person picked, so give no model. When a card has both kinds, build the code first. Give a helper the approved plan, the folder and how to check it, not the whole talk. Send follow-up work of the same kind to the helper that did it, when it can still be reached. Up to ${SMALL} small changes you make yourself. If your own model is the one picked for all of the work, build it yourself.`;
  }

  /** The kinds of work in the plan, as the person approved it. */
  private get kinds(): BuildJob[] {
    const said = /kind of work:?[*_\s]*([^\n]+)/i.exec(this.work.plan)?.[1]?.trim() ?? '';
    if (/^both\b/i.test(said) || (/\bcode\b/i.test(said) && /\bcreative\b/i.test(said) && !/\bnot\b|\bno\b/i.test(said))) return ['build', 'design'];
    if (/^creative\b/i.test(said)) return ['design'];
    const first = this.t.items.find((it) => it.kind === 'you');
    return !said && first?.kind === 'you' && /^\/ui\b/.test(first.text) ? ['design'] : ['build'];
  }

  private inWork(path: string, cwd: string) {
    const at = resolve(cwd, path), roots = [this.info.project, ...(this.s.topic ? [`${this.info.project}-${this.s.topic}`] : []), cwd];
    return !/\.(?:md|mdx|txt)$/i.test(at) && roots.some((r) => { const to = relative(r, at); return Boolean(to) && !to.startsWith('..') && !isAbsolute(to); });
  }

  /** Looks at a step before Claude takes it. */
  before(h: PreToolUseHookInput): HookJSONOutput {
    const input = (h.tool_input ?? {}) as Record<string, unknown>;
    if (h.tool_name === 'Agent' || h.tool_name === 'Task') return this.starts(input);
    const path = String(input.file_path ?? input.notebook_path ?? '');
    if (!EDITS.has(h.tool_name) || !this.work.planned || this.s.spiking || !this.inWork(path, h.cwd) || this.tools.held?.(path)) return {};
    const helper = h.agent_id ? this.jobOf(h.agent_type) : undefined, { model } = this;
    const by = helper ? this.idFor(helper) : model, hard = this.ready('hard') ? this.idFor('hard') : undefined;
    if (this.tries >= TRIES && hard && helper !== 'hard' && !same(by, hard)) {
      return no(`Two tries didn’t get ${this.info.failed!.names.join(' and ')} right, so the person’s stronger model takes over. ${h.agent_id ? 'Stop here, and end with what you tried and what the checks said. The chat then starts' : 'Start'} the helper "${HELPER.hard}" with the plan, the folder, what was tried and what the checks said.`);
    }
    if (!helper) {
      // after a commit the plan says nothing about what comes next, so either kind will do
      const past = this.t.stages.includes('commit'), wants = (past ? ['build', 'design'] as const : this.kinds).filter((j) => this.ready(j)), other = (j: BuildJob) => !same(model, this.idFor(j));
      if (model && wants.length && (past ? wants.every(other) : wants.some(other))) {
        const after = this.t.items.findLast((it) => it.kind === 'you')?.id ?? '';
        if (this.own.after !== after) this.own = { after, count: 0 };
        if (this.own.count >= SMALL) {
          const names = wants.map((j) => `"${HELPER[j]}"${wants.length > 1 ? ` for the ${j === 'build' ? 'code' : 'creative part'}` : ''}`).join(' or ');
          return no(`The person picked another model for this work. ${h.agent_id ? `Stop here and end with what is left. The chat then starts the helper ${names}` : `Start the helper ${names}`} for the rest, with the plan, the folder and how to check it.`);
        }
        this.own.count++;
      }
    }
    this.stirred.add(helper === 'design' ? 'creative' : 'code');
    return {};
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
    if (before.loose && !this.t.loose) { delete this.info.failed; this.stirred.clear(); } // committed: what comes next is new work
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
    if (Object.keys(parts).length) this.info.parts = parts; else delete this.info.parts;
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
