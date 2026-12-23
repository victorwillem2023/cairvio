import { useEffect, useMemo, useState } from 'react';
import type { Level, Linked, Part, Project, Start, Whole } from '../shared/types';
import { Icon } from './Icon';
import { Fits } from './Start';

const { cairvio } = window;
/** The width of the page beside the sidebar, in a window of the usual size. */
const ROOM = 1010;
const WIDE = 200, TALL = 46, DOWN = 62, TOP = 26;
const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

interface Spot { part: Part; x: number; y: number }

/** Parts that use others stand on the left, parts that others build on stand on the right, and neighbours stand near each other. */
function layout({ parts, links }: Level): { spots: Map<string, Spot>; wide: number; high: number } {
  const near = new Map(parts.map((p) => [p.name, { uses: [] as string[], users: [] as string[] }]));
  for (const l of links) { near.get(l.from)?.uses.push(l.to); near.get(l.to)?.users.push(l.from); }
  const base = (p: Part) => { const n = near.get(p.name)!; return n.uses.length + n.users.length ? n.users.length / (n.uses.length + n.users.length) : 0.5; };
  const sorted = [...parts].sort((a, b) => base(a) - base(b) || a.name.localeCompare(b.name));
  const across = Math.min(5, Math.max(1, Math.round(Math.sqrt(parts.length * 1.3))));
  const each = Math.ceil(parts.length / across);
  const gap = across > 4 ? 64 : across > 1 ? Math.min(150, (ROOM - across * WIDE) / (across - 1)) : 0;
  const spots = new Map<string, Spot>();
  for (let c = 0; c < across; c++) {
    const middle = (p: Part) => {
      const n = near.get(p.name)!;
      const placed = [...n.uses, ...n.users].flatMap((name) => spots.get(name)?.y ?? []);
      return placed.length ? placed.reduce((a, b) => a + b, 0) / placed.length : Infinity;
    };
    const column = sorted.slice(c * each, (c + 1) * each).map((p) => ({ p, at: middle(p) })).sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
    column.forEach(({ p }, i) => spots.set(p.name, { part: p, x: c * (WIDE + gap), y: TOP + ((each - column.length) * DOWN) / 2 + i * DOWN }));
  }
  return { spots, wide: across * WIDE + (across - 1) * gap, high: TOP + each * DOWN };
}

/** So many parts still read well beside each other. With more, the page starts with the big parts. */
const FEW = 24;

/** How the whole app hangs together. It starts with the big parts; press one to see what is in it, and press on to go deeper. */
export function Architecture({ project, start, linked, onLinked, onSession }: { project: Project; start?: Start | undefined; linked: Linked[]; onLinked: (repo: string) => void; onSession: (id: string) => void }) {
  const [whole, setWhole] = useState<Whole | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState<string | null>(null);
  /** A small part inside the big one that is pressed. */
  const [inner, setInner] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    cairvio.whole(project.path).then((w) => { if (here) setWhole(w); }, () => { if (here) setFailed(true); });
    return () => { here = false; };
  }, [project.path]);
  const deep = Boolean(whole && whole.small.parts.length > FEW && whole.big.parts.length > 2);
  const level = whole && (deep ? whole.big : whole.small);
  const part = level?.parts.find((p) => p.name === name);
  const small = deep ? whole?.small.parts.find((p) => p.name === inner) : undefined;
  const pick = (n: string | null) => { setInner(null); setName(n); };
  const go = (n: string) => { const to = whole?.small.parts.find((p) => p.name === n); if (to) { setName(to.group ?? null); setInner(n); } };
  return (
    <main className="main">
      <header className="top"><h1>Architecture</h1></header>
      <div className="scroll"><div className="column wide">
        {!whole && !failed && <p className="thinking soft"><span className="spin" />Reading how your app hangs together</p>}
        {failed && <p className="notice">Cairvio couldn’t read the code from git in this folder.</p>}
        {whole && !whole.small.parts.length && <p className="soft">This project has no code yet. Its parts show up here as they are built.</p>}
        {whole && start && whole.small.parts.length < 2 && <section className="agreed"><h2>What you agreed at the start</h2><Fits s={start} /></section>}
        {whole && level && level.parts.length > 0 && <>
          <Moved since={whole.since} level={level} />
          <Plan level={level} name={part?.name ?? null} onPick={(n) => pick(n === name ? null : n)} />
          {small ? <About level={whole.small} part={small} onPick={go} back={{ name: small.group ?? '', go: () => setInner(null) }} />
            : part ? <About level={level} part={part} onPick={pick} inside={deep ? whole.small.parts.filter((p) => p.group === part.name) : undefined} onInside={go} />
            : <p className="soft">Press a part to see what uses it and what is in it.</p>}
          {linked.find((l) => l.root)?.path === project.path && <Engines whole={whole} deep={deep} linked={linked.filter((l) => !l.root)} onOpen={onLinked} onUpdate={async (repo) => onSession(await cairvio.linked.update(project.path, repo))} />}
        </>}
      </div></div>
    </main>
  );
}

