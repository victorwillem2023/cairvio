import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { around, busiest, differ, differs, endOf, endsIn, fit, hadBy, middle, MIXED, MOVED, outOf, room, stands, TIMES, wins, WON, type Balance as All, type Job, type Num, type Played } from '../shared/balance';
import type { Project } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Studio';
import './balance.css';

const { cairvio } = window;
type Values = Record<string, number>;
/** Numbers that were changed and not kept, for when the person comes back to the page. */
const drafts = new Map<string, Values>();
const text = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
const withUnit = (v: number, unit?: string) => `${v}${unit ? ` ${unit}` : ''}`;
/** The ways to lose in each project, in the order they first came by: so each keeps its colour, also when another one happens more. */
const seen = new Map<string, string[]>();
const colours = (project: string, ends: string[]) => {
  const all = [...new Set([...seen.get(project) ?? [], ...ends.filter((e) => e !== WON)])];
  seen.set(project, all);
  return (end: string) => (end === WON ? 'won' : `end${1 + (all.indexOf(end) % 4)}`);
};
type Colour = (end: string) => string;

/** One number. What is typed counts when the person leaves the field or presses Enter. */
function Field({ n, value, label, onChange, onAbout }: { n: Num; value: number; label: string; onChange: (v: number) => void; onAbout: () => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const done = () => {
    if (typed === null) return;
    const v = Number(typed.replace(',', '.'));
    setTyped(null);
    if (typed.trim() && Number.isFinite(v)) onChange(fit(n, v));
  };
  const by = (d: number) => { const t = Number((typed ?? '').replace(',', '.')), from = typed?.trim() && Number.isFinite(t) ? t : value; setTyped(null); onChange(fit(n, from + d * n.step)); };
  return (
    <span className={value === n.value ? 'b-field' : 'b-field on'}>
      <input aria-label={label} inputMode="decimal" value={typed ?? String(value)} title={`From ${n.min} to ${n.max}`} onFocus={onAbout} onChange={(e) => setTyped(e.target.value)} onBlur={done}
        onKeyDown={(e) => { if (e.key === 'Enter') done(); else if (e.key === 'Escape') setTyped(null); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); by(e.key === 'ArrowUp' ? 1 : -1); } }} />
      {n.unit && <small>{n.unit}</small>}{value !== n.value && <em>was {n.value}</em>}
    </span>
  );
}

/** The numbers under their headings. Those of one thing stand in one row, with a column for each kind. */
/** Drawn again only when a number changed: a big game has thousands, and every round that ends draws the page. */
const Table = memo(function Table({ nums, draft, onChange, onAbout }: { nums: Num[]; draft: Values; onChange: (key: string, v: number) => void; onAbout: (key: string) => void }) {
  const heads = [...new Set(nums.map((n) => n.under ?? 'Numbers'))];
  const field = (n: Num) => <Field n={n} value={draft[n.key] ?? n.value} label={[n.row, n.name].filter(Boolean).join(', ')} onChange={(v) => onChange(n.key, v)} onAbout={() => onAbout(n.key)} />;
  return heads.map((head) => {
    const mine = nums.filter((n) => (n.under ?? 'Numbers') === head), loose = mine.filter((n) => !n.row), rows = new Map<string, Num[]>(), kinds = [...new Set(mine.flatMap((n) => (n.row ? n.name : [])))];
    for (const n of mine) if (n.row) rows.set(n.row, [...rows.get(n.row) ?? [], n]);
    return (
      <section key={head}><h2>{head}</h2>
        {loose.length > 0 && <div className="b-loose">{loose.map((n) => <div key={n.key}><span>{n.name}</span>{field(n)}</div>)}</div>}
        {rows.size > 0 && <div className="b-wide"><table><thead><tr><th />{kinds.map((k) => <th key={k} scope="col">{k}</th>)}</tr></thead>
          <tbody>{[...rows].map(([r, its]) => <tr key={r}><th scope="row">{r}</th>{kinds.map((k) => <td key={k}>{its.filter((n) => n.name === k).map((n) => <div key={n.key}>{field(n)}</div>)}</td>)}</tr>)}</tbody></table></div>}
      </section>
    );
  });
}, (a, b) => a.nums === b.nums && a.draft === b.draft);

