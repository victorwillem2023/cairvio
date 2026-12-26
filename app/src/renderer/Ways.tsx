import { useEffect, useState } from 'react';
import type { FreeTool, MadeHow, MadeWith, StackPick, StartTool } from '../shared/types';
import { isStackPick, madeForStack, recommendStack } from '../shared/stack-advice';
import { engineOf, GROWS, notStarted, startNamed, WAY_NAME } from '../shared/ways';
import { gameOf, type IdeaNow } from '../shared/starting';
import { Icon } from './Icon';
import { said } from './Studio';
import { StackAdviceCard } from './StackAdvice';
import { StartsIn } from './StartsIn';
import './ways.css';

const { cairvio } = window;

/** What a project can be made with. For Unity and Unreal the person makes the empty project in the program itself. */
export type Picked = Exclude<MadeWith, 'plugin'> | StackPick | 'blender' | 'unity' | 'unreal' | StartTool;
const LIST: [Exclude<Picked, StartTool>, string, string, string][] = [
  ['code', 'Only code', 'Plays in the browser, also on a phone. You steer by talking and pointing.', 'Nothing to install'],
  ['godot', 'Godot', 'A game engine for 2D and 3D. You can move things by hand, and it becomes a Windows game too.', 'Free'],
  ['blender', 'Godot and Blender', 'The same, with 3D models and characters of your own.', 'Two free programs'],
  ['unity', 'Unity', 'For when you know it already, or your team uses it.', 'You install it yourself'],
  ['unreal', 'Unreal', 'For large 3D games that have to look very real. The heaviest one to start with.', 'You install it yourself'],
];
const PROGRAM = { unity: 'Unity', unreal: 'Unreal' };
/** What it becomes now: their pick, what their words name, or a draft from code. Null for an app, where there is nothing to pick. */
export const wayNow = (idea: IdeaNow, pick: Picked | null, starts: StartTool[] = []): Picked | null => pick ?? engineOf(idea)?.key ?? startNamed(idea, starts) ?? (gameOf(idea) ? 'code' : null);
/** What is fixed before starting without asking about adding anything: an explicit choice of code or a built-in code stack. */
export const madeNow = (pick: Picked | null): MadeHow | undefined => (pick === 'code' ? { with: 'code', add: [] } : isStackPick(pick) ? madeForStack(pick) : undefined);

/** Plain-English stack pick under the idea: what Cairvio chose, why, and the way to switch or pick a program they know. */
export function HowItStarts({ idea, starts, pick, onPick }: { idea: IdeaNow; /** What plugins can start a project in. */ starts: StartTool[]; pick: Picked | null; onPick: (p: Picked | null) => void }) {
  const now = wayNow(idea, pick, starts), named = engineOf(idea), { words } = idea, game = gameOf(idea);
  // the picked one goes away with the idea it was picked for
  useEffect(() => { if (!words.trim()) onPick(null); }, [words]);
  const mine = starts.filter((t) => t.kind === (game ? 'game' : 'app') || (typeof now === 'object' && t.name === now?.name));
  const ready = words.trim().split(/\s+/).length >= 2 || Boolean(idea.heard) || Boolean(pick) || Boolean(named);
  if (!ready && !now && !mine.length) return null;
  const tool = typeof now === 'object' ? now : null;
  const made: MadeHow | undefined = tool ? { with: 'plugin', add: [], start: { plugin: tool.name, print: tool.print, title: tool.title, kind: tool.kind, folder: tool.folder, shown: tool.shown } }
    : now === 'godot' || now === 'blender' ? { with: 'godot', add: [] } : now === 'code' ? { with: 'code', add: [] } : isStackPick(now) ? madeForStack(now) : undefined;
  const advice = recommendStack({ ...idea, ...(made ? { made } : {}) }, starts);
  const extraNote = now === 'unity' || now === 'unreal'
    ? `Make an empty project in ${PROGRAM[now]} first, and open its folder here. Cairvio then suggests the plugin that lets your agent work in it.`
    : now === 'blender' ? 'Blender comes along for 3D models. Cairvio asks once before it adds anything.'
      : named && !named.key && !startNamed(idea, starts) ? notStarted(idea) : undefined;
  const gamePicker = game || Boolean(named) ? (
    <ul className="stack-pick">
      {LIST.map(([id, name, what, cost]) => (
        <li key={id}>
          <div><strong>{name}</strong><span className="soft">{what}</span></div>
          <span className="soft cost">{cost}</span>
          <button type="button" className="button small" aria-pressed={id === now} aria-label={`${id === now ? 'Picked' : 'Use this'}: ${name}`} onClick={() => onPick(id)}>{id === now ? 'Picked' : 'Use this'}</button>
        </li>
      ))}
      <StartsIn starts={mine} now={tool} onPick={onPick} />
    </ul>
  ) : undefined;
  return <StackAdviceCard advice={advice} canChange note={extraNote} onChoose={(p) => onPick(p === 'game-code' ? 'code' : p)} extraPicker={gamePicker} />;
}

