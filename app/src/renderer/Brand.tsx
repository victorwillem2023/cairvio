import { useEffect, useRef, useState, type ReactNode } from 'react';
import { coloursOf, contrast, plainly, svgOf, verdict, type Brand as All, type Colours, type Found, type Logo, type NameIdea, type Shape } from '../shared/brand';
import type { Project } from '../shared/types';
import { Icon } from './Icon';
import './brandpage.css';

const { cairvio } = window;
const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
/** What went wrong, without what the window puts before it. */
const said = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
const LETTERS = 'Letters of this app';

export function Mark({ shapes, colours, size, part, onPart }: { shapes: Shape[]; colours: Colours; size: number; part?: string; onPart?: (part: string) => void }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">{shapes.map((s, i) => (
      <path key={i} d={s.d} className={part === s.part ? 'chosenpart' : ''} {...(onPart ? { onClick: () => onPart(s.part) } : {})}
        {...(s.line ? { fill: 'none', stroke: colours[s.paint], strokeWidth: s.line, strokeLinecap: 'round', strokeLinejoin: 'round' } : { fill: colours[s.paint] })} />
    ))}</svg>
  );
}
const AppIcon = ({ logo, colours, size }: { logo: Logo; colours: Colours; size: number }) => <span className="appicon" style={{ width: size, height: size, background: colours.back }}><Mark shapes={logo.shapes} colours={colours} size={size * .64} /></span>;
const INK = plainly('#111113', '#ffffff'), PHONE = ['#5b8def', '#e06a4e'] as const;
const Between = ({ logo, colours, size }: { logo: Logo; colours: Colours; size: number }) => <span className="iconrow"><i style={{ width: size, height: size, background: PHONE[0] }} /><AppIcon logo={logo} colours={colours} size={size} /><i style={{ width: size, height: size, background: PHONE[1] }} /></span>;

const TABS = [['brand', 'Brand'], ['logo', 'Logo'], ['words', 'Slogan and tone'], ['name', 'Name']] as const;
type Tab = (typeof TABS)[number][0];

