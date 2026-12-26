import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { callName, helperDoes, here, HOW, isKnown, rolesNow, type Helper, type Member, type Role } from '../shared/roles';
import { laterKey, MOST_DOES, MOST_NAME, missing, notHere, partsAfter, READY, type Missing } from '../shared/team';
import type { SessionInfo } from '../shared/types';
import { Icon } from './Icon';
import type { PartMapNow } from './usePartMap';
import { hueOf } from './useTeam';
import './team.css';

const HOW_SAYS = { quick: ['Quick', 'Answers fast and uses little of your plan'], '': ['Normal', 'What Cairvio picks for it'], deep: ['Thorough', 'Thinks longer and uses more of your plan'] } as const;
/** So many parts one call can be about. */
const MOST_CALLED = 12;
const list = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ').replace(/, ([^,]*)$/, ' and $1'));

interface Props { map: PartMapNow; sessions: readonly SessionInfo[]; onSession: (id: string) => void; /** Somebody answers there now. */ onMark: (id: string, part: string) => void }
/** The team of a project: the person, and the agents that work for them. */
export function TeamView({ map, sessions, onSession, onMark }: Props) {
  const { team, game, ink: { ink } } = map, [on, setOn] = useState<Helper | 'new' | ''>(''), people = here(team), roles = rolesNow(game, team), chosen = people.find((m) => m.id === on);
  const work = sessions.filter((s) => !s.closed && (s.state === 'working' || s.state === 'needs-you'));
  /** What it does this moment, from what is really underway. */
  const now = (id: Helper) => { const m = ink.marks.find((x) => ink.busy[x.id]?.by === id && ink.busy[x.id]!.runs) ?? ink.marks.find((x) => ink.busy[x.id]?.by === id); if (ink.looking && id === 'maker') return 'Is looking at your map'; return m && (ink.busy[m.id]!.runs ? `Answers on ${m.whole || !m.on.length ? 'the map' : list(m.on.flatMap((k) => map.looked.of.get(k)?.name ?? []))}` : 'Comes to your mark next'); };
  if (!map.ofTeam.ready) return map.ofTeam.why ? <p className="notice" role="alert">{map.ofTeam.why}</p> : <p className="thinking soft hollow"><span className="spin" />Reading your team</p>;
  return (
    <div className="team">
      <div className="teamchart">
        <Ties print={`${people.map((m) => m.id).join()} ${work.map((s) => s.id).join()}`} />
        <div className="boss" data-tie="you"><i>Y</i><span><strong>You</strong><small>Decide on everything</small></span></div>
        <ul className="agents" aria-label="Your agents">
          {people.map((m) => { const r = roles.find((x) => x.id === m.id)!, busy = now(m.id), after = partsAfter(m, map.pieces).map((p) => p.name); return (
            <li key={m.id} data-tie="agent"><button className={`agent ${busy ? 'busy' : ''}`} aria-pressed={on === m.id} style={{ '--hue': hueOf(m.id, team) } as CSSProperties} onClick={() => setOn(on === m.id ? '' : m.id)}><strong><i />{r.name}</strong><small>{busy ?? (after.length ? `Looks after ${list(after)}` : r.does)}</small></button></li>
          ); })}
          <li><button className="agent add" aria-pressed={on === 'new'} onClick={() => setOn(on === 'new' ? '' : 'new')}><Icon name="plus" size={15} />Add an agent</button></li>
        </ul>
        {work.length > 0 && <section className="atwork"><h2>At work for you now</h2><ul>{work.map((s) => <li key={s.id}><button className="button" onClick={() => onSession(s.id)}><span className={s.state === 'working' ? 'spin' : 'waits'} />{s.title}{s.state === 'needs-you' && <small className="amber">Waits for you</small>}</button></li>)}</ul></section>}
        <Suggests map={map} onAdded={setOn} />
      </div>
      {on === 'new' ? <Add map={map} onAdded={setOn} onClose={() => setOn('')} /> : chosen && <About key={chosen.id} map={map} m={chosen} role={roles.find((r) => r.id === chosen.id)!} now={now(chosen.id)} onMark={onMark} onClose={() => setOn('')} />}
    </div>
  );
}