const TITLE: Record<string, string> = { godot: 'The Godot plugin', blender: 'The Blender plugin' };
/** The one question before anything is added: which programs and plugins, and what they can do. Nothing is fetched before the press. */
export function MayAdd({ busy = false, blender, go, no, onYes, onNo, onBack }: { busy?: boolean; blender: boolean; /** What the yes does, and what a no does instead. */ go: string; no: string; onYes: (m: MadeHow) => Promise<void>; onNo: () => void; onBack: () => void }) {
  const [tools, setTools] = useState<FreeTool[] | null>(null), [why, setWhy] = useState(''), [doing, setDoing] = useState('');
  const [off, setOff] = useState<string[]>(blender ? [] : ['blender']);
  const look = () => cairvio.starting.tools().then((t) => { setTools(t); return t; });
  useEffect(() => { look().catch((e) => setWhy(said(e))); }, []);
  if (!tools) return <section className="may-add">{why ? <><p role="alert">{why}</p><div className="choices"><button className="button" onClick={onNo}>{no}</button></div></> : <p className="thinking soft"><span className="spin" />Looking what is on this computer</p>}</section>;
  const shown = tools.filter((t) => t.name === 'godot' || blender), wants = shown.filter((t) => !off.includes(t.name) && t.added !== 'other');
  // a game in Godot can do without the plugins, and not without Godot itself
  const programs = shown.flatMap((t) => t.needs.filter((n) => !n.here && (t.name === 'godot' ? n.name === 'Godot' : !off.includes(t.name))).map((n) => ({ ...n, tool: t.name })));
  const hand = programs.filter((n) => !n.winget);
  const yes = async () => {
    setWhy('');
    try {
      for (const n of programs) if (n.winget) { setDoing(`Installing ${n.name}. This can take a few minutes`); if (!await cairvio.starting.get(n.tool, n.name)) throw Error(`${n.name} didn’t install. You can get it from its own page and try again.`); }
      const now = programs.length ? await look() : tools;
      if (!now.find((t) => t.name === 'godot')?.needs.find((n) => n.name === 'Godot')?.here) throw Error('Godot isn’t on this computer yet. Get it from its own page and press again.');
      setDoing('Starting');
      await onYes({ with: 'godot', add: wants.map((t) => ({ name: t.name, print: t.print! })) });
    } catch (e) { setWhy(said(e)); void look().catch(() => undefined); }
    setDoing('');
  };
  return (
    <section className="may-add" aria-label="May Cairvio add this?">
      <div><h3>May Cairvio add this?</h3><p className="soft">You are asked once. Nothing is fetched before you press the button.</p></div>
      <ul>
        {programs.map((n) => <li key={n.name}><Icon name="app" size={15} /><div><strong>{n.name}</strong><span className="soft">{n.name === 'Godot' ? 'The program your game is made in. It is needed for this way.' : `A program that ${TITLE[n.tool]!.replace('The ', 'the ')} works with.`}{n.winget ? '' : ' Cairvio can’t install this one for you.'}</span></div><a href={n.web} target="_blank" rel="noreferrer">{n.winget ? 'Free' : 'Get it from its page'}</a></li>)}
        {shown.map((t) => <li key={t.name}><input type="checkbox" id={`add-${t.name}`} checked={wants.includes(t)} disabled={!!doing || busy || t.added === 'other'} onChange={() => setOff((l) => (l.includes(t.name) ? l.filter((x) => x !== t.name) : [...l, t.name]))} /><div><label htmlFor={`add-${t.name}`}><strong>{TITLE[t.name]}</strong><span className="soft">{t.added === 'other' ? 'You have a plugin of your own with this name, so that one stays.' : t.added === 'older' ? `${t.does} You have an earlier one, and this renews it. Another project that uses it asks for your yes again.` : t.does}</span></label>{Boolean(t.reach?.length) && t.added !== 'other' && <details><summary>What it can do on this computer</summary><ul>{t.reach!.map((r) => <li key={r}>{r}</li>)}</ul></details>}</div><span className="soft">{t.added === 'older' ? 'Free, renews yours' : 'Free, only in this project'}</span></li>)}
      </ul>
      {why && <p className="red" role="alert">{why}</p>}
      {doing ? <p className="thinking soft"><span className="spin" />{doing}</p> : <div className="choices">
        <button className="button main" disabled={busy} onClick={() => void yes()}>{hand.length ? 'I have them now, go on' : programs.length || wants.length ? go : 'Go on without plugins'}</button><button className="button" disabled={busy} onClick={onNo}>{no}</button><button className="button quiet" disabled={busy} onClick={onBack}>Back</button>
      </div>}
    </section>
  );
}