/** The name and the face of a project: an agent makes them, and the person chooses. */
export function Brand({ project, onBack, onSession }: { project: Project; onBack: () => void; onSession: (id: string) => void }) {
  const [b, setB] = useState<All | null>(null);
  const [tab, setTab] = useState<Tab>('brand');
  const [busy, setBusy] = useState<All['busy'] | null>(null);
  const [why, setWhy] = useState('');
  const [feel, setFeel] = useState('');
  const [asking, setAsking] = useState(false);
  const [letters, setLetters] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const run = (what: All['busy'] | null, doing: Promise<All>) => {
    if (what) setBusy(what);
    setWhy('');
    return doing.then((now) => { if (here.current) setB(now); return true; }, (e) => { if (here.current) setWhy(what && what !== 'part' ? 'That didn’t work this time. You can try again.' : said(e)); return false; }).finally(() => { if (what && here.current) setBusy(null); });
  };
  const make = () => { setAsking(false); void run('brand', cairvio.brand.make(project.path, feel)); };
  useEffect(() => {
    void cairvio.brand.get(project.path).then((now) => {
      if (!here.current) return;
      setB(now);
      // work that began before this page was opened goes on, and this waits for the same one
      if (now.busy === 'brand') void run('brand', cairvio.brand.make(project.path, ''));
      if (now.busy === 'names') void run('names', cairvio.brand.names(project.path, ''));
      if (now.busy === 'part') { setBusy('part'); const again = setInterval(() => { void cairvio.brand.get(project.path).then((x) => { if (x.busy && here.current) return; clearInterval(again); if (here.current) { setB(x); setBusy(null); } }); }, 2500); }
    }, (e) => { if (here.current) setWhy(said(e)); });
  }, [project.path]);
  const family = b?.letters;
  useEffect(() => {
    setLetters(false);
    if (!family) return;
    let face: FontFace | null = null, gone = false;
    void cairvio.brand.letters(project.path).then(async (file) => {
      if (!file || gone) return;
      face = await new FontFace(LETTERS, `url(${file})`, { weight: '100 900' }).load();
      if (gone) return;
      document.fonts.add(face);
      setLetters(true);
    }).catch(() => undefined);
    return () => { gone = true; if (face) document.fonts.delete(face); };
  }, [project.path, family]);

  const made = Boolean(b?.logos.length);
  const form = (
    <form className="ask" onSubmit={(e) => { e.preventDefault(); make(); }}>
      <label>How should it feel? <span className="soft">You can leave this empty.</span><textarea rows={2} maxLength={1000} value={feel} placeholder="Like an old map: warm, a bit playful, not corporate" onChange={(e) => setFeel(e.target.value)} /></label>
      <button className="button main" disabled={busy !== null}>{busy === 'brand' && <span className="spin" />}{busy === 'brand' ? 'Drawing your brand' : made ? 'Make it again' : 'Make a brand'}</button>
    </form>
  );
  return (
    <main className="main brandpage">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Brand</h1>
        {b && <div className="switch" role="group" aria-label="Show">{TABS.map(([t, label]) => <button key={t} aria-pressed={tab === t} onClick={() => { setTab(t); setWhy(''); }}>{label}</button>)}</div>}
        {made && busy === 'brand' && <span className="soft when"><span className="spin" />Drawing it again</span>}
        {made && busy !== 'brand' && tab !== 'name' && <button className="button quiet" aria-expanded={asking} onClick={() => setAsking(!asking)}><Icon name="reload" size={14} />Make it again</button>}
      </header>
      <div className="scroll"><div className="column wide">
        {why && <p className="notice" role="alert">{why}</p>}
        {b && made && asking && tab !== 'name' && <section className="makeagain"><p>This makes new logos, slogans and rules for the texts. The ones you have now go away. Names stay.</p>{form}</section>}
        {b && tab === 'name' && <Names b={b} project={project} busy={busy ?? null} run={run} />}
        {b && tab !== 'name' && !made && (
          <section className="unread">
            <h2>Give {project.name} a face</h2>
            <p className="soft">An agent reads your project and makes three logos, with slogans, colours and a way of talking that fit. You choose.</p>
            {form}
            <span className="soft">{busy === 'brand' ? 'This takes a few minutes. You can go on with something else.' : 'Takes a few minutes and some of your plan.'}</span>
          </section>
        )}
        {b && made && tab === 'brand' && <Board b={b} project={project} letters={letters} onTab={setTab} onUse={() => cairvio.brand.use(project.path).then(onSession, (e) => setWhy(said(e)))} />}
        {b && made && tab === 'logo' && <Logos b={b} project={project} busy={busy ?? null} run={run} />}
        {b && made && tab === 'words' && <Words b={b} project={project} letters={letters} run={run} />}
      </div></div>
    </main>
  );
}

type Run = (what: All['busy'] | null, doing: Promise<All>) => Promise<boolean>;
const pickedLogo = (b: All) => b.logos.find((l) => l.name === b.picked.logo);
const look = (letters: boolean) => (letters ? { fontFamily: `'${LETTERS}'`, fontWeight: 800 } : {});

