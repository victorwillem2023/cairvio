import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Advice, Agent, Agents, Card, CardList, Linked, NewCard, PartCards, Pointed, Project, SessionInfo, Start } from '../shared/types';
import { NAMES } from '../shared/agents';
import { ask, SKILLS } from '../shared/skills';
import { firstCards, groupOf, openCards, keyOf, layBoard, sideBySide, only, planned as isPlanned, together, type Spot } from './board';
import { Refused } from './FirstCommit';
import { useWhileHere } from './here';
import { Composer } from './Composer';
import { Along, Say } from './Say';
import { SwitchOn } from './SwitchOn';
import { Shipped } from './Shipped';
import { said } from './Studio';
import { Elsewhere } from './Online';
import { GoodToKnow } from './GoodToKnow';
import { Together } from './Together';
import { isPlaying, isSettled } from '../shared/quick';
import { Icon } from './Icon';
import { Menu, type Item } from './Menu';
import { Mark, type Where } from './Sidebar';
import { TryCard } from './Spike';

const { cairvio } = window;

/** `parts`: each part of a group with its cards, when the project has parts. */
export interface Known { /** The project they were read for. */ of?: string; list: CardList | null; advice: Advice | null; parts?: PartCards[] }
export const sum = (parts: PartCards[]): CardList => (parts.every((p) => !p.list.ok) && parts[0] ? parts[0].list : { ok: true, cards: together(parts), ...(parts.every((p) => p.list.ok && p.list.here) ? { here: true as const } : {}) });

/** The board as it was last time, so it stands there at once while the cards are read again.
 *  Raise the number when Card or Advice changes shape, so an older copy is never read. */
const memory = (project: string) => `board 2:${project}`;
export function remembered(project: string): Known {
  try { return JSON.parse(localStorage.getItem(memory(project)) ?? '') as Known; } catch { return { list: null, advice: null }; }
}

/** Lets the cards slide to their new place instead of jumping. */
const slide = (change: () => void) => {
  // a newer slide cuts the older one short, which is fine
  document.startViewTransition(() => flushSync(change)).ready.catch(() => undefined);
};

const FEW = 6;

/** What else can be done with a card than build it. */
const WITH_CARD: Item[] = SKILLS.flatMap((s) => (s.card ? [{ value: s.name, label: s.card, act: true }] : []));
/** From this many later cards on the board is worth cleaning up. */
const MANY = 20;

/** `onSkill`: only in a project that has the skills. */
interface Press { /** Says of which part each card is. */ of: boolean; press: (s: Spot) => void; onSkill?: ((skill: string, card: Card) => void) | undefined }

function CardButton({ spot, press, onSkill, of }: { spot: Spot } & Press) {
  const { card, session, glow, tag, reasons } = spot;
  const running = session && session.state !== 'quiet';
  const waits = !session && (card.column === 'Blocked' || (tag !== undefined && /^(After|Waits for) /.test(tag)));
  const labels = reasons.length ? reasons : card.labels.includes('bug') ? ['Bug'] : [];
  return (
    <li style={{ viewTransitionName: `card-${String(keyOf(card)).replace(/\W/g, '-')}` }}>
      <button className={`card ${glow ?? ''}`} onClick={() => press(spot)} title={card.summary}>
        {tag && <span className="why">{tag}</span>}
        <strong>{card.title}</strong>
        <span className="meta">
          {of && card.part && <span className="tag part">{card.part.name}</span>}#{card.number}
          {labels.map((l) => <span key={l} className={l === 'Bug' ? 'tag gone' : 'tag'}>{l}</span>)}
          <span className={waits ? 'go dim' : 'go'}>{running && <Mark state={session.state} />}{session ? 'Open' : card.column === 'In progress' || card.column === 'Waiting for your check' ? 'Go on' : 'Start'}</span>
        </span>
      </button>
      {onSkill && !session && <Menu label={`More for ${card.title}`} items={WITH_CARD} onPick={(s) => onSkill(s, card)} className="tool"><Icon name="more" /></Menu>}
    </li>
  );
}

