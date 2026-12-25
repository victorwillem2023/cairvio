import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { waitsOn } from '../shared/ending';
import type { SessionView, Wanted, ChatCard } from '../shared/types';
import { DECIDED_FILE, OTHERWISE, takeDecided, withDecided } from './decided';
import { withChoices, withCorrected, withKept } from './pointed';
import { CLEAR, KEEP, madeHere } from './reuse';
import { BRIEF_FILE, corrected, CORRECTED, takeBrief } from './brief';
import { CARDS_FILE, LOST, takeCards } from './chatcards';
import { dropFigures, replaces, stillShown, takeFigures } from './figures';
import { MOST_WANTED, WANTED_FILE } from './wanted';
import { Part, type Desk } from './desk';
import type { Work } from './work';
import { PASSED } from './timeline';

export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Stands for a message, so the list of sessions doesn't hold its words twice. */
export const markOf = (s: string) => createHash('sha256').update(oneLine(s)).digest('hex').slice(0, 16);

/** So many times in one piece of work, and it is worth a question. */
const OFTEN = 3;

/** Looked at while it wasn't used often enough yet: it can still be asked about later in the same work. */
const few = (id: string) => `few ${id}`;

const MOST_KEPT_CARDS = 30;
/** So many answers to questions with a list stay with a session. */
const MOST_PICKED = 100;

/** What the agent leaves for the person in files beside its talk: a brief, cards and suggestions. And the scripts it made that can be of use again. */
export class Offers extends Part {
  constructor(s: Desk, private work: Work) { super(s); }

  /** What it made is being looked at, and the steps whose scripts were counted. */
  private sorting = false;
  counted = 0;

  /** After a hand-over: what the agent made to do this job, and can be of use again. One card for a session, and at most two small readings. */
  async reuse() {
    const { scripts } = this.tools;
    const { topic } = this.s, { ran } = this.work, { project } = this.info;
    if (!scripts || !topic || !this.s.handed || this.info.halted || this.info.state === 'working') return;
    const commands = ran.slice(this.counted).flatMap((s) => (s.kind === 'run' && s.detail ? [s.detail] : []));
    this.counted = ran.length;
    scripts.used(project, commands);
    const was = this.info.reuse;
    if (this.sorting || !this.info.changes?.length || !this.s.closing || this.t.stages.includes('commit')) return;
    this.sorting = true;
    try {
      if (was?.list.some((h) => h.choice === 'keep')) { this.info.reuse = { ...was, kept: await scripts.kept(project, topic) }; return; }
      const found = madeHere(ran).filter((f) => !was?.seen.includes(f.id) && (f.times >= OFTEN || !was?.seen.includes(few(f.id))));
      if (!found.length || was?.list.length || (was?.readings ?? 0) >= 2) return;
      // what failed isn't tried again: it costs some of the plan
      const { list: all, read } = await scripts.sort(project, topic, this.info.id, found).catch(() => ({ list: [], read: true }));
      // asked about only when it did the same job again and again; the rest goes on the list in the Collection, without a question
      const list = scripts.found ? all.filter((h) => h.times >= OFTEN) : all;
      for (const h of all) if (!list.includes(h)) scripts.found?.(project, this.info.id, h);
      const listed = new Set(all.filter((h) => !list.includes(h)).map((h) => h.id));
      this.info.reuse = { seen: [...(was?.seen ?? []), ...found.map((f) => (listed.has(f.id) ? few(f.id) : f.id))], readings: (was?.readings ?? 0) + Number(read), list };
    } catch { /* it comes back at the next hand-over */ } finally { this.sorting = false; this.touch(); }
  }

  get handy(): SessionView['handy'] {
    const { reuse } = this.info;
    if (!reuse || this.info.state === 'working' || this.t.stages.includes('commit')) return undefined;
    const list = reuse.list.filter((h) => !h.choice);
    return list.length || reuse.kept ? { list, ...(reuse.kept ? { kept: reuse.kept } : {}) } : undefined;
  }