function Moved({ since, level: { links, parts } }: { since: Whole['since']; level: Level }) {
  if (!since) return null;
  const fresh = links.filter((l) => l.fresh).length, born = parts.filter((p) => p.fresh).length;
  const says = [born ? count(born, 'new part') : '', fresh ? count(fresh, 'new link') : ''].filter(Boolean);
  return (
    <div className="state">
      <span className="soft">Since {new Date(since.at).toLocaleDateString([], { day: 'numeric', month: 'long' })}</span>
      {says.map((s) => <span className="tag fresh" key={s}>{s}</span>)}
      {since.moved.map((m) => <span className="tag" key={m.what} title={m.where.join('\n')}>{m.what} {m.before} <Icon name="right" size={12} /> <strong className={m.after > m.before ? 'amber' : 'green'}>{m.after}</strong></span>)}
      {!says.length && !since.moved.length && <span className="tag">Nothing moved</span>}
    </div>
  );
}

/** The repos the app is built on: which version it uses, whether there is a newer one, and which parts lean on it. */
function Engines({ whole, deep, linked, onOpen, onUpdate }: { whole: Whole; deep: boolean; linked: Linked[]; onOpen: (repo: string) => void; onUpdate: (repo: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="engines">
      <h2>Built on your other repos</h2>
      <ul>{linked.map((l) => {
        const e = whole.engines.find((x) => x.name === l.name);
        const users = (deep ? e?.big : e?.small) ?? [];
        return (
          <li key={l.repo} className="report">
            <div className="head"><span className="name">{l.name}</span>{l.at && <span className="dim">{l.at}</span>}{l.latest && <span className="tag fresh">{l.latest} is out</span>}</div>
            {users.length ? <ul className="uses">{users.map((u) => <li key={u.name} title={u.files.join('\n')}><span className="name">{u.name}</span><span className="dim">{count(u.files.length, 'file')}</span></li>)}</ul> : <p className="soft">The app’s own code doesn’t use it directly.</p>}
            <div className="choices">
              {l.latest && <button className="button main" disabled={busy} onClick={async () => { setBusy(true); try { await onUpdate(l.repo); } finally { setBusy(false); } }}>Move to {l.latest}</button>}
              {l.path ? <button className="button" onClick={() => onOpen(l.repo)}>Open</button> : <span className="dim">Not on this computer</span>}
            </div>
          </li>
        );
      })}</ul>
    </section>
  );
}

function Plan({ level, name, onPick }: { level: Level; name: string | null; onPick: (name: string) => void }) {
  const { spots, wide, high } = useMemo(() => layout(level), [level]);
  const near = new Set(name ? [name, ...level.links.flatMap((l) => (l.from === name ? [l.to] : l.to === name ? [l.from] : []))] : []);
  const lit = (l: Level['links'][number]) => name !== null && (l.from === name || l.to === name);
  const line = (l: Level['links'][number]) => {
    const a = spots.get(l.from), b = spots.get(l.to);
    if (!a || !b) return null;
    const [ay, by] = [a.y + TALL / 2, b.y + TALL / 2];
    // in one column the line bows out at the side, so it doesn't run through the parts in between
    // and in the last column to the left, where there is room
    const last = a.x > 0 && a.x + WIDE >= wide;
    const [edge, out] = last ? [a.x, a.x - 44] : [a.x + WIDE, a.x + WIDE + 44];
    const d = a.x === b.x ? `M${edge} ${ay}C${out} ${ay} ${out} ${by} ${edge} ${by}`
      : (([x1, x2]) => `M${x1} ${ay}C${(x1! + x2!) / 2} ${ay} ${(x1! + x2!) / 2} ${by} ${x2} ${by}`)(a.x < b.x ? [a.x + WIDE, b.x] : [a.x, b.x + WIDE]);
    const kind = !name ? '' : l.from === name ? 'uses' : l.to === name ? 'used' : 'off';
    return <path key={`${l.from}\n${l.to}`} className={`${kind}${l.fresh ? ' fresh' : ''}`} d={d} strokeWidth={Math.min(1 + Math.sqrt(l.files) * 0.6, 5)} />;
  };
  return (
    <div className="plan-of">
      <svg viewBox={`-3 0 ${wide + 6} ${high}`} style={{ width: wide + 6, minWidth: Math.min(wide + 6, 860) }} role="group" aria-label="The parts of your app">
        {level.links.length > 0 && <text className="label" x="0" y="12">Uses other parts</text>}
        {level.links.length > 0 && <text className="label" x={wide} y="12" textAnchor="end">Other parts build on it</text>}
        <g className="lines">{level.links.filter((l) => !lit(l)).map(line)}</g>
        {[...spots.values()].map(({ part: p, x, y }) => (
          <g
            key={p.name} className={`part${p.name === name ? ' here' : name && !near.has(p.name) ? ' off' : ''}${p.fresh ? ' fresh' : ''}`} role="button" tabIndex={0} aria-pressed={p.name === name} aria-label={p.name}
            onClick={() => onPick(p.name)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(p.name); } }}
          >
            {p.name.length > 25 && <title>{p.name}</title>}
            <rect x={x} y={y} width={WIDE} height={TALL} rx="8" />
            <text x={x + 12} y={y + 20}>{short(p.name, 25)}</text>
            <text className="count" x={x + 12} y={y + 36}>{count(p.files.length, 'file')}{p.fresh ? ', new' : ''}</text>
            {p.tied > 0 && <text className="warn" x={x + WIDE - 12} y={y + 36} textAnchor="end">{p.tied} in a circle</text>}
          </g>
        ))}
        {/* the lines of the pressed part run over the parts in between, so you see where they end */}
        <g className="lines over">{level.links.filter(lit).map(line)}</g>
      </svg>
    </div>
  );
}