function Board({ b, project, letters, onTab, onUse }: { b: All; project: Project; letters: boolean; onTab: (t: Tab) => void; onUse: () => void }) {
  const c = coloursOf(b), logo = pickedLogo(b), shown = logo ?? b.logos.find((l) => l.best) ?? b.logos[0]!;
  const slogan = b.picked.slogan ?? b.slogans[0]?.text, name = b.picked.name ?? project.name, apart = contrast(c.main, c.back), second = contrast(c.accent, c.back);
  const left = [!logo && 'a logo', !b.picked.slogan && b.slogans.length > 0 && 'a slogan'].filter(Boolean).join(' and ');
  return (
    <>
      <div className="board">
        <button className="herobig" style={{ background: c.back, color: c.main }} aria-label="Change the logo" onClick={() => onTab('logo')}><Mark shapes={shown.shapes} colours={c} size={150} /><b style={look(letters)}>{name}</b>{!logo && <small className="tag">Not chosen yet</small>}</button>
        <button className="icon" aria-label="See the app icon" onClick={() => onTab('logo')}><AppIcon logo={shown} colours={c} size={132} /></button>
        {slogan && <button className="slogan" style={{ background: c.main, color: c.back, ...look(letters) }} onClick={() => onTab('words')}>{slogan}{!b.picked.slogan && <small className="tag">Not chosen yet</small>}</button>}
        {b.tone.length > 0 && <button className="talks" onClick={() => onTab('words')}>{b.tone.slice(0, 2).map((t) => <span key={t.rule}>“{t.better}”</span>)}</button>}
        <ul className="colours">{b.colours.map((x) => <li key={x.value + x.use} style={{ background: x.value, color: contrast(x.value, '#ffffff') > contrast(x.value, '#111113') ? '#ffffff' : '#111113' }}><b>{x.name}</b><span>{x.value}</span></li>)}</ul>
        <div className="letters"><b style={look(letters)}>{b.letters || 'No letters of its own'}</b><span className="soft">{!b.letters ? 'Your app uses the letters of the computer.' : letters ? 'The letters of your app.' : 'Your app uses these letters. They aren’t in the project as a file, so you see other ones here.'}</span></div>
      </div>
      <p className="soft">The logo on its background has a contrast of {apart} to 1{second < 3 ? `, but its second colour only ${second} to 1, so that one is hard to see` : ''}. {apart < 3 ? 'That’s too little: many people won’t see it well.' : apart < 4.5 ? 'That’s enough for a logo, and too little for small text.' : 'That’s enough, also for small text.'}</p>
      <section className="put"><div><h2>Put it in your app</h2><p className="soft">{left ? `Choose ${left} first.` : 'An agent looks up every place that shows your logo, name or colours, and makes a plan. Nothing changes until you say yes.'}</p></div><button className="button main" disabled={left !== ''} onClick={onUse}>Make the plan</button></section>
    </>
  );
}

/** Three questions, each about the same few things in another place. The answers count, not the agent. */
function Quiz({ all, questions, onDone, onStop }: { all: string[]; questions: { ask: string; show: (key: string) => ReactNode; className?: string }[]; onDone: (votes: Record<string, number>) => void; onStop: () => void }) {
  const [at, setAt] = useState(0);
  const [votes, setVotes] = useState<Record<string, number>>({});
  // another order each time, so the first place gives nobody an advantage
  const [orders] = useState(() => questions.map(() => all.map((k) => [Math.random(), k] as const).sort((x, y) => x[0] - y[0]).map(([, k]) => k)));
  const q = questions[at]!;
  const vote = (k: string | null) => {
    const now = k === null ? votes : { ...votes, [k]: (votes[k] ?? 0) + 1 };
    if (at + 1 < questions.length) { setVotes(now); setAt(at + 1); } else onDone(now);
  };
  return (
    <section className="quiz"><span className="soft">Question {at + 1} of {questions.length}</span><h2 aria-live="polite">{q.ask}</h2>
      <div className="trio">{orders[at]!.map((k, i) => <button key={k} className={`quizpick ${q.className ?? ''}`} aria-label={`Choice ${i + 1}: ${k}`} onClick={() => vote(k)}>{q.show(k)}</button>)}</div>
      <div className="btnrow"><button className="button" onClick={() => vote(null)}>No difference</button><button className="button quiet" onClick={onStop}>Stop</button></div>
    </section>
  );
}
const winner = (votes: Record<string, number>) => { const [a, b] = Object.entries(votes).sort((x, y) => y[1] - x[1]); return a && a[1] > (b?.[1] ?? 0) ? a : null; };