/** Where the rounds that weren't won ended, seen from above. */
function Where({ p, colour }: { p: Played; colour: Colour }) {
  const lost = p.rounds.filter((r) => r.end !== WON && r.at), whole = room(lost, p.things), hot = busiest(lost, p.things);
  if (!whole || !lost.length) return null;
  const named = [...new Map(p.things.filter((t) => p.things.filter((x) => x.name === t.name).length <= 8 && t.name).map((t) => [`${t.x} ${t.y}`, t])).values()], dot = whole.size / 110;
  return (
    <section><h3>Where rounds were lost</h3>
      <svg className="b-map" viewBox={`${whole.x} ${whole.y} ${whole.size} ${whole.size}`} role="img" aria-label={`A map with the ends of ${lost.length} lost rounds${hot ? `. ${hot.many} of them are close together` : ''}`}>
        {p.things.map((t, i) => <circle key={i} className="thing" cx={t.x} cy={t.y} r={Math.max(t.r, dot / 2)}><title>{t.name}</title></circle>)}
        {lost.map((r, i) => <circle key={i} className={colour(endOf(r))} cx={r.at![0]} cy={r.at![1]} r={dot}><title>{`${p.players.find((x) => x.key === r.by)?.name ?? r.by}: ${endOf(r)} after ${Math.round(r.seconds)} s`}</title></circle>)}
        {hot && hot.many / hot.of >= 0.3 && <circle className="ring" cx={hot.x} cy={hot.y} r={hot.r} strokeWidth={dot / 2} />}
        {named.map((t, i) => <text key={i} x={t.x} y={t.y - Math.max(t.r, dot) - dot} fontSize={whole.size / 28} textAnchor="middle">{t.name}</text>)}
      </svg>
    </section>
  );
}

const Bar = ({ p, by, ends, colour }: { p: Played; by: string; ends: string[]; colour: Colour }) => {
  const mine = p.rounds.filter((r) => r.by === by);
  return <span className="b-bar" aria-hidden="true">{ends.map((e) => { const many = mine.filter((r) => endOf(r) === e).length; return many > 0 && <i key={e} className={colour(e)} style={{ flexGrow: many }} title={`${text(e)}: ${many}`} />; })}</span>;
};

/** Money, level and the like at the end of a round: where one system of the game runs into another. */
function Had({ p }: { p: Played }) {
  const all = useMemo(() => hadBy(p), [p]);
  return all.length > 0 && <section><h3>What they had at the end</h3>
    <div className="b-wide"><table className="b-around"><thead><tr><th />{p.players.map((x) => <th key={x.key} scope="col">{x.name}</th>)}</tr></thead>
      <tbody>{all.map((h) => <tr key={h.name}><th scope="row">{text(h.name)}</th>{h.each.map((v, i) => <td key={p.players[i]!.key}>{v ?? ''}</td>)}</tr>)}</tbody></table></div>
    <p className="soft">The middle of their rounds, won and lost.</p></section>;
}

