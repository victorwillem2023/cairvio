import { useEffect, useRef, useState } from 'react';
import type { LetIn as Now, LetInTo } from '../shared/letin';
import { Icon } from './Icon';
import './letin.css';

const { cairvio } = window;
/** After this long without a phone it is worth saying what it can be. */
const LONG = 25_000;

/** Stands under a code for the phone. It stays empty while the phone can come in, or until that takes long. */
export function LetIn({ to = 'cairvio' }: { to?: LetInTo }) {
  const [now, setNow] = useState<Now | null>(null);
  const [long, setLong] = useState(false);
  const [asks, setAsks] = useState(false);
  /** The waiting for a phone starts anew once it can come in. */
  const [round, setRound] = useState(0);
  const from = useRef(Date.now()), busy = useRef(false), asked = useRef(false);
  useEffect(() => {
    let here = true;
    const look = async () => { if (busy.current) return; busy.current = true; const n = await cairvio.letin.look(to).catch(() => null); busy.current = false; if (!here || !n) return;
      setNow(n);
      // once by itself: who says no is not asked again until they press the button
      if (to === 'cairvio' && !asked.current && n.why === 'missing' && !n.refused && !n.failed) void ask(cairvio.letin.open);
    };
    void look();
    const t = setTimeout(() => { setLong(true); void look(); }, LONG);
    // back from the settings of Windows, or from its own question
    const back = () => void look();
    window.addEventListener('focus', back);
    return () => { here = false; clearTimeout(t); window.removeEventListener('focus', back); };
  }, [to, round]);
  const ask = async (how: () => Promise<Now>) => { asked.current = true; setAsks(true); busy.current = true; try { setNow(await how()); from.current = Date.now(); setLong(false); setRound((r) => r + 1); } catch { /* what stood there still counts */ } finally { busy.current = false; setAsks(false); } };
  if (!now) return null;
  const { why } = now, who = to === 'expo' ? 'Node.js, which runs your app,' : 'Cairvio';
  const settings = (which: 'network' | 'firewall', words: string) => <button className="button small" onClick={() => void cairvio.letin.settings(which)}>{words}</button>;
  if (why === 'blocked') return <div className="letin" role="status" data-by-hand><strong><Icon name="lock" size={14} />A rule in Windows keeps your phone out</strong><p>Its firewall has a rule against {to === 'expo' ? 'Node.js, which runs your app' : 'Cairvio'}. Open the firewall, press “Allow an app through firewall”, and tick “Private” for {to === 'expo' ? 'Node.js' : 'Cairvio'}.</p>{settings('firewall', 'Open the firewall')}</div>;
  if (why === 'missing') return (
    <div className="letin" role="status" data-by-hand>
      <strong><Icon name="lock" size={14} />Windows keeps your phone out</strong>
      {to === 'expo' ? <><p>Its firewall doesn’t let {who} be reached. Allow Node.js there, for private networks only.</p>{settings('firewall', 'Open the firewall')}</>
        : <><p>Say yes when Windows asks, and Cairvio lets it in. Only from your own private network, and it closes again when you’re done here, unless you choose always.</p>
          <button className="button main small" disabled={asks} onClick={() => void ask(cairvio.letin.open)}>{asks && <span className="spin" />}{asks ? 'Windows is asking you' : 'Let my phone in'}</button>
          {!asks && <button className="button small quiet" onClick={() => void ask(() => cairvio.letin.keep(true))}>Always, and don’t ask again</button>}
          <p className="soft">{asks ? 'Don’t see the question? Look in the taskbar.' : now.refused ? 'Windows didn’t get your permission, so nothing changed.' : now.failed ? 'That didn’t work, so nothing changed. You can try once more.' : 'Windows asks for your permission. It calls it Windows PowerShell.'}</p></>}
    </div>
  );
  if (why === 'public') return <div className="letin" role="status" data-by-hand><strong><Icon name="lock" size={14} />Windows treats this network as public</strong><p>So it keeps your phone out, and that is right in a café or a hotel. Is this your own network? Open the settings, press the network you’re on, and choose “Private network”.</p>{settings('network', 'Open the network settings')}</div>;
  if (why === 'shut') return <div className="letin" role="status" data-by-hand><strong><Icon name="lock" size={14} />Windows lets nothing in now</strong><p>Its firewall blocks all incoming connections. Turn that off for private networks.</p>{settings('firewall', 'Open the firewall')}</div>;
  const own = (now.kept || now.passing) && to === 'cairvio' && (
    <div className="letin calm" role="status" data-by-hand>
      <p>{now.kept ? 'Windows always lets your phone reach Cairvio, on your own private network. It gets no answer while no code or phone page is open.' : 'Windows lets your phone in until you’re done here, and asks again next time.'}</p>
      <button className="button small" disabled={asks} onClick={() => void ask(() => cairvio.letin.keep(!now.kept))}>{asks && <span className="spin" />}{asks ? 'Windows is asking you' : now.kept ? 'Ask me each time' : 'Don’t ask again'}</button>
      {asks ? <p className="soft">Don’t see the question? Look in the taskbar.</p> : now.refused ? <p className="soft">Windows didn’t get your permission, so nothing changed.</p> : now.failed ? <p className="soft">That didn’t work. You can try once more.</p> : <p className="soft">{now.kept ? 'Windows asks for your permission to change this, and then again to let your phone in.' : 'Windows asks for your permission once more to change this.'}</p>}
    </div>
  );
  if (!long) return own || null;
  if (now.knocked && now.knocked >= from.current) return <>{own}<div className="letin calm" role="status" data-by-hand><strong>Something did reach this computer</strong><p>So the network works. Scan the code that is here now once more.</p></div></>;
  return (<>
    {own}
    <div className="letin calm" role="status" data-by-hand>
      <strong>No phone came by yet</strong>
      {why === 'other' && <p>{now.name} is the firewall of this computer. Allow {who} there, for your own network.</p>}
      {why === 'managed' && <p>Someone else manages the firewall of this computer. Ask them to let {who} be reached.</p>}
      <p>{why === 'open' ? 'The firewall of Windows lets it through, so look at your phone. ' : ''}Is it on the same Wi-Fi, and not on mobile data or a VPN? Guest Wi-Fi often keeps devices apart.</p>
      <p>A VPN on this computer can keep your phone out too. Pause it and try again.</p>
    </div>
  </>);
}