function Logos({ b, project, busy, run }: { b: All; project: Project; busy: All['busy'] | null; run: Run }) {
  const c = coloursOf(b), best = b.logos.find((l) => l.best), picked = pickedLogo(b), logo = picked ?? best ?? b.logos[0]!;
  const [quiz, setQuiz] = useState(false);
  const [won, setWon] = useState('');
  const [part, setPart] = useState('');
  const [wish, setWish] = useState('');
  const parts = [...new Set(logo.shapes.map((s) => s.part))], now = parts.includes(part) ? part : '';
  const pick = (name: string) => { setPart(''); return run(null, cairvio.brand.pick(project.path, 'logo', name)); };
  const by = (k: string) => b.logos.find((l) => l.name === k)!;
  if (quiz) return <Quiz all={b.logos.map((l) => l.name)} onStop={() => setQuiz(false)} questions={[
    { ask: 'Which one do you spot first between other apps?', show: (k) => <Between logo={by(k)} colours={c} size={54} />, className: 'onphonebg' },
    { ask: 'This small, which one is still clear?', show: (k) => <Mark shapes={by(k).shapes} colours={INK} size={18} />, className: 'white' },
    { ask: 'In one colour on a shirt, which would you wear?', show: (k) => <Mark shapes={by(k).shapes} colours={plainly('#eef2ee', '#2b3a55')} size={104} />, className: 'shirt' },
  ]} onDone={(votes) => {
    const w = winner(votes);
    setQuiz(false);
    if (!w) { setWon('No clear winner: your answers were spread. Compare them below, or try again.'); return; }
    void pick(w[0]);
    setWon(`${w[0]} won ${w[1]} of your 3 questions, so it’s chosen now.${best ? best.name === w[0] ? ' The agent would take it too.' : ` The agent would take ${best.name}.` : ''}`);
  }} />;
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([svgOf(logo.shapes, c)], { type: 'image/svg+xml' })); a.download = 'logo.svg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); };
  const rows: [string, string, (l: Logo) => ReactNode][] = [
    ['Very small', 'white', (l) => [32, 20, 14].map((s) => <Mark key={s} shapes={l.shapes} colours={INK} size={s} />)], ['In one colour', 'white', (l) => <Mark shapes={l.shapes} colours={INK} size={60} />],
    ['Between other apps', 'onphonebg', (l) => <Between logo={l} colours={c} size={44} />],
  ];
  return (
    <>
      <div className="lead"><h2>Which one is {b.picked.name ?? project.name}?</h2><button className="button main" onClick={() => setQuiz(true)}>Help me choose</button></div>
      {won && <p className="notice calm" role="status">{won}</p>}
      <div className="trio">{b.logos.map((l) => (
        <div key={l.name}><button className="logo" style={{ background: c.back }} aria-pressed={l.name === picked?.name} aria-label={`Choose ${l.name}`} onClick={() => void pick(l.name)}><Mark shapes={l.shapes} colours={c} size={140} /></button>
          <h3>{l.name}{l.best && <span className="soft">The agent’s pick</span>}</h3><p className="soft">{l.why}</p><p className="pluspoint">{l.good}</p><p className="minus">{l.bad}</p></div>
      ))}</div>
      <h2>The same tests for each</h2>
      <div className="tests" style={{ gridTemplateColumns: `130px repeat(${b.logos.length}, minmax(0, 1fr))` }}>{rows.map(([label, cls, show]) => [<b key={label}>{label}</b>, ...b.logos.map((l) => <div key={label + l.name} className={`cell ${cls}`}>{show(l)}</div>)])}</div>
      <p className="soft">Not checked: whether someone already has a logo like these.</p>
      <h2>Change {logo.name}</h2>
      <div className="workbench">
        <div className="logocanvas" style={{ background: c.back }}><Mark shapes={logo.shapes} colours={c} size={270} part={now} onPart={(p) => setPart(p === now ? '' : p)} />{busy === 'part' && <span className="working"><span className="spin" />Drawing it again</span>}</div>
        <form onSubmit={(e) => { e.preventDefault(); void run('part', cairvio.brand.redraw(project.path, logo.name, now, wish)).then((ok) => { if (ok) setWish(''); }); }}>
          <div className="btnrow" role="group" aria-label="What to change"><button type="button" className="button small" aria-pressed={!now} onClick={() => setPart('')}>The whole logo</button>{parts.map((p) => <button type="button" key={p} className="button small" aria-pressed={now === p} onClick={() => setPart(p)}>{p}</button>)}</div>
          <label>{now ? `What should change about “${now}”?` : 'What should change?'}<textarea rows={3} maxLength={1000} value={wish} placeholder={now ? 'Make it a bit thicker' : 'Rounder and friendlier'} onChange={(e) => setWish(e.target.value)} /></label>
          <div className="btnrow"><button className="button main" disabled={!wish.trim() || busy !== null}>Draw it again</button><button type="button" className="button" disabled={!logo.before?.length || busy !== null} onClick={() => void run(null, cairvio.brand.undo(project.path, logo.name))}><Icon name="undo" size={14} />Undo</button></div>
          <div className="btnrow"><button type="button" className="button quiet" onClick={save}>Save as an SVG file</button></div>
        </form>
      </div>
    </>
  );
}