/** What the rounds say. `before`: the rounds before these, to see what a change did. */
function Outcome({ project, p, before, nums }: { project: string; p: Played; before: Played | null; nums: Num[] }) {
  const ends = useMemo(() => endsIn(p.rounds), [p]), says = useMemo(() => stands(p), [p]), colour = colours(project, ends), can = wins(p.rounds) > 0 || (before && wins(before.rounds) > 0);
  const moved = before ? nums.filter((n) => before.all[n.key] !== undefined && p.all[n.key] !== undefined && before.all[n.key] !== p.all[n.key]) : [];
  return <>
    <section><h3>How {p.rounds.length} rounds ended</h3>
      <ul className="b-key">{ends.map((e) => <li key={e}><i className={colour(e)} />{text(e)}</li>)}</ul>
      <ul className="b-players">{p.players.map((x) => {
        const mine = p.rounds.filter((r) => r.by === x.key), was = before?.rounds.filter((r) => r.by === x.key) ?? [], won = wins(mine), had = wins(was);
        return <li key={x.key}><strong>{x.name}</strong><span>{can ? <>wins <b>{outOf(won, mine.length)}%</b></> : <>lasts <b>{Math.round(middle(mine.map((r) => r.seconds)))} s</b></>}</span>
          <Bar p={p} by={x.key} ends={ends} colour={colour} />
          <small>{[...ends.filter((e) => e !== WON && mine.some((r) => endOf(r) === e)).map((e) => `${e} ${outOf(mine.filter((r) => endOf(r) === e).length, mine.length)}%`), ...(can ? [`a round takes ${Math.round(middle(mine.map((r) => r.seconds)))} s`] : [])].join(', ')}</small>
          {can && was.length > 0 && <small className={differs(won, mine.length, had, was.length) ? 'blue' : ''}>{outOf(won, mine.length) === outOf(had, was.length) ? 'The same as before' : `Was ${outOf(had, was.length)}%${differs(won, mine.length, had, was.length) ? '' : '. That can be luck'}`}</small>}</li>;
      })}</ul>
      {moved.length > 0 && <p className="soft">Changed since the rounds before: {moved.map((n) => `${[n.row, n.name.toLowerCase()].filter(Boolean).join(' ')} from ${before!.all[n.key]!} to ${withUnit(p.all[n.key]!, n.unit)}`).join(', ')}.</p>}
    </section>
    {says.length > 0 && <section><h3>What stands out</h3><ul className="b-says">{says.map((s) => <li key={s.title}><strong>{s.title}</strong><span>{s.text}</span></li>)}</ul></section>}
    <Had p={p} />
    <Where p={p} colour={colour} />
    <p className="soft">How well each player plays is a guess. What changes between two sets of numbers says more than the count itself, and no round says whether it is fun.</p>
  </>;
}

/** One number, played lower and higher. */
function Around({ p, n }: { p: Played; n: Num }) {
  const at = p.job.vary!.at, can = wins(p.rounds) > 0, of = (by: string, v: number) => p.rounds.filter((r) => r.by === by && r.values[n.key] === v);
  const moves = can && differ(p.players.map((x) => { const [a, b] = [of(x.key, at[0]!), of(x.key, at.at(-1)!)]; return [wins(a), a.length, wins(b), b.length]; }));
  return <><table className="b-around"><thead><tr><th scope="col">{can ? 'Rounds won' : 'Seconds a round lasts'}</th>{at.map((v) => <th key={v} scope="col">{withUnit(v, n.unit)}</th>)}</tr></thead>
    <tbody>{p.players.map((x) => <tr key={x.key}><th scope="row">{x.name}</th>{at.map((v) => { const r = of(x.key, v); return <td key={v}>{can ? `${outOf(wins(r), r.length)}%` : Math.round(middle(r.map((y) => y.seconds)))}</td>; })}</tr>)}</tbody></table>
    {can && <p className="soft">{moves ? 'This number decides who wins.' : 'These rounds don’t show that this number matters for who wins. A small difference can be luck.'}</p>}</>;
}

