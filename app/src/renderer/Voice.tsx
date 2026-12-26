import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { allTips, tipsNow } from '../shared/spoken-tips';
import type { Named } from '../shared/sounds-like';
import type { Do } from '../shared/spoken';
import { setTo, theBox, useCalled, useTo, useWhere } from './callin';
import { Everywhere } from './Everywhere';
import { handsNow, pageHasRoles, useHandsKey } from './hands';
import type { SessionInfo } from '../shared/types';
import { Icon } from './Icon';
import { Menu } from './Menu';
import { NeedsModel } from './NeedsModel';
import { useLinkedPrograms } from './offers';
import { PhoneMic } from './PhoneMic';
import { Into, Slot, useSlot } from './slots';
import { useHearing, useListening } from './talk';
import type { Shown } from './spoken-answers';
import { useOrders, type Orders } from './useOrders';
import { usePhoneTalk } from './usePhoneTalk';
import { PACES, pacePicked, setPace, type Pace } from './sketch';
import { ON_OFF, useSettings } from './useSettings';
import './voice.css';

const NO_TIPS = 'no-tips';
type Mic = 'pc' | 'phone';

/** Which microphone Talk uses. A phone that comes in is the one, until it leaves or the person picks the other. */
function useMic(orders: ReturnType<typeof useOrders>, near: ReturnType<typeof useListening>) {
  const far = usePhoneTalk(orders), [picked, setPicked] = useState<Mic>('phone'), [says, setSays] = useState(''), was = useRef(far.phone);
  const mic: Mic = far.phone && picked === 'phone' ? 'phone' : 'pc';
  useEffect(() => {
    if (far.phone && !was.current) { setPicked('phone'); setSays(`Your ${far.phone} is the microphone now.`); near.stop(); }
    if (!far.phone && was.current && picked === 'phone') setSays(`Your ${was.current} is gone, so this computer’s microphone is used again.`);
    was.current = far.phone;
  }, [far.phone]);
  // whoever talks into the phone means the phone
  useEffect(() => { if (far.on) { setPicked('phone'); setSays(''); } }, [far.on]);
  useEffect(() => { if (near.on) setSays(''); }, [near.on]);
  useEffect(() => { if (!says) return; const t = setTimeout(() => setSays(''), 6000); return () => clearTimeout(t); }, [says]);
  const pick = (m: Mic) => { if (m === 'pc' && far.on) far.listen(false); if (m === 'phone') near.stop(); setPicked(m); setSays(''); };
  return { far, mic, pick, says, on: mic === 'phone' ? far.on : near.on, words: near.words || far.words };
}

/** Who is called with @ at the start. The longest name that fits: “@Salesperson” is not for “Sales”. */
const calledIn = (text: string, roles: Named[]) => roles.filter((r) => text.toLowerCase().startsWith(`@${r.name.toLowerCase()}`)).sort((a, b) => b.name.length - a.name.length)[0];

