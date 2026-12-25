import { useEffect, useState } from 'react';
import { clock } from '../shared/game';
import { ASKS, lasted, placeAt, stopsOf, THEIR_WHYS, type AskId, type Pick1, type VisitNow } from '../shared/players';
import type { Pointed } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Notes';
import './players-real.css';

const { cairvio } = window;
type Say = (text: string, moment: Pointed | null) => void;
const spanOf = (q: { from: number; to: number }) => `${clock(q.from)} to ${clock(q.to)}`;
const keyOf = (p: Pick1) => `${p.visit} ${p.what} ${p.n ?? ''}`;

/** What went wrong stands below a long list, so it comes into view once. */
const intoView = (at: HTMLElement | null) => at?.scrollIntoView({ block: 'nearest' });

/** Where real players stopped, and what they said. `again`: goes up when somebody just played. */
export function RealPlayers({ session, again, onSeat, onSolve }: { session: string; again: number; onSeat: () => void; onSolve?: Say | undefined }) {
  const [all, setAll] = useState<VisitNow[] | null>(null);
  const [sends, setSends] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [picks, setPicks] = useState<Pick1[]>([]);
  const [busy, setBusy] = useState('');
  const [why, setWhy] = useState(''), [sent, setSent] = useState(false);
  const load = () => cairvio.players.list(session).then((l) => { setAll(l.visits); setSends(l.sends); }, (e: unknown) => { setAll((was) => was ?? []); setWhy(said(e)); });
  useEffect(() => { void load(); }, [session, again]);
  const go = async (what: string, run: () => Promise<unknown>) => { setBusy(what); setWhy(''); try { await run(); await load(); } catch (e) { setWhy(said(e)); } setBusy(''); };
  const has = (p: Pick1) => picks.some((x) => keyOf(x) === keyOf(p));
  const flip = (p: Pick1) => setPicks(has(p) ? picks.filter((x) => keyOf(x) !== keyOf(p)) : [...picks, p]);
  const take = () => go('take', async () => { const t = await cairvio.players.take(session); if (t) setOpen(t.id); });
  const solve = () => go('solve', async () => {
    const note = await cairvio.players.picked(session, picks);
    if (!note || !onSolve) return;
    setPicks([]);
    onSolve('Real people played my game and ran into this. Look first whether each is still so and what causes it. Repair what is clearly broken or unclear, and ask me before you change how the game plays.', note);
  });
  const { stops, done, time } = stopsOf(all ?? []), most = Math.max(1, ...stops.map((s) => s.players.length));
  return (
    <aside className="inside tester real" aria-label="Real players">
      <div className="goings">
        {all === null ? <span className="soft thinking"><span className="spin" />Looking who played</span> : !all.length ? (
          <section><h2>Real players</h2>
            <p>An AI finds what is broken. Only people show you where it gets boring.</p>
            <ul className="tells"><li>Let somebody play who doesn’t know your game.</li><li>Don’t explain or help. Watch where they hesitate.</li><li>For a child, ask a parent first.</li></ul>
            <p className="soft">They see what is kept, and decide at the end whether you get it. It stays on this computer, outside your project. Your agent only gets what you tick.</p>
          </section>
        ) : <>
          <section><h2>Where they stopped</h2>
            <ol className="stops">{stops.map((s) => (
              <li key={s.where}><span className="name">{s.where}</span><b>{s.players.length}</b><i style={{ width: `${(s.players.length / most) * 100}%` }} />
                {s.whys.length > 0 && <small className="soft">{s.whys.map(([w, n]) => `${n} ${THEIR_WHYS[w]}`).join(', ')}</small>}</li>
            ))}</ol>
            {done + time > 0 && <p className="soft">{[done && `${done} finished it`, time && `${time} had no more time`].filter(Boolean).join(', ')}.</p>}
            {all.length < 5 && <p className="dim">{all.length === 1 ? 'This is one person' : `These are ${all.length} people`}. After about five you see what comes back.</p>}
          </section>
          <section><h2>Who played</h2>
            <ul className="who">{all.toReversed().map((v) => (
              <li key={v.id}>
                <button aria-expanded={open === v.id} onClick={() => setOpen(open === v.id ? null : v.id)}><span className="name">{v.name}</span><small className="soft">{lasted(v.ms)}, {v.why ? THEIR_WHYS[v.why] : 'didn’t say why they stopped'}</small>{v.older && <small className="dim">Your game changed since then</small>}</button>
                {open === v.id && <One session={session} v={v} has={has} flip={onSolve ? flip : undefined} onRemove={() => void go('remove', async () => { await cairvio.players.remove(session, v.id); setPicks((p) => p.filter((x) => x.visit !== v.id)); setOpen(null); })} onName={(name) => void go('name', () => cairvio.players.rename(session, v.id, name))} />}
              </li>
            ))}</ul>
          </section>
        </>}
        {all && <section><h2>Somebody somewhere else</h2>
          {sends ? <><p className="soft">A test version asks the same questions and puts a file on their desktop. Nothing is sent by itself: they send you that file.</p>
            <button className="button small" disabled={busy !== ''} onClick={() => void go('send', async () => { setSent(false); await cairvio.players.send(session); setSent(true); })}>{busy === 'send' ? <><span className="spin" />Godot is making it</> : 'Make a test version'}</button>{sent && <p className="soft" role="status">It is ready, and its folder is open.</p>}</>
            : <p className="soft">For now only a Godot game can ask the questions by itself.</p>}
          <button className="button small" disabled={busy !== ''} onClick={() => void take()}>Add a player’s file</button>
        </section>}
        {why && <p className="amber" role="alert" ref={intoView}>{why}</p>}
      </div>
      <div className="keeps">{picks.length > 0 && onSolve && <button className="button main" disabled={busy !== ''} onClick={() => void solve()}>{picks.length === 1 ? 'Have it looked at' : `Have ${picks.length} looked at`}</button>}<button className={picks.length ? 'button' : 'button main'} onClick={onSeat}>Let someone play here</button></div>
    </aside>
  );
}