function Column({ title, tone, spots, empty, ...on }: { title: string; tone: string; spots: Spot[]; empty: string } & Press) {
  const [all, setAll] = useState(false);
  return (
    <section className="lane">
      <h2><i className={tone} />{title}<span>{spots.length || ''}</span></h2>
      {spots.length === 0 && <p className="dim">{empty}</p>}
      <ul>{(all ? spots : spots.slice(0, FEW)).map((s) => <CardButton key={keyOf(s.card)} spot={s} {...on} />)}</ul>
      {spots.length > FEW && !all && <button className="more" onClick={() => slide(() => setAll(true))}>Show {spots.length - FEW} more</button>}
    </section>
  );
}

const KINDS: Item[] = [{ value: 'feature', label: 'Something new' }, { value: 'bug', label: 'Something broken' }];

/** A card in the person's own words, for later. Nothing starts. */
function AddCard({ parts, first, onAdd, onClose }: { parts: Item[]; first: string; onAdd: (card: NewCard, to: string) => Promise<void>; onClose: () => void }) {
  const [to, setTo] = useState(first);
  const box = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState('feature');
  const [failed, setFailed] = useState<{ said: string; nth: number } | null>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  const add = (title: string) => void onAdd({ title, kind: kind === 'bug' ? 'bug' : 'feature' }, to).then(onClose, () => setFailed((f) => ({ said: title, nth: (f?.nth ?? 0) + 1 })));
  return (
    <dialog className="trycard" ref={box} aria-label="New card" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <h2>New card</h2>
      <p className="soft">It waits on your board until you start it.</p>
      <Composer key={failed?.nth} first={failed?.said ?? ''} placeholder="What should it say?" before={<><Menu label="Kind of card" items={KINDS} value={kind} onPick={setKind} className="quiet" />{parts.length > 1 && <Menu label="Which part it is for" items={parts} value={to} onPick={setTo} className="quiet" />}</>} onSend={add} />
      {failed && <p className="notice">The card couldn’t be saved. Your words are still here, so you can try again.</p>}
    </dialog>
  );
}

/** The cards a project started with, until they are built. */
function FirstCards({ start, sessions, onOpen }: { start: Start; sessions: SessionInfo[]; onOpen: (id: string) => void }) {
  const { cards, next } = firstCards(start, sessions);
  const lane = (title: string, tone: string, list: typeof cards, empty: string) => (
    <section className="lane">
      <h2><i className={tone} />{title}<span>{list.length || ''}</span></h2>
      {!list.length && <p className="dim">{empty}</p>}
      <ul>{list.map((c) => (
        <li key={c.i}><button className={`card ${c === next ? 'start' : ''}`} onClick={async () => onOpen(await cairvio.starting.build(start.id, c.i))}>
          {c === next && <span className="why">Start here</span>}<strong>{c.title}</strong><span className="soft">{c.done && !c.session ? `Done with “${cards.find((o) => o.session?.id === c.covered)?.title ?? 'other work'}”.` : c.what}</span>
          <span className="meta"><span className="tag">{c.size}</span><span className={c.session || c === next ? 'go' : 'go dim'}>{c.session && c.session.state !== 'quiet' && <Mark state={c.session.state} />}{c.session || sessions.some((x) => x.id === c.covered) ? 'Open' : 'Start'}</span></span>
        </button></li>
      ))}</ul>
    </section>
  );
  return (
    <>
      <div className="lanes">
        {lane('Next', 'green', cards.filter((c) => !c.session && !c.done), 'You started them all. Say below what comes now')}
        {lane('Working on it', 'blue', cards.filter((c) => c.session && !c.done), 'Nothing is running')}
        {lane('Saved', 'dim', cards.filter((c) => c.done), 'Nothing yet')}
      </div>
      <p className="soft kept">These cards are on this computer.</p>
    </>
  );
}

