import { partQuestion } from '../shared/think';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Look } from '../shared/cast';
import { BLOCKS, blocksOf, kindName, STEP_NAMES, stepName, type Block, type BlockKey, type PartNow } from '../shared/partmap';
import { changedBelow, codeMoved, dreamWithCode, leaning, names, PART_STEPS, type Piece } from '../shared/rounds';
import { withPart, without } from '../shared/nextversion';
import type { SessionInfo } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Notes';
import type { CodeFile } from '../shared/partcode';
import { BLOCK_NAMES, BlockBody, blockName, type BlockProps } from './PartBlocks';
import { PartFace, seenOf, StepDot, workOn } from './PartFace';
import type { PartMapNow } from './usePartMap';

const { cairvio } = window;
interface Props { map: PartMapNow; id: string; sessions: SessionInfo[]; look?: Look | null | undefined; onOpen: (key: string) => void; onGone: () => void; onCode: (at: CodeFile) => void; onSession: (id: string) => void; onStarted: (id: string) => void; /** To the ideas board, about this part. */ onThink: (say: string) => void }

/** Everything about one part, in blocks that the person puts where they want. */
export function PartPage({ map, id, sessions, look, onOpen, onGone, onCode, onSession, onStarted, onThink }: Props) {
  const p = map.looked.of.get(id), [more, setMore] = useState<PartNow | null>(null);
  // read again after every change, also one that an agent made
  useEffect(() => { let here = true; cairvio.map.part(map.project!, id).then((n) => { if (here) setMore(n); }, (e) => { if (here) map.setWhy(said(e)); }); return () => { here = false; }; }, [id, p]);
  if (!p) return <div className="scroll"><p className="hollow soft">This part isn’t there anymore.</p></div>;
  if (!more || more.piece.key !== id) return <div className="scroll" />;
  const now = { ...more, piece: p };
  return (
    <div className="scroll"><div className="column partpage">
      <Top map={map} p={p} sessions={sessions} look={look} onOpen={onOpen} onSession={onSession} />
      <Work project={map.project!} p={p} busy={Boolean(workOn(p.key, map.kept, sessions).waits ?? workOn(p.key, map.kept, sessions).runs)} now={now} game={map.game} onStarted={(s) => { void map.keep({ work: { key: p.key, session: s } }).then(() => onStarted(s)); }} />
      {/* above the blocks: under them it moves away each time one of them gets higher */}
      <p className="part-think"><button className="button small" onClick={() => onThink(partQuestion(p.name))}><Icon name="light" size={14} />Brainstorm about this part</button></p>
      <Blocks key={id} map={map} now={now} onOpen={onOpen} onCode={onCode} />
      <p className="away-with"><button className="button quiet small" onClick={() => void map.remove(p).then((ok) => { if (ok) onGone(); })}><Icon name="bin" size={14} />Throw this part away</button></p>
    </div></div>
  );
}