/** The numbers as they are in the game, what the person changed, and the rounds that are played with them. */
function useBalance({ path }: Project) {
  const [b, setB] = useState<All | null>(null);
  const [why, setWhy] = useState('');
  const [draft, setDraft] = useState<Values>(() => drafts.get(path) ?? {});
  const [shown, setShown] = useState<{ now: Played | null; before: Played | null }>({ now: null, before: null });
  const [tried, setTried] = useState<Played | null>(null);
  const [busy, setBusy] = useState<{ done: number; all: number; vary?: string } | null>(null);
  const here = useRef(true), mine = useRef(false), mark = useRef('');
  const take = (now: All) => {
    if (!here.current) return;
    mark.current = now.mark;
    setB(now);
    if (now.note) setWhy(now.note);
    // what was changed stays, as long as the game still has that number
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k, v]) => now.nums.some((n) => n.key === k && n.value !== v))));
    if (now.last) setShown((s) => (s.now?.at === now.last!.at ? s : { now: now.last!, before: s.now }));
  };
  const load = () => cairvio.balance.get(path).then((now) => { take(now); if (!mine.current && here.current) setBusy(now.busy ?? null); return now; }).catch((e: unknown) => { if (here.current) setWhy(said(e)); return null; });
  useEffect(() => {
    here.current = true;
    void load();
    const look = () => void load();
    const off = cairvio.balance.onRound((r) => {
      if (r.project !== path) return;
      if (!r.over) setBusy((was) => ({ ...(was ?? {}), done: r.done, all: r.all }));
      // these were started before the person came back to the page, so nobody here waits for them
      else if (!mine.current) { setBusy(null); void load(); }
    });
    // an agent or an editor can have changed the files meanwhile
    window.addEventListener('focus', look);
    return () => { here.current = false; off(); window.removeEventListener('focus', look); };
  }, [path]);
  useEffect(() => { if (Object.keys(draft).length) drafts.set(path, draft); else drafts.delete(path); }, [draft, path]);
  const play = async (job: Job) => {
    mine.current = true;
    setWhy(''); setBusy({ done: 0, all: 0, ...(job.vary ? { vary: job.vary.key } : {}) });
    try {
      const p = await cairvio.balance.play(path, job);
      if (!here.current || !p) return;
      if (job.vary) setTried(p); else setShown((s) => (s.now?.at === p.at ? s : { now: p, before: s.now }));
    } catch (e) { if (here.current) { setWhy(said(e)); if (said(e) === MIXED) await load(); } } finally { mine.current = false; if (here.current) setBusy(null); }
  };
  const keep = async () => {
    setWhy('');
    try { take(await cairvio.balance.keep(path, draft, mark.current)); } catch (e) { const says = said(e); if (says === MOVED) await load(); if (here.current) setWhy(says === MOVED ? `${MOVED} What you changed still stands here: look at it, and press Keep again.` : says); }
  };
  return { b, why, setWhy, draft, setDraft, shown, tried, busy, play, keep };
}