/** The lines from the person to each agent, drawn from where the cards really are. */
function Ties({ print }: { print: string }) {
  const [d, setD] = useState(''), svg = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const el = svg.current!.parentElement!;
    const draw = () => {
      const o = el.getBoundingClientRect(), at = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left - o.left + el.scrollLeft + r.width / 2, top: r.top - o.top + el.scrollTop, bottom: r.bottom - o.top + el.scrollTop }; };
      const you = at(el.querySelector('[data-tie="you"]')!), all = [...el.querySelectorAll('[data-tie="agent"]')].map(at), first = Math.min(...all.map((a) => a.top));
      // only the first row hangs on a line: one to a lower row would run through the cards above it
      setD(all.filter((a) => a.top < first + 4).map((a) => `M${you.x} ${you.bottom}V${(you.bottom + a.top) / 2}H${a.x}V${a.top}`).join(''));
    };
    draw();
    const seen = new ResizeObserver(draw);
    seen.observe(el);
    return () => seen.disconnect();
  }, [print]);
  return <svg ref={svg} className="teamties" aria-hidden="true"><path d={d} /></svg>;
}

/** Adds one that stands ready, with the parts it would look after. */
async function addReady(map: PartMapNow, role: Missing['role'], after: string[] = []): Promise<Helper | undefined> {
  const { name, does } = READY[role], id = (await map.changeTeam({ own: { name, does, after } }, `“${name}” is in your team now.`))?.at(-1)?.id;
  return id;
}

/** Who this project could use. One at a time, and "Not now" holds until there is a lot more of it. */
function Suggests({ map, onAdded }: { map: PartMapNow; onAdded: (id: Helper) => void }) {
  const [busy, setBusy] = useState(false), one = missing({ pieces: map.pieces, sounds: map.ofTeam.sounds, game: map.game, team: map.team, later: map.kept.later })[0];
  if (!one) return null;
  const { name } = READY[one.role];
  return (
    <section className="teamsuggests">
      <div><h2>Cairvio suggests a {name.toLowerCase()}</h2><p className="soft">{one.why}</p></div>
      <button className="button quiet" onClick={() => void map.keep({ later: { [laterKey(one.role)]: String(one.seen) } })}>Not now</button>
      <button className="button main-one" disabled={busy} onClick={() => { setBusy(true); void addReady(map, one.role, one.after).then((id) => { if (id) onAdded(id); }).finally(() => setBusy(false)); }}>Add to your team</button>
    </section>
  );
}

function Add({ map, onAdded, onClose }: { map: PartMapNow; onAdded: (id: Helper) => void; onClose: () => void }) {
  const { team, game } = map, [name, setName] = useState(''), [does, setDoes] = useState(''), [busy, setBusy] = useState(false);
  const back = notHere(team), ready = (Object.keys(READY) as Missing['role'][]).filter((k) => !here(team).some((m) => m.name?.toLowerCase() === READY[k].name.toLowerCase()));
  const add = async (how: () => Promise<Helper | undefined>) => { setBusy(true); const id = await how(); setBusy(false); if (id) onAdded(id); };
  const own = (e: FormEvent) => { e.preventDefault(); void add(async () => (await map.changeTeam({ own: { name, does } }, `“${name.trim()}” is in your team now.`))?.at(-1)?.id); };
  return (
    <Side title="Add an agent" onClose={onClose}>
      <ul className="readyones">
        {back.map((k) => <li key={k.id}><button disabled={busy} onClick={() => void add(async () => ((await map.changeTeam({ add: k.id }, `“${callName(k.id, game)}” is in your team now.`)) ? k.id : undefined))}><strong>{callName(k.id, game)}</strong><small>{k.does}</small></button></li>)}
        {ready.map((k) => <li key={k}><button disabled={busy} onClick={() => void add(() => addReady(map, k))}><strong>{READY[k].name}</strong><small>{READY[k].does}</small></button></li>)}
      </ul>
      <form onSubmit={own}>
        <h3>Or make up a role</h3>
        <label>Its name<input value={name} maxLength={MOST_NAME} placeholder="Level tester" onChange={(e) => setName(e.target.value)} /></label>
        <label>What it does<textarea rows={3} value={does} maxLength={MOST_DOES} placeholder="Walks through every level and says where somebody could get stuck" onChange={(e) => setDoes(e.target.value)} /></label>
        <button className="button main-one" disabled={busy || !name.trim() || !does.trim()}>Add this role</button>
      </form>
    </Side>
  );
}

