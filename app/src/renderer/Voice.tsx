import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Do } from '../shared/spoken';
import { pick, type Next } from '../shared/talking';
import { handsNow } from './hands';
import { Icon } from './Icon';
import { NeedsModel } from './NeedsModel';
import { useHearing, useListening } from './talk';
import { asksSure, CLEAR, useOrders, type Orders, type Shown } from './useOrders';
import { PhoneMic } from './PhoneMic';
import { usePhoneTalk } from './usePhoneTalk';
import './voice.css';

const SAY = ['Circle the …', 'Connect the … with the …', 'Put a note on the … saying …', 'Draw a star on the …', 'Make a part called …', 'Maker, what do you think?', 'Go to the Studio', 'Clear everything', 'Undo that'];

/** Talking to Cairvio itself: it understands by a script, shows what it understood, and one word takes it back. */
export function Voice(own: Omit<Orders, 'off'>) {
  const stop = useRef(() => {}), orders = useOrders({ ...own, off: () => stop.current() }), { shown, helps, setHelps } = orders;
  const hearing = useHearing(), [asksModel, setAsksModel] = useState(false), listening = useListening(orders.hear, orders.onPage), { on, words, loud, why } = listening;
  stop.current = listening.stop;
  const turn = () => { if (on) { listening.stop(); return; } if (hearing?.is !== 'ready') { setAsksModel(!asksModel); return; } setAsksModel(false); orders.setShown(null); void listening.start(); };
  const [code, setCode] = useState(false), far = usePhoneTalk(orders), live = words || far.words;
  const key = useRef(turn);
  key.current = turn;
  useEffect(() => {
    const press = (e: KeyboardEvent) => { if (e.code === 'Space' && e.ctrlKey && e.shiftKey) { e.preventDefault(); key.current(); } };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  return (
    <aside className="voice" aria-label="Talk to Cairvio" data-on={on}>
      {(live || shown || why || asksModel || helps) && <div className="voicesays" role="status">
        {helps && <div className="voicehelp"><header><strong>You can say</strong><button className="tool" aria-label="Close" onClick={() => setHelps(false)}><Icon name="close" size={14} /></button></header><ul>{SAY.map((s) => <li key={s}>{s}</li>)}</ul></div>}
        {asksModel && <NeedsModel onReady={() => setAsksModel(false)} />}
        {why && <p className="red">{why}</p>}
        {live ? <p className="voiceheard now">{live}</p> : shown && <Understood shown={shown} on={on} orders={orders} />}
      </div>}
      <div className="voicerow"><button className="voicebutton phone" data-on={Boolean(far.phone)} aria-label="Use your phone as the microphone" title={far.phone ? `Your ${far.phone} is the microphone` : 'Use your phone as the microphone'} onClick={() => { if (hearing?.is === 'ready') setCode(true); else setAsksModel(!asksModel); }}><Icon name="phone" size={18} /></button>
      <button className="voicebutton" aria-pressed={on} style={{ '--loud': loud } as CSSProperties} onClick={turn} title={on ? 'Stop listening (Ctrl Shift Space)' : 'Talk to Cairvio (Ctrl Shift Space)'}><Icon name="mic" size={18} />{on ? 'Listening' : 'Talk'}</button></div>
      {code && <PhoneMic phone={far.phone} shut={far.shut} onClose={() => setCode(false)} />}
    </aside>
  );
}

/** What was heard, what came of it, and what Cairvio asks back. */
function Understood({ shown, on, orders: { go, scene, nameOf, setHelps } }: { shown: Shown; on: boolean; orders: ReturnType<typeof useOrders> }) {
  const { asks, heard } = shown, answer = (n: Next) => void go(n, heard), no = () => answer({ then: 'let go' }), order = (d: Do) => answer({ then: 'do', all: [d] });
  return (
    <>
      <p className="voiceheard">“{heard}”</p>
      {shown.tone === 'busy' && <p><span className="spin" />On it</p>}
      {shown.says && <p className={shown.tone === 'no' ? 'amber' : ''}>{shown.says}{shown.undo && <button className="link" onClick={() => void go({ then: 'do', all: [{ do: 'undo' }] }, 'Undo')}>Undo</button>}{shown.typed && <button className="link" onClick={() => void go(CLEAR, 'Clear all')}>Clear all</button>}</p>}
      {asks?.ask === 'which' && <><p>{asks.unsure ? 'Did you mean this?' : 'Which one?'}</p><div className="voicepicks">{asks.of.map((n, i) => <button key={n.id} className="button" onClick={() => answer(pick(n.id, scene(), asks))}><b>{i + 1}</b>{n.name}</button>)}<button className="link" onClick={no}>None</button></div></>}
      {asks?.ask === 'more' && <p>{asks.say} <button className="link" onClick={no}>Never mind</button></p>}
      {asks?.ask === 'sure' && <><p>{asksSure(asks.all, nameOf)}</p><div className="voicepicks"><button className="button" onClick={() => answer({ then: 'do', all: asks.all })}>Yes</button><button className="button" onClick={no}>No</button></div>{on && asks.hard && <p className="soft">Or say “Yes, {asks.all.some((d) => d.do === 'drop') ? 'delete' : 'send'} it”.</p>}</>}
      {shown.free && <><p className="soft">I don’t know what to do with that.</p><div className="voicepicks">
        {handsNow()?.can.idea && <button className="button" onClick={() => order({ do: 'idea', text: heard })}>Keep it as an idea</button>}
        <button className="button" onClick={() => order({ do: 'type', text: heard })}>Type it</button>
        <button className="link" onClick={() => setHelps(true)}>What can I say?</button></div></>}
    </>
  );
}