/** How hard a game is: its numbers, and AI players that play rounds with them. */
export function Balance({ project, onBack, onSession }: { project: Project; onBack: () => void; onSession: (id: string) => void }) {
  const { b, why, setWhy, draft, setDraft, shown, tried, busy, play, keep } = useBalance(project);
  const [times, setTimes] = useState<number>(TIMES[1]);
  const [about, setAbout] = useState('');
  const [asking, setAsking] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  const top = <><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Balance</h1></>;
  if (!b) return <main className="main balpage"><header className="top">{top}</header>{why ? <p className="notice" role="alert">{why}</p> : <p className="thinking soft"><span className="spin" />Reading the numbers of your game</p>}</main>;
  const changed = b.nums.filter((n) => draft[n.key] !== undefined && draft[n.key] !== n.value), one = b.nums.find((n) => n.key === about) ?? b.nums[0];
  const valueOf = (n: Num) => draft[n.key] ?? n.value;
  const change = (key: string, v: number) => { setWhy(''); setDraft((d) => { const { [key]: _, ...rest } = d; return b.nums.find((n) => n.key === key)?.value === v ? rest : { ...rest, [key]: v }; }); };
  const make = async () => { setAsking(true); try { onSession(await cairvio.balance.make(project.path)); } catch (e) { if (here.current) { setWhy(said(e)); setAsking(false); } } };
  const now = shown.now, other = now && b.nums.some((n) => now.all[n.key] !== undefined && now.all[n.key] !== valueOf(n)), triedOf = tried && b.nums.find((n) => n.key === tried.job.vary?.key);
  const setUp = <button className="button main" disabled={asking} onClick={() => void make()}>{asking && <span className="spin" />}Let your agent set it up</button>;
  return (
    <main className="main balpage">
      <header className="top">{top}
        {b.nums.length > 0 && <span className="b-do">{changed.length > 0 && <span className="soft">{changed.length} changed, not in your game yet{busy ? '. You can keep them after the rounds' : ''}</span>}<button className="button quiet" disabled={!changed.length} onClick={() => { setDraft({}); setWhy(''); }}><Icon name="undo" size={14} />Put back</button><button className="button" disabled={!changed.length || busy !== null} onClick={() => void keep()}>Keep in my game</button></span>}
      </header>
      {why && <p className="notice" role="alert">{why}</p>}
      {b.odd?.map((t) => <p key={t} className="notice">{t}</p>)}
      {b.game === null ? <div className="b-empty"><h2>There is no Godot game here yet</h2><p className="soft">This page works with games made in Godot. Once your project has one, its numbers stand here.</p></div>
        : !b.nums.length ? <div className="b-empty"><h2>How hard is your game?</h2><p className="soft">Your agent puts the numbers that decide it in one file, and teaches four AI players to play your game. Then you change a number here and see within a minute or two who still wins. The game plays the same as before until you change something.</p>{setUp}</div>
        : <div className="b-work">
          <div className="b-sheet"><Table nums={b.nums} draft={draft} onChange={change} onAbout={setAbout} /></div>
          <aside className="b-side" aria-label="Rounds"><div className="b-in">
            {!b.ready ? <section><h3>No AI players yet</h3><p className="soft">You can change the numbers. To see what a change does, your agent first teaches AI players to play your game.</p>{setUp}</section> : <>
              <section>
                {busy ? <><div className="b-busy" role="status"><strong>{busy.all ? `${busy.done} of ${busy.all} rounds` : 'Starting your game'}</strong><button className="button small" onClick={() => void cairvio.balance.stop(project.path)}>Stop</button></div><progress max={busy.all || 1} {...(busy.all ? { value: busy.done } : {})} aria-label="Rounds played" /></>
                  : <div className="b-go"><button className="button main" onClick={() => void play({ values: draft, times })}>{changed.length ? 'Play these numbers' : 'Play rounds'}</button>
                    <label>Rounds each<select value={times} onChange={(e) => setTimes(Number(e.target.value))}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select></label></div>}
                {!now && !busy && <p className="soft">AI players play whole rounds on your own computer. It uses nothing of your plan.</p>}
                {other && !busy && <p className="amber">These rounds were played with other numbers than you have here now.</p>}
              </section>
              {now && <Outcome project={project.path} p={now} before={shown.before} nums={b.nums} />}
              {one && <section className="b-one"><h3>What does one number do?</h3><p className="soft">Play it lower and higher, with the rest as it is.</p>
                <div className="b-go"><select aria-label="Which number" value={one.key} onChange={(e) => setAbout(e.target.value)}>{b.nums.map((n) => <option key={n.key} value={n.key}>{[n.row, n.name].filter(Boolean).join(', ')}</option>)}</select>
                  <button className="button" disabled={busy !== null} onClick={() => void play({ values: draft, times: TIMES[0], vary: { key: one.key, at: around(one, valueOf(one)) } })}>Try {around(one, valueOf(one)).join(', ').replace(/, ([^,]*)$/, ' and $1')}</button></div>
                {tried && triedOf && <><strong>{[triedOf.row, triedOf.name].filter(Boolean).join(', ')}</strong><Around p={tried} n={triedOf} /></>}
              </section>}
            </>}
          </div></aside>
        </div>}
    </main>
  );
}
