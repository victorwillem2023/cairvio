import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { agentNow, listed } from '../shared/agent-now';
import { callName, here, HOW, isKnown, rolesAll, wordsOf, type Helper, type Known, type Member, type Role, type Words } from '../shared/roles';
import { isThere, laterKey, MOST_ASKS, MOST_DOES, MOST_NAME, MOST_TALKS, missing, notHere, partsAfter, READY, type Missing } from '../shared/team';
import type { SessionInfo } from '../shared/types';
import { Icon } from './Icon';
import { said as errorSays } from './Notes';
import { useTeamHands } from './TeamHands';
import type { PartMapNow } from './usePartMap';
import { hueOf } from './useTeam';
import './team.css';

const HOW_SAYS = { quick: ['Quick', 'Answers fast and uses little of your plan'], '': ['Normal', 'What Cairvio picks for it'], deep: ['Thorough', 'Thinks longer and uses more of your plan'] } as const;
/** So many parts one call can be about. */
const MOST_CALLED = 12;

interface Props { map: PartMapNow; sessions: readonly SessionInfo[]; onSession: (id: string) => void; /** Somebody answers there now. */ onMark: (id: string, part: string) => void }
/** The team of a project: the person, and the agents that work for them. */
export function TeamView({ map, sessions, onSession, onMark }: Props) {
  const { team, game, ink: { ink } } = map, [on, setOn] = useState<Helper | 'new' | ''>(''), people = here(team), roles = rolesAll(game, team), chosen = people.find((m) => m.id === on);
  const work = sessions.filter((s) => !s.closed && (s.state === 'working' || s.state === 'needs-you'));
  /** What it does this moment, from what is really underway. */
  const now = (id: Helper) => agentNow(ink, id, (k) => map.looked.of.get(k)?.name), at = (id: Helper) => { const n = now(id); return n?.is === 'busy' || n?.is === 'next' ? n.says : undefined; };
  useTeamHands(map, setOn);
  if (!map.ofTeam.ready) return map.ofTeam.why ? <p className="notice" role="alert">{map.ofTeam.why}</p> : <p className="thinking soft hollow"><span className="spin" />Reading your team</p>;
  return (
    <div className="team">
      <div className="teamchart">
        <Ties print={`${people.map((m) => m.id).join()} ${work.map((s) => s.id).join()}`} />
        <div className="boss" data-tie="you"><i>Y</i><span><strong>You</strong><small>Decide on everything</small></span></div>
        <ul className="agents" aria-label="Your agents">
          {people.map((m) => { const r = roles.find((x) => x.id === m.id)!, says = now(m.id)?.says, busy = at(m.id), after = partsAfter(m, map.pieces).map((p) => p.name); return (
            <li key={m.id} data-tie="agent"><button className={`agent ${busy ? 'busy' : ''} ${m.paused ? 'paused' : ''}`} aria-pressed={on === m.id} style={{ '--hue': hueOf(m.id, team) } as CSSProperties} onClick={() => setOn(on === m.id ? '' : m.id)}><strong><i />{r.name}</strong><small>{m.paused ? 'Paused' : says ?? (after.length ? `Looks after ${listed(after)}` : r.does)}</small></button></li>
          ); })}
          <li><button className="agent add" aria-pressed={on === 'new'} onClick={() => setOn(on === 'new' ? '' : 'new')}><Icon name="plus" size={15} />Add an agent</button></li>
        </ul>
        {work.length > 0 && <section className="atwork"><h2>At work for you now</h2><ul>{work.map((s) => <li key={s.id}><button className="button" onClick={() => onSession(s.id)}><span className={s.state === 'working' ? 'spin' : 'waits'} />{s.title}{s.state === 'needs-you' && <small className="amber">Waits for you</small>}</button></li>)}</ul></section>}
        <Suggests map={map} onAdded={setOn} />
      </div>
      {on === 'new' ? <Add map={map} onAdded={setOn} onClose={() => setOn('')} /> : chosen && <About key={chosen.id} map={map} m={chosen} role={roles.find((r) => r.id === chosen.id)!} now={at(chosen.id)} onMark={onMark} onClose={() => setOn('')} />}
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
const addReady = (map: PartMapNow, role: Missing['role'], after: string[] = []) => addOwn(map, { ...READY[role], after });
async function addOwn(map: PartMapNow, own: Words & { after?: string[]; mine?: boolean }): Promise<Helper | undefined> {
  const name = own.name.trim(), team = await map.changeTeam({ own }, `“${name}” is in your team now.`);
  return team && here(team).find((m) => m.name === name)?.id;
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

const EMPTY: Words = { name: '', does: '' };
function Add({ map, onAdded, onClose }: { map: PartMapNow; onAdded: (id: Helper) => void; onClose: () => void }) {
  const { team, game } = map, [said, setSaid] = useState(''), [w, setW] = useState<Words>(EMPTY), [mine, setMine] = useState(false), [busy, setBusy] = useState<'' | 'thinks' | 'adds'>(''), [why, setWhy] = useState(''), there = useRef(true);
  useEffect(() => { there.current = true; return () => { there.current = false; }; }, []);
  const back = notHere(team), ready = (Object.keys(READY) as Missing['role'][]).filter((k) => !isThere(team, READY[k].name));
  const add = async (how: () => Promise<Helper | undefined>) => { setBusy('adds'); const id = await how(); if (!there.current) return; setBusy(''); if (id) onAdded(id); };
  const think = async (e: FormEvent) => { e.preventDefault(); setBusy('thinks'); setWhy(''); try { const idea = await map.ofTeam.idea(said); if (there.current) setW(idea); } catch (x) { if (there.current) setWhy(errorSays(x)); } finally { if (there.current) setBusy(''); } };
  return (
    <Side title="Add an agent" onClose={onClose}>
      <form onSubmit={(e) => void think(e)}>
        <label>Who do you need?<textarea rows={2} value={said} maxLength={600} placeholder="A businessman who looks at what it costs and what it brings in" onChange={(e) => setSaid(e.target.value)} /></label>
        <button className="button" disabled={busy !== '' || !said.trim()}>{busy === 'thinks' ? <><span className="spin" />Claude thinks along</> : w.does ? 'Suggest again' : 'Suggest how it works'}</button>
        {why && <p className="notice" role="alert">{why}</p>}
      </form>
      <form onSubmit={(e) => { e.preventDefault(); void add(() => addOwn(map, { ...w, asks: w.asks?.filter((a) => a.trim()) ?? [], mine })); }}>
        <WordFields w={w} onChange={setW} />
        <WhereKept mine={mine} onPick={setMine} />
        <button className="button main-one" disabled={busy !== '' || !w.name.trim() || !w.does.trim()}>Add to your team</button>
      </form>
      {back.length + ready.length > 0 && <><h3>Or take one that is ready</h3>
      <ul className="readyones">
        {back.map((k) => <li key={k.id}><button disabled={busy !== ''} onClick={() => void add(async () => ((await map.changeTeam({ add: k.id }, `“${callName(k.id, game, team)}” is in your team now.`)) ? k.id : undefined))}><strong>{callName(k.id, game, team)}</strong><small>{k.does}</small></button></li>)}
        {ready.map((k) => <li key={k}><button disabled={busy !== ''} onClick={() => void add(() => addReady(map, k))}><strong>{READY[k].name}</strong><small>{READY[k].does}</small></button></li>)}
      </ul></>}
    </Side>
  );
}

/** What an agent is, for somebody to change. `onLeave`: they went out of a field. */
function WordFields({ w, onChange, onLeave }: { w: Words; onChange: (w: Words) => void; onLeave?: () => void }) {
  return <>
    <label>Its name<input value={w.name} maxLength={MOST_NAME} placeholder="Businessman" onChange={(e) => onChange({ ...w, name: e.target.value })} onBlur={onLeave} /></label>
    <label>What it looks at<textarea rows={4} value={w.does} maxLength={MOST_DOES} placeholder="Walks through every level and says where somebody could get stuck" onChange={(e) => onChange({ ...w, does: e.target.value })} onBlur={onLeave} /></label>
    <label>How it talks<input value={w.talks ?? ''} maxLength={MOST_TALKS} placeholder="Short and friendly" onChange={(e) => onChange({ ...w, talks: e.target.value })} onBlur={onLeave} /></label>
    <label>What it always wants to know<textarea rows={3} value={(w.asks ?? []).join('\n')} placeholder="One question on each line" onChange={(e) => onChange({ ...w, asks: e.target.value.split('\n').slice(0, MOST_ASKS) })} onBlur={onLeave} /></label>
  </>;
}
function WhereKept({ mine, onPick }: { mine: boolean; onPick: (mine: boolean) => void }) {
  return <fieldset><legend>Works in</legend><div className="hows two">{([[false, 'This project', 'It goes along with the project'], [true, 'All my projects', 'Kept on this computer']] as const).map(([v, n, s]) => <button key={n} type="button" aria-pressed={mine === v} onClick={() => { if (mine !== v) onPick(v); }}><strong>{n}</strong><small>{s}</small></button>)}</div></fieldset>;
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
      {m.paused && <p className="soft">It is paused, so nobody can call it.</p>}
      {now && <p className="soft"><span className="spin" /> {now}</p>}
      {!m.paused && <form className="calls" onSubmit={(e) => void call(e)}><input value={text} maxLength={800} aria-label={`What do you ask ${role.name}?`} placeholder={after.length ? 'What do you ask about its parts?' : 'What do you ask about your project?'} onChange={(e) => setText(e.target.value)} /><button className="button main-one" disabled={sent}>Call</button></form>}
      <Own key={m.id} map={map} m={m} />
      {!isKnown(m.id) && <WhereKept mine={m.where === 'mine'} onPick={(mine) => void map.changeTeam({ mine, of: m.id }, mine ? `“${role.name}” is in all your projects now.` : `“${role.name}” is only in this project now.`)} />}
      {after.length > MOST_CALLED && <p className="dim">A call is about the first {MOST_CALLED} of its {after.length} parts. For another one, call it on the map.</p>}
      <fieldset><legend>Looks after</legend><p className="dim">On these parts it answers first, when you call nobody by name.</p>
        <div className="teamkeeps">{map.pieces.map((p) => { const other = theirs(p.key); return <button key={p.key} type="button" aria-pressed={m.after.includes(p.key)} title={other ? `${callName(other.id, map.game, map.team)} looks after this now` : undefined} onClick={() => turn(p.key)}>{p.name}</button>; })}</div></fieldset>
      <fieldset><legend>How it works</legend><div className="hows">{(['quick', '', 'deep'] as const).map((h) => <button key={h} type="button" aria-pressed={(m.how ?? '') === h} onClick={() => void map.changeTeam({ set: m.id, how: HOW.find((x) => x === h) ?? null })}><strong>{HOW_SAYS[h][0]}</strong><small>{HOW_SAYS[h][1]}</small></button>)}</div></fieldset>
      {m.id === 'maker' ? <p className="dim">The maker always stays: it answers when you call nobody in particular.</p> : <div className="leaves">
        <button className="link" onClick={() => void map.changeTeam({ pause: m.id, on: !m.paused }, m.paused ? `“${role.name}” is back at work.` : `“${role.name}” is paused.`)}>{m.paused ? 'Wake it' : 'Pause it'}</button>
        <button className="link" onClick={() => { onClose(); void map.changeTeam({ out: m.id }, `“${role.name}” is out of your team.`); }}>{m.where === 'mine' ? 'Take out of this project' : 'Take out of the team'}</button>
        {m.where === 'mine' && <button className="link" onClick={() => { onClose(); void map.changeTeam({ out: m.id, everywhere: true }, `“${role.name}” is out of all your projects.`); }}>Take out of all projects</button>}
      </div>}
    </Side>
  );
}

/** The words of an agent. They are kept when somebody leaves the field. */
function Own({ map, m }: { map: PartMapNow; m: Member }) {
  const kept = wordsOf(m.id, map.game, map.team), print = JSON.stringify(kept), [w, setW] = useState(kept);
  // it can be written somewhere else meanwhile
  useEffect(() => setW(kept), [print]);
  const keep = () => {
    const now: Words = { name: w.name.trim(), does: w.does.trim(), talks: w.talks?.trim() ?? '', asks: (w.asks ?? []).map((a) => a.trim()).filter(Boolean) };
    if (!now.name || !now.does || JSON.stringify(now) === JSON.stringify({ name: kept.name, does: kept.does, talks: kept.talks ?? '', asks: kept.asks ?? [] })) return;
    // a name that Cairvio gave stays Cairvio's until somebody changes it
    const { name, ...rest } = now;
    void map.changeTeam({ set: m.id, ...rest, ...(name === kept.name ? {} : { name }) });
  };
  return <div className="ownrole"><WordFields w={w} onChange={setW} onLeave={keep} />{isKnown(m.id) && m.where && <button className="link" onClick={() => void map.changeTeam({ plain: m.id as Known }, `“${callName(m.id, map.game)}” is as Cairvio brings it again.`)}>Back to how Cairvio brings it</button>}</div>;
}