/** Talking to Cairvio itself, with one button for all of it: it understands by a script, shows what it understood, and one word takes it back. */
const SOME = 4;
export function Voice({ sessions, onSession, ...own }: Omit<Orders, 'off' | 'settings'> & { sessions: readonly SessionInfo[]; onSession: (id: string) => void }) {
  const [quiet, setQuiet] = useState(() => localStorage.getItem(NO_TIPS) === '1'), tipsOn = (on: boolean) => { if (on) localStorage.removeItem(NO_TIPS); else localStorage.setItem(NO_TIPS, '1'); setQuiet(!on); };
  const settings = useSettings(own.project, { id: 'tips', name: 'Tips', also: ['hints', 'advice'], options: ON_OFF, now: quiet ? 'off' : 'on', set: (to) => { tipsOn(to === 'on'); return to; } }, { id: 'drawing', name: 'Show me the drawing', also: ['drawing speed', 'the pencil', 'drawing'], options: PACES, now: pacePicked(), set: (to) => { setPace(to as Pace); return pacePicked(); } });
  const stop = useRef(() => {}), orders = useOrders({ ...own, settings, off: () => stop.current() }), { shown, helps, setHelps, hear, scene, setShown } = orders;
  const hearing = useHearing(), [asksModel, setAsksModel] = useState(false), near = useListening((t) => hear(t, true), orders.onPage), talk = useMic(orders, near), { far, mic, on } = talk, to = useTo(), bar = useSlot('bar');
  const [code, setCode] = useState(false), [text, setText] = useState(''), field = useRef<HTMLInputElement>(null);
  useWhere(); useHandsKey(); useLinkedPrograms(on, own.project.path);
  stop.current = () => { if (far.on) far.listen(false); near.stop(); };
  const ready = () => { if (hearing?.is === 'ready') { setAsksModel(false); return true; } setAsksModel(!asksModel); return false; };
  const turn = () => {
    if (on) { stop.current(); return; }
    if (!ready()) return;
    if (!shown?.asks) setShown(null);
    if (mic === 'phone') far.listen(true); else void near.start();
  };
  const key = useRef(turn);
  key.current = turn;
  useEffect(() => {
    const press = (e: KeyboardEvent) => { if (e.code === 'Space' && e.ctrlKey) { e.preventDefault(); key.current(); } };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
  // another page has another board
  useEffect(() => { if (!document.activeElement?.closest('.composer')) setTo('board'); }, [bar]);
  const roles = handsNow()?.roles ?? [], can = (d: Do['do']) => Boolean(handsNow()?.can[d]);
  useCalled((id) => { const r = roles.find((x) => x.id === id); if (!r) return; setTo('board'); setText((was) => { const old = calledIn(was, roles); return `@${r.name} ${(old ? was.slice(old.name.length + 1) : was).trimStart()}`; }); setTimeout(() => field.current?.focus(), 0); });
  const called = calledIn(text, roles), prompt = to === 'prompt';
  const where = called ? `To the ${called.name.toLowerCase()}` : prompt ? 'To your prompt' : 'To the board';
  const send = () => { const t = text.trim(); if (!t) return; setText(''); setHelps(false); hear(called ? `${called.name}, ${t.slice(called.name.length + 1).trim()}` : t); };
  const now = scene(), tip = quiet || prompt || shown?.asks ? '' : tipsNow(now, can)[0];
  const [from, setFrom] = useState(0);
  const tryIt = (t: string) => { if (!t.endsWith('…')) { hear(t); return; } setText(t.slice(0, -1)); field.current?.focus(); };

  const button = <span className="talkone">
    <button type="button" className="talkbutton" aria-pressed={on} style={{ '--loud': mic === 'pc' ? near.loud : on ? .4 : 0 } as CSSProperties} onClick={turn} title={`${on ? 'Stop listening' : 'Talk to Cairvio. This is a try-out: it doesn’t understand everything yet'} (Ctrl Space)`}><Icon name={mic === 'phone' ? 'phone' : 'mic'} size={18} />{on ? 'Listening' : 'Talk'}</button>
    <Menu label="Which microphone" className="mics" value={mic} items={[{ value: 'pc', label: 'This computer', mark: <Icon name="mic" size={16} /> }, far.phone ? { value: 'phone', label: `Your ${far.phone}`, mark: <Icon name="phone" size={16} /> } : { value: 'code', label: 'Your phone', hint: 'Scan a code, and talk into your phone', mark: <Icon name="phone" size={16} />, act: true }, ...(far.phone ? [{ value: 'code', label: 'Another phone, or disconnect', act: true, apart: true }] : [])]} onPick={(v) => { if (v === 'code') { if (ready()) setCode(true); } else talk.pick(v as Mic); }}><Icon name="down" size={14} /></Menu>
  </span>;
  const live = talk.words, still = on && !live && !shown, /** When it was understood, it was loud enough. */ faint = near.faint && mic === 'pc' && !live && (!shown || shown.tone === 'no');
  /** A few ideas at a time, so the page stays in sight. */
  const tips = helps ? allTips(now, can) : [], some = tips.slice(from, from + SOME);
  // the two boxes of ideas never lie over the page together
  useEffect(() => { document.documentElement.classList.toggle('voice-helps', helps); return () => document.documentElement.classList.remove('voice-helps'); }, [helps]);
  /** Everything Cairvio says back. It stands above the bar, where it covers nothing. */
  const says = (live || shown || near.why || asksModel || helps || talk.says || still || faint) && <>
    {helps && <div className="voicehelp"><strong>You could say</strong>{some.map((t) => <button key={t} className="button small quiet" title={t.endsWith('…') ? 'Puts it in the field, so you can finish it' : 'Does it now'} onClick={() => tryIt(t)}>{t}</button>)}{tips.length > SOME && <button className="link" onClick={() => setFrom(from + SOME >= tips.length ? 0 : from + SOME)}>Other ideas</button>}{quiet && <button className="link" onClick={() => tipsOn(true)}>Show tips again</button>}<button className="tool" aria-label="Close" onClick={() => setHelps(false)}><Icon name="close" size={14} /></button></div>}
    {asksModel && <NeedsModel onReady={() => setAsksModel(false)} />}
    {near.why && <p className="red">{near.why}</p>}
    {talk.says && <p className="soft">{talk.says}</p>}
    {faint && <p className="amber">You’re hard to hear. Come closer to the microphone, or use your phone as one.{!far.phone && <button className="link" onClick={() => { if (ready()) setCode(true); }}>Use my phone</button>}</p>}
    {live ? <p className="voiceheard now"><span className="soft">I hear</span>“{live}”</p> : shown ? <Understood shown={shown} orders={orders} /> : still && <p className="soft">{mic === 'phone' ? 'Your phone is listening. Pause, and it’s done.' : 'I’m listening. Pause, and it’s done.'}</p>}
  </>;
  return (
    <aside className="voice" aria-label="Talk to Cairvio">
      {!bar && says && <div className="voicesays" role="status">{says}</div>}
      {!bar && <div className="voicerow">{theBox() && prompt && <span className="talkto">To your message</span>}{button}</div>}
      <Into name="bar">
        {bar && says && <div className="barsays" role="status">{says}</div>}
        <div className="barline"><Slot name="line" />{tip && !says && <p className="trysay">Try <button onClick={() => tryIt(tip)}>“{tip}”</button><button type="button" className="tool" aria-label="Hide tips" title="Hide tips. Say “Turn on tips” to get them back" onClick={() => tipsOn(false)}><Icon name="close" size={12} /></button></p>}<small className="whoreads" title={orders.claude ? 'This computer turns your voice into words. Those words, and the names on this page, go to Claude with your own sign-in. It uses a little of your plan each time. Your voice itself stays on this computer.' : 'Practice has no Claude, so only short, simple orders work here.'}>{orders.claude ? 'Talking is a try-out. Claude reads what you say here' : 'Talking is a try-out. Practice, without Claude'}</small></div>
        <form className="talkbar" onSubmit={(e) => { e.preventDefault(); send(); }}>
          {button}
          <input ref={field} value={text} aria-label="Say or type what you want" placeholder={prompt ? 'Say or type more for your prompt' : 'Say or type what you want'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && text) { e.stopPropagation(); setText(''); } }} />
          <button type="button" className={`talkto ${prompt ? 'prompt' : ''}`} title={prompt ? 'Your words go into the prompt above. Press to talk to the board' : 'Cairvio does what you say. Press to write a prompt instead'} onClick={() => { if (!called) setTo(prompt ? 'board' : 'prompt'); }}>{where}</button>
          <Slot name="tools" className="bartools" />
          <button className="round" disabled={!text.trim()} aria-label="Do it" title="Do it"><Icon name="up" /></button>
        </form>
      </Into>
      {own.project.path && <Everywhere project={own.project.path} sessions={sessions} page={pageHasRoles()} onSession={onSession} onMap={() => own.onPlace('project')} />}
      {code && <PhoneMic phone={far.phone} shut={far.shut} onClose={() => setCode(false)} />}
    </aside>
  );
}