  /** New work gets a brief at its first words. A try-out and a talk beside the open app never do, and neither does work another agent takes over halfway. */
  get briefs() { return Boolean(this.tools.notes && !this.info.brief && !this.s.spiking && !this.info.beside && !this.info.agentId && !(this.info.earlier?.length && this.t.items.some((it) => it.kind === 'work'))); }
  own(name: string) { return this.tools.notes ? join(this.tools.notes, this.info.id, name) : ''; }
  takeBrief() {
    if (this.info.brief || !this.tools.notes) return;
    const b = takeBrief(this.own(BRIEF_FILE));
    if (b) this.info.brief = b;
  }
  /** The person changed a line of the brief: the agent goes by theirs from here. */
  correct(to: unknown) {
    const b = corrected(this.info.brief, to);
    if (!b || !this.tools.notes) return;
    if (this.t.stages.includes('commit')) throw Error('This work is saved already. Say in your own words what should be different.');
    this.info.brief = b;
    this.info.said = ''; // typed in a form, so nothing to quote
    this.tell(CORRECTED, `brief-${this.now()}.json`, { whatItIsFor: b.for, whatGoodLooksLike: b.good, whatItMustNotBecome: b.not }, withCorrected);
  }

  takeDecided() {
    const more = this.tools.notes ? takeDecided(this.own(DECIDED_FILE)) : [];
    if (more.length) this.info.decided = withDecided(this.info.decided ?? [], more);
  }
  /** The person wants a small choice differently: from here it is theirs. */
  otherwise(id: string, to: string) {
    const d = this.info.decided?.find((x) => x.id === id), want = to.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!d || !want || want === (d.to ?? d.chose) || !this.tools.notes) return;
    if (this.t.stages.includes('commit')) throw Error('This work is saved already. Say in your own words what should be different.');
    if (this.s.pending.length) throw Error('Answer the question at the bottom first.');
    this.info.decided = this.info.decided!.map((x) => (x === d ? { ...d, to: want, toAt: this.now() } : x));
    this.info.said = '';
    this.tell(OTHERWISE, `choices-${this.now()}.json`, { about: d.about, youChose: d.to ?? d.chose, iWantInstead: want }, withChoices);
  }

  /** Where the agent writes what it suggests to add. */
  get wantedFile() { return this.tools.notes && !this.s.playing ? join(this.tools.notes, this.info.id, WANTED_FILE) : ''; }
  /** Taken once the turn is over, so nothing comes in between the work. */
  takeWanted() {
    const all = this.info.missing ?? [], w = this.wantedFile && all.length < MOST_WANTED && (!this.wanted || this.wanted.choice) ? this.tools.wanted?.take(this.info.project, this.wantedFile) : null;
    if (w && !all.some((x) => x.id === w.id)) this.info.missing = [...all, w];
  }
  /** What it suggests now, or what came of the last one. */
  get wanted(): Wanted | undefined { const w = this.info.missing?.at(-1); return !w || w.choice === 'no' || this.info.state === 'working' ? undefined : w; }
  settleWanted(id: string, how: Pick<Wanted, 'choice' | 'into'>) {
    this.info.missing = (this.info.missing ?? []).map((w) => (w.id === id ? { ...w, ...how } : w));
    this.touch();
  }

  get cardsFile() { return this.tools.notes && !this.s.playing ? join(this.tools.notes, this.info.id, CARDS_FILE) : ''; }
  /** It is a game, as far as was seen when the agent started. */
  game = false;
  /** Finished work was handed over, so an idea interrupts nothing. */
  private get calm() { return this.s.handsOver || this.t.stages.includes('commit'); }
  takeCards() {
    const all = this.info.cards ?? [], no: string[] = [], more = this.cardsFile && this.tools.cards ? takeCards(this.cardsFile, all, this.tools.cards(this.info.project), (why) => no.push(why), this.tools.ideas && this.game && this.calm ? this.tools.ideas.refused(this.info.project) : null) : [];
    if (this.cardsFile) more.push(...takeFigures(this.own('')));
    if (no.length) this.info.cardLost = no[0]!; else if (more.length) delete this.info.cardLost;
    // only words the person typed can ask for work that starts without a press
    // and not when the work since then came from the bar on a program
    const last = this.t.items.findLast((it) => it.kind === 'you' || (it.kind === 'elsewhere' && it.reply === PASSED)), typed = last?.kind === 'you' && this.info.typed?.includes(markOf(last.text));
    if (!typed) for (const c of more) delete c.asked;
    // the same card again takes the place of the one that still waits
    if (more.length) this.info.cards = [...all.filter((c) => c.choice || c.button === 'board' || !more.some((m) => replaces(m, c))), ...more].slice(-MOST_KEPT_CARDS);
  }
  /** An idea waits behind a quiet line, so nothing has to wait for it. */
  get showing() { return this.chatCards.some((c) => waitsOn(c) && !c.idea); }
  get asksOnCard() { return this.chatCards.some((c) => c.button === 'answer' && !c.choice); }
  /** The ones without an answer. One that went to the board says so until the person goes on, and comes back when this work is committed. */
  get chatCards(): ChatCard[] {
    const free = this.t.stages.includes('commit') && this.info.state !== 'working';
    return (this.info.cards ?? []).filter((c) => (!c.choice && (c.button !== 'shown' || c.fresh || !this.t.stages.includes('commit'))) || (c.choice === 'yes' && c.button === 'board' && (c.asked ? c.waits || c.fresh : !c.into && (free || c.fresh))));
  }
  /** The person went on: what went to the board is known. A question on a card stays until they answer it or put it away. */
  passCards() {
    if (this.cardsFile && this.info.state !== 'working') dropFigures(this.own(''));
    if (this.info.cards) this.info.cards = this.info.cards.filter(stillShown).map(({ fresh: _fresh, ...c }) => c);
    delete this.info.cardLost;
  }
  /** The answers on a card go to the agent. A question for one step goes first: these words would turn that step down. */
  sayFromCard(said: string) {
    if (this.s.pending.length) throw Error('Answer the question at the bottom first.');
    this.s.say(said, [], true);
  }
  /** A card that can't be shown can hold questions, so the person can have them asked in words. */
  askInWords() { const why = this.info.cardLost; if (why) this.sayFromCard(`${LOST}${why}. Ask it in your text now, or write the card again.`); }
  /** The person's choice about an idea. */
  settleIdea(id: string, how: Partial<NonNullable<ChatCard['idea']>>) {
    this.info.cards = (this.info.cards ?? []).map((c) => (c.id === id && c.idea ? { ...c, idea: { ...c.idea, ...how } } : c));
    this.touch();
  }
  /** A plugin the person said yes to on a card shows how far it is, like one that was suggested as a plugin. */
  addWanted(w: Wanted) { this.info.missing = [...(this.info.missing ?? []), w]; this.touch(); }
  /** One the person said yes to somewhere else. */
  askCard(card: ChatCard) { this.info.cards = [...(this.info.cards ?? []), card].slice(-MOST_KEPT_CARDS); this.touch(); }
  /** Keeps what the person picked when the agent asked, on a card or with a list. */
  chose(all: { asked: string; said: string }[]) { this.info.picked = [...(this.info.picked ?? []), ...all.map((x) => ({ ...x, at: this.now() }))].slice(-MOST_PICKED); }

  settleCard(id: string, how: Partial<Pick<ChatCard, 'choice' | 'challenge' | 'number' | 'into' | 'made' | 'kept' | 'asked' | 'waits'>>) {
    this.info.cards = (this.info.cards ?? []).map((c) => (c.id === id ? { ...c, ...how, ...(how.choice === 'yes' && c.button === 'board' ? { fresh: true as const } : {}) } : c));
    // it waited for this card alone
    if (how.choice === 'no' && this.info.state === 'needs-you' && !this.asksOnCard && !this.s.closing && !this.s.trouble && !this.s.pending.length) this.s.becomes('quiet');
    this.touch();
  }

  /** A list that can't be written now never keeps the agent from working. */
  liked(folder: string) { try { return this.tools.likes?.hint(this.info, `${this.info.title} ${this.t.items.find((it) => it.kind === 'you')?.text ?? ''}`, folder); } catch { return undefined; } }
  /** What the person typed themselves. Only what the boxes for their own words sent counts: a button can carry an idea of an agent. */
  get typed(): string[] { return this.t.items.flatMap((it) => (it.kind === 'you' && this.info.typed?.includes(markOf(it.text)) ? [it.text] : [])); }

  /** Has the agent put them in the project, as part of this change, or remembers that the person doesn't need them. */
  keepScripts(ids: string[], choice: 'keep' | 'no' | 'clear') {
    const { reuse } = this.info;
    const { scripts, notes } = this.tools;
    const now = this.handy;
    if (!reuse || !now || !scripts || !notes) return;
    if (choice === 'clear') { if (now.kept?.some((k) => k.spills)) this.s.say(CLEAR); return; }
    const picked = now.list.filter((h) => ids.includes(h.id));
    if (!picked.length) return;
    this.info.reuse = { ...reuse, list: reuse.list.map((h) => (picked.includes(h) ? { ...h, choice } : h)) };
    if (choice === 'no') { scripts.refuse(this.info.project, picked); this.touch(); return; }
    this.tell(KEEP, `keep-${this.now()}.json`, picked.map((h) => ({ name: h.name, does: h.does, ...(h.fills.length ? { differsEachTime: h.fills } : {}), ...(h.risks.length ? { careful: h.risks } : {}), whatItDidHere: join(notes, this.info.id, h.file) })), withKept);
  }
}