function Side({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  // in a narrow window it stands under the chart
  useEffect(() => { if (matchMedia('(max-width: 980px)').matches) box.current?.scrollIntoView({ block: 'start' }); }, []);
  return <section ref={box} className="teamside" aria-label={title} onKeyDown={(e) => { if (e.key !== 'Escape') return; e.stopPropagation(); /* what still stands in a field is kept when it loses the focus */ (document.activeElement as HTMLElement | null)?.blur(); onClose(); }}><header><h2>{title}</h2><button className="tool" autoFocus aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button></header>{children}</section>;
}

/** One agent: calling it, what it looks after, and how it works. */
function About({ map, m, role, now, onMark, onClose }: { map: PartMapNow; m: Member; role: Role; now: string | undefined; onMark: Props['onMark']; onClose: () => void }) {
  const [text, setText] = useState(''), [sent, setSent] = useState(false), after = partsAfter(m, map.pieces), theirs = (key: string) => here(map.team).find((x) => x.id !== m.id && x.after.includes(key));
  const call = async (e: FormEvent) => { e.preventDefault(); setSent(true); const on = after.slice(0, MOST_CALLED).map((p) => p.key), id = await map.ink.call({ role: m.id, words: text.trim(), on }); setSent(false); if (id) onMark(id, on[0] ?? ''); };
  const turn = (key: string) => void map.changeTeam({ part: key, by: m.id, on: !m.after.includes(key) });
  return (
    <Side title={role.name} onClose={onClose}>
      {isKnown(m.id) ? <p className="soft">{helperDoes(m.id)}</p> : <Own map={map} m={m} />}
      {now && <p className="soft"><span className="spin" /> {now}</p>}
      <form className="calls" onSubmit={(e) => void call(e)}><input value={text} maxLength={800} aria-label={`What do you ask ${role.name}?`} placeholder={after.length ? 'What do you ask about its parts?' : 'What do you ask about your project?'} onChange={(e) => setText(e.target.value)} /><button className="button main-one" disabled={sent}>Call</button></form>
      {after.length > MOST_CALLED && <p className="dim">A call is about the first {MOST_CALLED} of its {after.length} parts. For another one, call it on the map.</p>}
      <fieldset><legend>Looks after</legend><p className="dim">On these parts it answers first, when you call nobody by name.</p>
        <div className="teamkeeps">{map.pieces.map((p) => { const other = theirs(p.key); return <button key={p.key} type="button" aria-pressed={m.after.includes(p.key)} title={other ? `${callName(other.id, map.game, map.team)} looks after this now` : undefined} onClick={() => turn(p.key)}>{p.name}</button>; })}</div></fieldset>
      <fieldset><legend>How it works</legend><div className="hows">{(['quick', '', 'deep'] as const).map((h) => <button key={h} type="button" aria-pressed={(m.how ?? '') === h} onClick={() => void map.changeTeam({ set: m.id, how: HOW.find((x) => x === h) ?? null })}><strong>{HOW_SAYS[h][0]}</strong><small>{HOW_SAYS[h][1]}</small></button>)}</div></fieldset>
      {m.id === 'maker' ? <p className="dim">The maker always stays: it answers when you call nobody in particular.</p> : <button className="link" onClick={() => { onClose(); void map.changeTeam({ out: m.id }, `“${role.name}” is out of your team.`); }}>Take out of the team</button>}
    </Side>
  );
}

/** The words of a role that the person made up. They are kept when they leave the field. */
function Own({ map, m }: { map: PartMapNow; m: Member }) {
  const [name, setName] = useState(m.name ?? ''), [does, setDoes] = useState(m.does ?? '');
  // it can be written somewhere else meanwhile
  useEffect(() => setName(m.name ?? ''), [m.name]);
  useEffect(() => setDoes(m.does ?? ''), [m.does]);
  const keep = () => { if (name.trim() && does.trim() && (name.trim() !== m.name || does.trim() !== m.does)) void map.changeTeam({ set: m.id, name, does }); };
  return <div className="ownrole"><label>Its name<input value={name} maxLength={MOST_NAME} onChange={(e) => setName(e.target.value)} onBlur={keep} /></label><label>What it does<textarea rows={3} value={does} maxLength={MOST_DOES} onChange={(e) => setDoes(e.target.value)} onBlur={keep} /></label></div>;
}