/** What was heard, what came of it, and what Cairvio asks back. */
function Understood({ shown, orders: { go, setHelps, choices, question } }: { shown: Shown; orders: ReturnType<typeof useOrders> }) {
  const { asks, heard } = shown, all = choices(shown), rows = Boolean(asks);
  return (
    <>
      <p className="voicegot"><span className="voiceheard" title={heard}>“{heard}”</span>{shown.tone === 'busy' && <><span className="spin" />One moment</>}
        {shown.says && <span className={shown.tone === 'no' ? 'amber' : ''}>{shown.says}</span>}{shown.left && <span className="amber">{shown.left}</span>}{(shown.says || shown.left) && !rows && all.map((c) => <button key={c.id} className="link" onClick={() => void go(c.to, c.id === 'clear' ? 'Clear all' : c.label)}>{c.label}</button>)}</p>
      {shown.alone && <p className="soft">{shown.alone.replace(/[.!]*$/, '.')} Until Claude reads along again, only short, simple orders work.</p>}
      {asks && <><div className="voicepicks"><span>{question(shown)}</span>{all.map((c, i) => <button key={c.id} className={c.id === 'no' ? 'link' : `button ${c.main ? 'main-one' : ''}`} onClick={() => void go(c.to, heard)}>{asks.ask === 'which' && c.id.startsWith('pick') && <b>{i + 1}</b>}{c.label}</button>)}{asks.ask === 'free' && <button className="link" onClick={() => setHelps(true)}>What can I say?</button>}</div>
        {asks.ask === 'sure' && asks.hard && <p className="soft">Or say “Yes, {asks.all.some((d) => d.do === 'drop') ? 'remove' : asks.all.some((d) => d.do === 'send') ? 'send' : 'do'} it”.</p>}</>}
    </>
  );
}