/** How far each way carries a game, by how big it gets. */
export function HowFar({ first = 0 }: { first?: number }) {
  const [at, setAt] = useState(first), g = GROWS[at]!;
  return (
    <section className="how-far" aria-label="How big will your game get?">
      <h3>How big will your game get?</h3>
      <div className="switch" role="group" aria-label="Size">{GROWS.map((x, i) => <button key={x.size} aria-pressed={i === at} onClick={() => setAt(i)}>{x.size}</button>)}</div>
      <dl aria-live="polite">{([[WAY_NAME.code, ...g.code], [WAY_NAME.godot, ...g.godot], ['My advice', '', g.advice]] as const).map(([who, short, long]) => <div key={who}><dt>{who}{short && `: ${short.toLowerCase()}`}</dt><dd className="soft">{long}</dd></div>)}</dl>
    </section>
  );
}

/** What a game is made with, on the page of its project, and how far that goes. */
export function MadeLine({ project, onSession }: { project: string; onSession: (id: string) => void }) {
  const [made, setMade] = useState<{ with: string; along: string[] } | null>(null), [open, setOpen] = useState(false), [why, setWhy] = useState('');
  useEffect(() => { let here = true; setMade(null); void cairvio.starting.madeWith(project).then((m) => { if (here) setMade(m); }, () => undefined); return () => { here = false; }; }, [project]);
  if (!made) return null;
  const code = made.with === 'code';
  return (
    <section className="made-line">
      <p><span className="soft">Made with</span> <strong>{[code ? 'code' : made.with, ...made.along].join(' and ')}</strong><button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'How far does this go?'}</button></p>
      {open && <><HowFar first={1} />{code && <p><button className="button small" onClick={() => { setWhy(''); cairvio.spikes.begin(project, 'How does one small piece of this game play when it is made in Godot?').then(onSession, (e) => setWhy(said(e))); }}>Try one piece in Godot</button> <span className="soft">In a copy, so your game stays as it is.</span></p>}{why && <p className="red" role="alert">{why}</p>}</>}
    </section>
  );
}