interface AboutProps { level: Level; part: Part; onPick: (name: string) => void; back?: { name: string; go: () => void }; inside?: Part[]; onInside?: (name: string) => void }

function About({ level, part, onPick, back, inside, onInside }: AboutProps) {
  const users = level.links.filter((l) => l.to === part.name).sort((a, b) => b.files - a.files);
  const uses = level.links.filter((l) => l.from === part.name).sort((a, b) => b.files - a.files);
  const list = (title: string, rows: { name: string; note: string; fresh?: boolean }[], none: string, press: (name: string) => void) => {
    const row = (r: (typeof rows)[number]) => <li key={r.name}><button className="row" onClick={() => press(r.name)}><span className="name">{r.name}</span>{r.fresh && <span className="tag fresh">New</span>}<span className="dim">{r.note}</span></button></li>;
    return (
      <section>
        <h3>{title}</h3>
        {rows.length ? <ul>{rows.slice(0, 10).map(row)}</ul> : <p className="soft">{none}</p>}
        {rows.length > 10 && <details className="more"><summary>{rows.length - 10} more</summary><ul>{rows.slice(10).map(row)}</ul></details>}
      </section>
    );
  };
  const links = (l: typeof users, end: 'from' | 'to') => l.map((x) => ({ name: x[end], note: count(x.files, 'file'), ...(x.fresh ? { fresh: true } : {}) }));
  return (
    <div className="about">
      <h2>{back && <button className="button quiet" onClick={back.go}><Icon name="back" size={14} />{back.name}</button>}{part.name}</h2>
      {(part.tied > 0 || part.long > 0) && <span className="facts">
        {part.tied > 0 && <span className="tag">{count(part.tied, 'file')} tied in a circle</span>}
        {part.long > 0 && <span className="tag">{count(part.long, 'very long function')}</span>}
      </span>}
      <div className="three">
        {list('Uses it', links(users, 'from'), 'No other part uses it.', onPick)}
        {inside ? list('What is in it', [...inside].sort((a, b) => b.files.length - a.files.length).map((p) => ({ name: p.name, note: count(p.files.length, 'file'), ...(p.fresh ? { fresh: true } : {}) })), '', onInside!) : (
          <section>
            <h3>What is in it</h3>
            <ul>{part.files.slice(0, 12).map((f) => <li className="row" key={f.path} title={f.path}><span className="name">{f.name}</span>{f.users > 0 && <span className="dim">used by {f.users}</span>}</li>)}</ul>
            {part.files.length > 12 && <p className="dim">and {part.files.length - 12} more</p>}
          </section>
        )}
        {list('It uses', links(uses, 'to'), 'It uses no other part.', onPick)}
      </div>
    </div>
  );
}