function Words({ b, project, letters, run }: { b: All; project: Project; letters: boolean; run: Run }) {
  return (
    <>
      <h2>What does {b.picked.name ?? project.name} say?</h2>
      <div className="slogans">{b.slogans.map((s) => <button key={s.text} aria-pressed={b.picked.slogan === s.text} onClick={() => void run(null, cairvio.brand.pick(project.path, 'slogan', s.text))}><b style={look(letters)}>{s.text}</b><span className="soft">{s.why}</span></button>)}</div>
      {b.tone.length > 0 && <h2>How it talks</h2>}
      <ul className="tone">{b.tone.map((t) => <li key={t.rule}><h3>{t.rule}</h3>{t.now && <p><span className="soft">In your app now</span><del>{t.now}</del></p>}<p><span className="soft">{t.now ? 'Better' : 'For example'}</span><q>{t.better}</q></p></li>)}</ul>
    </>
  );
}

const SAYS: Record<Found, string> = { taken: 'Taken', near: 'Comes close', none: 'Nothing found', unseen: 'Not checked' };
const money = (v: number) => `$${v.toFixed(2)}`;

function Names({ b, project, busy, run }: { b: All; project: Project; busy: All['busy'] | null; run: Run }) {
  const [about, setAbout] = useState('');
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [looking, setLooking] = useState<string[]>([]);
  const [quiz, setQuiz] = useState(false);
  const [won, setWon] = useState('');
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const check = async (names: string[]) => {
    setLooking((l) => [...l, ...names]);
    // one after another: the App Store refuses many at once
    for (const n of names) {
      if (!here.current) return;
      await run(null, cairvio.brand.check(project.path, n));
      setLooking((l) => { const i = l.indexOf(n); return l.filter((_, j) => j !== i); });
    }
  };
  const fresh = b.names.filter((n) => !n.checked && !looking.includes(n.name));
  // a name that somebody has is no choice anymore
  const left = b.names.filter((n) => !n.checked || verdict(n.checked).found !== 'taken').slice(0, 4);
  if (quiz) return <Quiz all={left.map((n) => n.name)} onStop={() => setQuiz(false)} questions={['A friend tells you about it in a noisy bar. Which can you type afterwards?', 'Which one tells you what it is?', 'Which one would you be proud to say you made?'].map((ask) => ({ ask, show: (k: string) => <b className="word">{k}</b> }))}
    onDone={(votes) => {
      const w = winner(votes), v = w && b.names.find((n) => n.name === w[0])?.checked;
      setQuiz(false);
      if (!w) { setWon('No clear winner: your answers were spread. Compare them below, or try again.'); return; }
      setOpen(w[0]);
      setWon(`${w[0]} won ${w[1]} of your 3 questions. ${!v ? 'It isn’t checked yet, so do that before you choose it.' : verdict(v).found === 'near' ? 'It does come close to something else, so look at that first.' : 'Nothing was found so far, but not every place was checked.'}`);
    }} />;
  return (
    <>
      <div className="lead"><h2>What is it called?</h2>{left.length > 1 && <button className="button main" onClick={() => setQuiz(true)}>Help me choose</button>}</div>
      {won && <p className="notice calm" role="status">{won}</p>}
      <div className="nameforms">
        <form onSubmit={(e) => { e.preventDefault(); const n = typed.trim(); if (!n) return; setTyped(''); setOpen(n); void check([n]); }}><label>Check a name<input value={typed} maxLength={40} placeholder={project.name} onChange={(e) => setTyped(e.target.value)} /></label><button className="button" disabled={!typed.trim()}>Look it up</button></form>
        <form onSubmit={(e) => { e.preventDefault(); void run('names', cairvio.brand.names(project.path, about)); }}><label>Or let an agent think of some<input value={about} maxLength={1000} placeholder="What it is. Leave it empty to read the project." onChange={(e) => setAbout(e.target.value)} /></label><button className="button" disabled={busy !== null}>{busy === 'names' && <span className="spin" />}{busy === 'names' ? 'Thinking' : 'Think of names'}</button></form>
      </div>
      {fresh.length > 0 && <p className="btnrow"><button className="button" disabled={looking.length > 0} onClick={() => void check(fresh.map((n) => n.name))}>Check {fresh.length === 1 ? 'it' : `these ${fresh.length}`}</button><span className="soft">The name goes to the web, app stores and other places to look it up.</span></p>}
      <ul className="namelist">{[...looking.filter((n) => !b.names.some((x) => x.name.toLowerCase() === n.toLowerCase())).map((name): NameIdea => ({ name, why: '', but: '' })), ...b.names].map((n) => {
        const v = n.checked && verdict(n.checked), on = open?.toLowerCase() === n.name.toLowerCase(), wait = looking.includes(n.name);
        return (
          <li key={n.name}>
            <button aria-expanded={on} onClick={() => setOpen(on ? null : n.name)}><b className="word">{n.name}</b><span className="soft">{n.why} {n.but}</span>{b.picked.name === n.name && <span className="tag">Chosen</span>}<span className={`tag ${v ? `is-${v.found}` : ''}`}>{wait ? <><span className="spin" />Looking</> : v ? v.say : 'Not checked'}</span></button>
            {on && !wait && <div className="namemore">
              {n.checked && <Buy n={n} />}
              {n.checked && <ul className="placelist">{n.checked.seen.map((s) => <li key={s.source}><b>{s.source}</b><span className={`tag is-${s.found}`}>{SAYS[s.found]}</span><p className="soft">{s.say} {s.url && <a href={s.url} target="_blank" rel="noreferrer">{s.found === 'unseen' ? 'Look there' : 'See it'}</a>}</p></li>)}</ul>}
              <div className="btnrow"><button className="button" disabled={b.picked.name === n.name || !b.names.includes(n)} onClick={() => void run(null, cairvio.brand.pick(project.path, 'name', n.name))}>{b.picked.name === n.name ? 'Chosen' : 'Choose this name'}</button><button className="button quiet" onClick={() => void check([n.name])}>{n.checked ? 'Look again' : 'Look it up'}</button>{n.checked && <span className="soft">Looked up on {day(n.checked.at)}</span>}</div>
            </div>}
          </li>
        );
      })}</ul>
      <p className="soft">“Nothing found” doesn’t mean you may use it. Before you sell something under a name, have the trademarks searched properly.</p>
    </>
  );
}

function Buy({ n }: { n: NameIdea }) {
  const free = n.checked!.seen.find((s) => s.free)?.free, p = n.checked!.price;
  if (!free) return null;
  return (
    <div className="buy"><p><b>{free} isn’t registered.</b> {p ? `At Porkbun it costs ${p.first === p.after ? `${money(p.first)} a year, also after the first year` : `${money(p.first)} the first year and ${money(p.after)} every year after`}. A sought-after name can cost more, so look at the price there.` : 'Cairvio couldn’t get the price, so look at what it costs after the first year too.'}</p>
      <a className="button main" href={`https://porkbun.com/checkout/search?q=${free}`} target="_blank" rel="noreferrer">Look at Porkbun</a><span className="soft">You buy it there yourself. Cairvio never pays for anything.</span></div>
  );
}