function Top({ map, p, sessions, look, onOpen, onSession }: { map: PartMapNow; p: Piece; sessions: SessionInfo[]; look: Look | null | undefined; onOpen: (key: string) => void; onSession: (id: string) => void }) {
  const up = map.looked.up(p.key), old = changedBelow(map.pieces, p), work = workOn(p.key, map.kept, sessions), [asks, setAsks] = useState(false), [own, setOwn] = useState('');
  const far = leaning(map.pieces, p.key).length, pictured = Boolean(look || seenOf(work.mine)), known = p.step === undefined || (PART_STEPS as readonly string[]).includes(p.step), busy = work.waits ?? work.runs;
  const move = (to: string) => { if (to && to !== p.step) void map.edit(p.key, { step: to, from: p.step }, `“${p.name}” is at “${stepName(to)}” now.`).then((ok) => { if (ok) { setAsks(true); setOwn(''); } }); };
  return (
    <section className={`ptop ${pictured ? '' : 'plain'}`}>
      <PartFace p={p} mine={work.mine} look={look} />
      <div className="pwho">
        <p className="dim">{up.length ? <>Inside {up.map((k, i) => <span key={k}>{i > 0 && ', '}<button className="link" onClick={() => onOpen(k)}>{map.looked.of.get(k)?.name}</button></span>)}</> : kindName(p.kind, map.kinds)}</p>
        <h2>{p.name}</h2>
        {busy && <p className={`pm-busy ${work.waits ? 'amber' : ''}`}>{work.waits ? 'An agent waits for you: ' : 'An agent works on it: '}<button className="link" onClick={() => onSession(busy.id)}>{busy.title}</button></p>}
        {(old.length > 0 || codeMoved(p)) && <div className="pm-again"><p className="amber">{old.length ? `${names(old)}${codeMoved(p) ? ' and its own code' : ''} changed after this was tried.` : 'Its code changed after somebody last looked at it.'} Does it still work?</p><button className="button small" onClick={() => void map.edit(p.key, { still: true }, `“${p.name}” still works.`)}>It still works</button></div>}
        {dreamWithCode(p) && <p className="amber">There is code for this part already. Try it, and say here how far it is.</p>}
        <div className="pm-feels" role="group" aria-label="How far it is">
          {PART_STEPS.map((s) => <button key={s} aria-pressed={p.step === s} onClick={() => move(s)}><StepDot p={{ ...p, step: s }} />{STEP_NAMES[s]}</button>)}
          <form className={known ? '' : 'here'} onSubmit={(e) => { e.preventDefault(); move(own.trim()); }}><input value={own || (known ? '' : p.step)} maxLength={40} placeholder="Or your own words" aria-label="How far it is, in your own words" onFocus={() => { if (!known) setOwn(p.step!); }} onChange={(e) => setOwn(e.target.value.replace(/[:#"'\n]/g, ''))} onBlur={() => setOwn('')} /></form>
        </div>
        {(map.next?.parts.length || map.kept.on.includes('next')) ? <InNext map={map} p={p} /> : null}
        {asks && <WhyNow far={far} onKeep={(why) => { setAsks(false); if (why) void map.edit(p.key, { why }); }} />}
      </div>
    </section>
  );
}

/** In the next version, or not. */
export function InNext({ map, p }: { map: PartMapNow; p: Piece }) {
  const on = Boolean(map.next?.parts.some((x) => x.key === p.key));
  return <button className="button small in-next" aria-pressed={on} onClick={() => void map.choose(on ? without(map.next!, [p.key]) : withPart(map.next, p.key), on ? `“${p.name}” can wait.` : `“${p.name}” is in the next version.`)}>{on ? 'In the next version' : 'Put it in the next version'}</button>;
}

/** Right after it moved. It may stay empty: the date says enough then. */
function WhyNow({ far, onKeep }: { far: number; onKeep: (why: string) => void }) {
  const [why, setWhy] = useState('');
  const send = (e: FormEvent) => { e.preventDefault(); onKeep(why.trim()); };
  return <form className="whynow" onSubmit={send}><label htmlFor="whynow">What changed? You can leave this empty.</label><div><input id="whynow" autoFocus value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} /><button className="button small">{why.trim() ? 'Keep it' : 'Skip'}</button></div>{far > 0 && <p className="dim">{far === 1 ? 'One part leans' : `${far} parts lean`} on it.</p>}</form>;
}

/** Gives the part to an agent: with the words of the person, or for a dream a first version to try. */
function Work({ project, p, now, game, busy: taken, onStarted }: { project: string; p: Piece; /** An agent works on it already. */ busy: boolean; now: PartNow; game: boolean; onStarted: (session: string) => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const words = text.trim(), first = !taken && (!p.step || p.step === 'dream') && !p.real?.files.length, file = `${p.kind === 'character' ? 'characters' : 'world'}/${p.key}.md`;
  const about = [`This is about one part of the project: “${p.name}”. Its page is ${file}. Read that page first, also what it must not become.`, `Say on top of that page, in the yaml behind "code:", which files or folders make this part, with commas between them, so Cairvio can follow them.`, 'Leave the step on that page as it is, because I choose that myself. When you made or learned something about this part, add it there under “Made of”, “Needs”, “Versions” or “Open questions”.'].join(' ');
  const start = async (ask: string, title: string) => {
    setBusy(true); setWhy('');
    try { onStarted(await cairvio.begin({ project, title, text: `${ask}\n\n${about}` })); } catch (e) { setWhy(said(e)); setBusy(false); }
  };
  const rough = `Make a first rough version of “${p.name}” that I can ${game ? 'play' : 'try'}.${now.more.is ? ` ${now.more.is}` : ''} Use only plain ${game ? 'shapes' : 'screens'} and make nothing pretty yet, so we find out if it is ${game ? 'fun' : 'right'} first. Leave the rest as it is, and tell me at the end how I get there.`;
  return (
    <form className="workon" onSubmit={(e) => { e.preventDefault(); if (words) void start(words, `${p.name}: ${words}`.slice(0, 80)); }}>
      <input value={text} maxLength={2000} placeholder={`What should happen with ${p.name}?`} aria-label={`What should happen with ${p.name}?`} onChange={(e) => setText(e.target.value)} />
      {first && !words ? <button type="button" className="button main-one" disabled={busy} title="Your agent makes a plan first" onClick={() => void start(rough, `A rough version of ${p.name}`)}>{busy && <span className="spin" />}Make a rough version</button>
        : <button className="button main-one" disabled={busy || !words}>{busy && <span className="spin" />}Give it to an agent</button>}
      {why && <p className="red" role="alert">{why}</p>}
    </form>
  );
}

/** One place in the two columns, as high as what stands in it, so a short block leaves no hole beside a long one. */
const ROW = 2, BETWEEN = 14;
function Cell({ wide, children }: { wide?: boolean | undefined; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [high, setHigh] = useState(100);
  useLayoutEffect(() => {
    const el = box.current!, measure = () => setHigh(el.offsetHeight), watch = new ResizeObserver(measure);
    measure(); watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return <div className="pm-place" style={{ gridRowEnd: `span ${Math.ceil((high + BETWEEN) / ROW)}`, ...(wide ? { gridColumn: '1 / -1' } : {}) }}><div ref={box}>{children}</div></div>;
}

function Blocks({ map, now, onOpen, onCode }: BlockProps) {
  const key = now.piece.key, all = blocksOf(now.piece, now.more, map.pieces, map.kept.blocks[key]), shown = all.filter((b) => !b.off);
  const [over, setOver] = useState(''), took = useRef('');
  const keep = (blocks: Block[]) => map.keep({ blocks: { [key]: blocks } });
  const swap = (b: string, to: string) => { const from = all.findIndex((x) => x.b === b), at = all.findIndex((x) => x.b === to); if (from < 0 || at < 0 || from === at) return; const l = [...all], [one] = l.splice(from, 1); l.splice(at, 0, one!); void keep(l); };
  const off = (b: Block) => { const was = map.kept.blocks[key] ?? null; void keep(all.map((x) => (x === b ? { ...x, off: true } : x))).then(() => map.tell(`“${blockName(b)}” is off this page. What stands in it is kept.`, () => void map.keep({ blocks: { [key]: was } }))); };
  const wide = (b: Block) => void keep(all.map(({ wide: w, ...x }) => (x.b === b.b ? { ...x, ...(w ? {} : { wide: true as const }) } : { ...x, ...(w ? { wide: true as const } : {}) })));
  return (
    <div className="pm-blocks">
      {shown.map((b, i) => (
        <Cell key={b.b} wide={b.wide}><section className={`pm-block ${over === b.b ? 'over' : ''}`} onDragOver={(e) => { if (took.current && took.current !== b.b) { e.preventDefault(); setOver(b.b); } }} onDrop={(e) => { e.preventDefault(); setOver(''); swap(took.current, b.b); took.current = ''; }}>
          <header draggable onDragStart={(e) => { took.current = b.b; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', blockName(b)); }} onDragEnd={() => { took.current = ''; setOver(''); }}>
            <h2>{blockName(b)}</h2>
            <span className="pm-does">
              <button className="tool" disabled={!i} aria-label={`Move ${blockName(b)} to the front`} title="Move to the front" onClick={() => swap(b.b, shown[i - 1]!.b)}><Icon name="back" size={14} /></button>
              <button className="tool" disabled={i === shown.length - 1} aria-label={`Move ${blockName(b)} to the back`} title="Move to the back" onClick={() => swap(b.b, shown[i + 1]!.b)}><Icon name="next" size={14} /></button>
              <button className="tool" aria-pressed={Boolean(b.wide)} aria-label={`${b.wide ? 'Make it narrow' : 'Make it wide'}: ${blockName(b)}`} title={b.wide ? 'Make it narrow' : 'Make it wide'} onClick={() => wide(b)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={b.wide ? 'M3 12h6M6 9l3 3-3 3M21 12h-6M18 9l-3 3 3 3' : 'M10 12H3M6 9l-3 3 3 3M14 12h7M18 9l3 3-3 3'} /></svg></button>
              <button className="tool" aria-label={`Take ${blockName(b)} off this page`} title="Take it off" onClick={() => off(b)}><Icon name="close" size={14} /></button>
            </span>
          </header>
          <div className="pm-inside"><BlockBody b={b} map={map} now={now} onOpen={onOpen} onCode={onCode} /></div>
        </section></Cell>
      ))}
      <AddBlock all={all} onAdd={(b) => keep([...all.filter((x) => x.b !== b.b), b])} onOwn={async (name) => {
        // the name of one that was taken off brings that one back, with what stands in it
        const same = (h: string) => h.toLowerCase() === name.toLowerCase(), there = now.more.others.find((o) => same(o.head)), off = all.find((b) => b.off && b.b.startsWith('own:') && same(b.b.slice(4)));
        if (!there && !await map.edit(key, { head: name, text: '', was: '' })) return false;
        if (off) await keep([...all.filter((x) => x !== off), { b: `own:${there?.head ?? name}` }]);
        return true;
      }} />
    </div>
  );
}

const SAYS: Record<BlockKey, string> = { is: 'One sentence, and what it must not become', inside: 'Smaller parts and small things', asks: 'What you don’t know yet', needs: 'Pictures, sounds and moves', versions: 'What you compared, and chose', tests: 'What you saw when others tried it', days: 'When it moved, and why', near: 'What it uses, and what uses it', meets: 'What happens when it meets another part', code: 'The files it is made of' };
function AddBlock({ all, onAdd, onOwn }: { all: Block[]; onAdd: (b: Block) => Promise<unknown>; onOwn: (head: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false), [name, setName] = useState('');
  if (!open) return <Cell><button className="pm-block plus" onClick={() => setOpen(true)}><Icon name="plus" size={18} />Add a block</button></Cell>;
  // one that was taken off comes back as it was
  const off = all.filter((b) => b.off && b.b.startsWith('own:')), rest = BLOCKS.filter((k) => !all.some((b) => b.b === k && !b.off));
  const own = (e: FormEvent) => { e.preventDefault(); const head = name.trim(); if (head) void onOwn(head).then((ok) => { if (ok) { setName(''); setOpen(false); } }); };
  return (
    <Cell wide><section className="pm-block pm-adds">
      <header><h2>What do you want to add?</h2><button className="tool" aria-label="Close" onClick={() => setOpen(false)}><Icon name="close" size={14} /></button></header>
      <div className="pm-inside">
        <div className="pm-offers">{rest.map((k) => <button key={k} onClick={() => { setOpen(false); void onAdd({ b: k, ...(k === 'near' || k === 'meets' || k === 'needs' ? { wide: true } : {}) }); }}><strong>{BLOCK_NAMES[k]}</strong><span className="soft">{SAYS[k]}</span></button>)}{off.map((b) => <button key={b.b} onClick={() => { setOpen(false); void onAdd({ b: b.b }); }}><strong>{blockName(b)}</strong><span className="soft">You took it off. What stood in it is still there</span></button>)}</div>
        <form className="addline" onSubmit={own}><input value={name} maxLength={60} placeholder="Or a block with your own name" aria-label="A block with your own name" onChange={(e) => setName(e.target.value)} /><button className="button small" disabled={!name.trim()}>Add it</button></form>
      </div>
    </section></Cell>
  );
}