/** `linked`: the project and its parts, null as long as they are looked up. `whole`: the cards of all of them, not only of this one. */
export function Cards({ project, linked, whole, start, sessions, onOpen: opened, onPage, onIdeas, onDrawing, onSwitched, onAgents, pages, onPlace }: { /** The pages this project has. */ pages: Where[]; onPlace: (to: Where) => void; /** To the agents in Settings. */ onAgents: () => void; onIdeas: () => void; onDrawing: (id: string) => void; project: Project; linked: Linked[] | null; whole: boolean; start?: Start | undefined; sessions: SessionInfo[]; onOpen: (id: string) => void; onPage: (path: string) => void; onSwitched: () => void }) {
  const { group, top } = groupOf(project.path, linked, whole);
  const onOpen = useWhileHere(opened);
  const [{ of, list, advice, parts }, setKnown] = useState(() => remembered(top));
  const [asking, setAsking] = useState(project.cairvio);
  const [agents, setAgents] = useState<Agents | null>(null);
  useEffect(() => { void cairvio.agents().then(setAgents); }, []);
  const [first, setFirst] = useState<Card | null>(null);
  /** Its app can be opened here, with a talk beside it. */
  const [can, setCan] = useState(false);
  const [opening, setOpening] = useState(false);
  const [whyNot, setWhyNot] = useState('');
  useEffect(() => { let here = true; void cairvio.live.can(project.path).then((c) => { if (here) setCan(c.open); }, () => undefined); return () => { here = false; }; }, [project.path]);
  const [adding, setAdding] = useState(false);
  const [find, setFind] = useState('');
  const [showLater, setShowLater] = useState(false);
  const [shown, setShown] = useState(24);

  /** Counts the questions about the order, so an answer from before a new card never wins. */
  const order = useRef(0);
  useEffect(() => {
    if (!linked) return;
    let here = true;
    const learn = (more: Partial<Known>) => { if (here) slide(() => setKnown((k) => ({ ...k, ...more }))); };
    if (top !== project.path) setKnown(remembered(top));
    if (group) void cairvio.linked.cards(project.path, top).then((p) => learn({ of: top, parts: p, list: sum(p) }));
    else void cairvio.cards(project.path).then((l) => learn({ of: top, list: l, parts: undefined }));
    const nth = ++order.current;
    if (project.cairvio) void cairvio.advice(top).then((a) => { if (here) setAsking(false); if (order.current === nth) learn({ advice: a }); });
    return () => { here = false; };
  }, [project.path, project.cairvio, !linked, group, top]);
  useEffect(() => {
    try { if (list?.ok && of === top) localStorage.setItem(memory(top), JSON.stringify({ of, list, advice, parts })); } catch { /* full: next time it is simply read again */ }
  }, [top, of, list, advice, parts]);

  const words = find.trim().toLowerCase();
  const lay = (says: Advice | null, now: SessionInfo[]) => { const all = layBoard(list?.ok ? list.cards : [], says, now), board = group && !whole ? only(all, project.path) : all; return { board, beside: sideBySide(board, says, all.doing) }; };
  const { board, beside } = useMemo(() => lay(advice, sessions), [list, advice, sessions, group, whole, project.path]);
  /** Asked again, because work can have started since the board was read. */
  const besideNow = async () => {
    const nth = ++order.current, [says, now] = await Promise.all([cairvio.advice(top), cairvio.sessions()]);
    if (order.current === nth) slide(() => setKnown((k) => ({ ...k, advice: says })));
    return lay(says, now).beside.map((s) => keyOf(s.card));
  };
  const shownCards = list?.ok ? list.cards.filter((c) => !group || whole || c.part?.path === project.path).length : 0;
  /** The folder a card is worked on in. A part that was never opened here is added first. */
  const homeOf = async (card: Card) => { if (!card.part || card.part.path === project.path) return project.path; return (await cairvio.linked.open(project.path, card.part.repo, top)).path; };
  const unread = parts?.filter((p) => !p.list.ok && (whole || p.part.path === project.path)) ?? [];
  const takes: Item[] = group ? (parts ?? []).filter((p) => p.list.ok && p.list.here && (whole || p.part.path === project.path)).map((p) => ({ value: p.part.path, label: p.part.name })) : list?.ok && list.here ? [{ value: project.path, label: project.name }] : [];
  const seen = (spots: Spot[]) => (words ? spots.filter((s) => `#${s.card.number} ${s.card.title}`.toLowerCase().includes(words)) : spots);
  const press = async ({ card, session }: { card: Card; session?: SessionInfo }) => { setWhyNot(''); try { onOpen(session ? session.id : await cairvio.begin({ project: await homeOf(card), card })); } catch (e) { setWhyNot(said(e)); } };
  const skill = async (name: string, words?: string, title?: string, card?: Card) => { setWhyNot(''); try { onOpen(await cairvio.begin({ project: card ? await homeOf(card) : project.path, ...ask(name, words, title) })); } catch (e) { setWhyNot(said(e)); } };
  const on: Press = { of: group && whole, press, ...(project.cairvio ? { onSkill: (name, card) => (name === 'spike' ? void homeOf(card).then(() => setFirst(card), (e) => setWhyNot(said(e))) : void skill(name, String(card.number), card.title, card)) } : {}) };
  const later = seen(board.later);
  const planned = isPlanned(start, list, sessions);
  const { goal, places } = advice ?? {};

  const openApp = async () => { setWhyNot(''); setOpening(true); try { onOpen(await cairvio.live.begin(project.path)); } catch (e) { setWhyNot(said(e)); } finally { setOpening(false); } };
  /** The cards of one part are different now, and with that maybe what comes first. */
  const take = (l: CardList, to: string) => {
    slide(() => setKnown((k) => { const now = group ? k.parts?.map((p) => (p.part.path === to ? { ...p, list: l } : p)) : undefined; return { ...k, list: now ? sum(now) : l, parts: now }; }));
    const nth = ++order.current;
    void cairvio.advice(top).then((a) => { if (order.current === nth) slide(() => setKnown((k) => ({ ...k, advice: a }))); });
  };
  return (
    <main className="main">
      <header className="top">
        <h1>What’s next</h1>
        {can && <button className="button quiet" disabled={opening} title="Open your app and change it while you look at it" onClick={() => void openApp()}>{opening ? <span className="spin" /> : <Icon name="app" size={14} />}Open your app</button>}
        <button className="button quiet" onClick={onIdeas}><Icon name="start" size={14} />Ideas</button>
        {project.cairvio && board.later.length > MANY && <button className="button quiet" onClick={() => void skill('tidy')}>Tidy the board</button>}
        {takes.length > 0 && <button className="button quiet" onClick={() => setAdding(true)}>New card</button>}
        {list?.ok && list.cards.length > 0 && (
          <label className="find"><Icon name="search" size={15} /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a card" aria-label="Find a card" /></label>
        )}
      </header>
      <div className="scroll">
        <div className="column wide">
          {whyNot && <Refused why={whyNot} project={project.path} onDone={() => void openApp()} />}
          {!project.cairvio && <SwitchOn project={project} onDone={onSwitched} />}
          {agents && project.without?.includes(agents.pick) && <NotHeld project={project} agent={agents.pick} onDone={onSwitched} />}
          {!words && <Elsewhere project={project.path} onOpen={onOpen} />}
          <GoodToKnow off={!!words} key={project.path} project={project} cards={list?.ok ? openCards(list.cards) : null} places={pages} walks={linked && (!group || whole || top === project.path) ? top : undefined} onPlace={onPlace} onOpen={onOpen} onPage={onPage} onDrawing={onDrawing} onCards={(l) => take(l, project.path)}>
          {!list && <p className="soft">Reading your cards…</p>}
          {list && planned && <FirstCards start={start} sessions={sessions} onOpen={onOpen} />}
          {start && isPlaying(start) ? <p className="soft">{start.quick!.versions.length ? <>You are still trying out your first version. <button className="link" onClick={() => onOpen((start.quick!.versions.find((v) => v.session === start.quick!.look?.session) ?? start.quick!.versions.at(-1)!).session)}>Go on with it</button></> : 'Your first version isn’t made yet.'}</p> : list && !list.ok && !planned && <p className="notice">{list.why} You can still say below what you want.</p>}
          {unread.map((p) => list?.ok && <p key={p.part.repo} className="notice">{p.part.name}: {!p.list.ok && p.list.why}</p>)}
          {list?.ok && !shownCards && !planned && !(start && isPlaying(start)) && <p className="soft">No open cards. Say below what you want to make.</p>}
          {list?.ok && shownCards > 0 && (
            <>
              <div className="state">
                {goal && <span className="goal"><span>{goal.name}</span><progress value={goal.done} max={goal.total} aria-label="How far your goal is" /><span className="dim">{goal.done} of {goal.total} done</span></span>}
                {places && <span className="places" role="img" title={`${places.taken} of ${places.of} at the same time`} aria-label={`${places.taken} of ${places.of} at the same time`}>{Array.from({ length: places.of }, (_, i) => <i key={i} className={i < places.taken ? 'on' : ''} />)}</span>}
                {(group && !whole ? takes.length > 0 : list.here) && <span className="dim">On this computer</span>}
                {asking && <span className="asking"><span className="spin" />{advice ? 'Checking the order again' : 'Working out what comes first'}</span>}
              </div>
              {board.guide && !words && <p className="notice">{board.guide}</p>}
              <div className="lanes">
                <Column title="Next" tone="green" spots={seen(board.next)} {...on} empty={words ? 'No match' : asking ? 'Working it out…' : 'Nothing ready to start'} />
                <Column title="Working on it" tone="blue" spots={seen(board.doing)} {...on} empty={words ? 'No match' : 'Nothing is running'} />
                <Column title="Waiting for your check" tone="amber" spots={seen(board.check)} {...on} empty={words ? 'No match' : 'Nothing to check'} />
                {board.blocked.length > 0 && <Column title="Blocked" tone="red" spots={seen(board.blocked)} {...on} empty="No match" />}
              </div>
              {!words && !asking && <Together spots={beside} still={besideNow} start={async (card) => cairvio.begin({ project: await homeOf(card), card })} onWhy={setWhyNot} />}
              {later.length > 0 && (
                <section className="rest">
                  <button className="row" aria-expanded={showLater || !!words} onClick={() => setShowLater(!showLater)}>
                    <span className={showLater || words ? 'flip' : ''}><Icon name="down" /></span><span className="name">Later <span className="dim">{later.length}</span></span>
                  </button>
                  {(showLater || words) && <ul>{later.slice(0, shown).map((s) => <CardButton key={keyOf(s.card)} spot={s} {...on} />)}</ul>}
                  {(showLater || words) && later.length > shown && <button className="more" onClick={() => setShown(shown + 48)}>Show more</button>}
                </section>
              )}
            </>
          )}
          </GoodToKnow>
          {!words && <Shipped project={project} onOpen={onOpen} />}
        </div>
      </div>
      {adding && <AddCard parts={takes} first={takes.some((t) => t.value === project.path) ? project.path : takes[0]?.value ?? project.path} onClose={() => setAdding(false)} onAdd={async (card, to) => {
        const part = parts?.find((p) => p.part.path === to)?.part;
        if (group && part && to !== project.path) await cairvio.linked.open(project.path, part.repo, top);
        const l = await cairvio.addCard(to, card);
        take(l, to);
      }} />}
      {first && <TryCard project={first.part?.path ?? project.path} card={first} onOpen={onOpen} onClose={() => setFirst(null)} />}
      <footer className="dock"><div className="column">
        {start && isPlaying(start) ? null : start && !start.done && !isSettled(start) ? <Along s={start} /> : <Say project={project} onOpen={onOpen} onAgents={onAgents} />}
      </div></footer>
    </main>
  );
}

/** The agent new work goes to isn't held here. Claude and Codex get theirs with the project; the others from a press. */
function NotHeld({ project, agent, onDone }: { project: Project; agent: Agent; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const { short } = NAMES[agent];
  const holds = (['claude', 'codex'] as const).find((a) => !project.without?.includes(a));
  if (agent === 'claude' || agent === 'codex') return <p className="notice">{short} has no stop points in this project yet, so saving won’t wait for your yes.{holds ? ` ${NAMES[holds].short} has them.` : ''}</p>;
  return (
    <div className="notice held">
      <p>{short} has no stop points on this computer yet, so it won’t start here: its commits wouldn’t wait for your yes.</p>
      {why && <p role="alert">{why}</p>}
      <button className="button" disabled={busy} onClick={async () => { setBusy(true); setWhy(''); try { await cairvio.holdAgent(agent); onDone(); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } }}>{busy && <span className="spin" />}Switch them on</button>
    </div>
  );
}