/** One play: its pictures from begin to end, and along it what they said and where they did nothing. */
function One({ session, v, has, flip, onRemove, onName }: { session: string; v: VisitNow; has: (p: Pick1) => boolean; flip?: ((p: Pick1) => void) | undefined; onRemove: () => void; onName: (name: string) => void }) {
  const [n, setN] = useState(Math.max(0, v.pictures.length - 1));
  const [picture, setPicture] = useState('');
  const [sure, setSure] = useState(false);
  useEffect(() => { let here = true; void cairvio.players.picture(session, v.id, n).then((p) => { if (here) setPicture(p); }, () => undefined); return () => { here = false; }; }, [session, v.id, n]);
  const to = (at: number) => setN(Math.max(0, v.pictures.findLastIndex((p) => p <= at + 500)));
  const at = v.pictures[n] ?? 0, long = Math.max(1, v.ms), where = placeAt(v, at), share = (x: number) => `${Math.min(100, (x / long) * 100)}%`;
  const tick = (p: Pick1, about: string) => flip && <input type="checkbox" checked={has(p)} aria-label={`Have your agent look at this: ${about}`} onChange={() => flip(p)} />;
  return (
    <div className="one">
      {v.pictures.length > 0 && <>
        {picture && <img src={picture} alt={`The game at ${clock(at)}`} />}
        <span className="pulls slide">
          {v.quiet.map((q) => <i key={q.from} title={`Did nothing from ${spanOf(q)}`} style={{ left: share(q.from), width: share(q.to - q.from) }} />)}
          <input type="range" min={0} max={v.pictures.length - 1} value={n} aria-label={`Go through what ${v.name} did`} aria-valuetext={clock(at)} style={{ '--at': v.pictures.length > 1 ? n / (v.pictures.length - 1) : 1 } as React.CSSProperties} onChange={(e) => setN(Number(e.target.value))} />
        </span>
        <small className="dim">{clock(at)} of {clock(v.ms)}{where ? `, ${where}` : ''}</small>
      </>}
      <ul className="said">
        {v.notes.map((x, i) => <li key={i}>{tick({ visit: v.id, what: 'note', n: i }, x.text)}<button title="See this moment" onClick={() => to(x.at)}><small className="dim">{clock(x.at)}</small>“{x.text}”</button></li>)}
        {(Object.keys(ASKS) as AskId[]).filter((k) => v.says[k]).map((k) => <li key={k}>{tick({ visit: v.id, what: k }, v.says[k]!)}<span><small className="dim">{ASKS[k]}</small>“{v.says[k]}”</span></li>)}
        <li>{tick({ visit: v.id, what: 'stop' }, 'where they stopped')}<button title="See this moment" onClick={() => to(v.ms)}><small className="dim">{clock(v.ms)}</small>Stopped here{v.why ? `: ${THEIR_WHYS[v.why]}` : ''}{v.last.length > 0 && <small className="soft">{v.last.slice(0, 5).map((f) => `${f.name}: ${f.value}`).join(', ')}</small>}</button></li>
      </ul>
      {v.quiet.length > 0 && <p className="soft">Did nothing from {v.quiet.slice(0, 3).map(spanOf).join(', from ')}{v.quiet.length > 3 ? `, and ${v.quiet.length - 3} more ${v.quiet.length === 4 ? 'time' : 'times'}` : ''}. That can be boredom, reading or a scene to watch.</p>}
      {v.faults.length > 0 && <p className="soft">The game gave {v.faults.length === 1 ? 'an error' : `${v.faults.length} errors`}: {v.faults[0]!.text}</p>}
      <span className="does"><input defaultValue={v.name} maxLength={40} aria-label="Name for this player" onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== v.name) onName(name); }} />
        {sure ? <><small className="soft">What you gave your agent stays in that talk.</small><button className="button small" onClick={onRemove}>Yes, for good</button><button className="button small" onClick={() => setSure(false)}>No</button></> : <button className="button small" onClick={() => setSure(true)}>Throw away</button>}</span>
    </div>
  );
}
