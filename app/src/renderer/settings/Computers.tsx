import { useEffect, useState } from 'react';
import type { EverywhereNow, OnlyHere } from '../../shared/everywhere';
import { Icon } from '../Icon';
import { Connect, Going, left, seenAt, useBringing, useEverywhere, useOnline } from '../Online';
import { Line, Toggle } from './rows';

const { cairvio } = window;

/** What the person's other computers can have: which projects are online, the boards and drawings, and work that isn't finished. */
export function Computers() {
  const way = useBringing(), online = useOnline(way), [now, setNow] = useEverywhere(), [only, setOnly] = useState<OnlyHere[]>([]);
  const look = () => cairvio.everywhere.onlyHere().then(setOnly, () => undefined);
  useEffect(() => { void look(); }, []);
  const does = (what: () => Promise<EverywhereNow>) => void way.run(what).then((n) => { if (n) setNow(n); });
  const signed = online.now?.state === 'in', t = now?.together;
  return (
    <div className="computers">
      <p className="soft">Open Cairvio on another computer, connect GitHub there too, and your projects stand under “Open another project”. Keys, passwords and what you said to your agents stay on the computer where they are.</p>
      <Going way={way} />
      <Connect online={online} busy={way.busy} about="Connect GitHub first" />
      {online.now?.state === 'away' && <p className="notice">GitHub gives no answer now.</p>}
      <ul className="lines">
        <Line name="Keep my boards and drawings together" about={t?.on ? <>{t.busy ? 'Sending and getting now' : t.at ? `Last time: ${seenAt(t.at)}` : 'Not sent yet'}, in {t.repo}</> : 'Ideas boards, drawings, brands, your own looks and the cards on Cairvio’s own board go to one private project on your GitHub. Only you see it, also when the project itself is public.'}>
          {t?.on && <button className="button quiet" disabled={t.busy || way.busy} onClick={() => does(cairvio.everywhere.sync)}>Do it now</button>}
          {(signed || t?.on) && <Toggle label="Keep my boards and drawings together" on={Boolean(t?.on)} onChange={(on) => { if (!way.busy) does(() => cairvio.everywhere.together(on)); }} />}
        </Line>
        {t?.on && t.why && <li className="missing"><span className="amber mark"><Icon name="alert" size={14} />{t.why}</span></li>}
        {t?.stayed.map((s) => <li key={s} className="missing"><span className="amber mark"><Icon name="alert" size={14} />Only on this computer: {s}</span></li>)}
        {t?.clash.map((c) => <Line key={c.path} name={`The cards of ${c.name} changed on two computers`} about="Two new cards can have the same number, so you say which cards count. The others are kept in your private project.">
          <button className="button" disabled={way.busy} onClick={() => does(() => cairvio.everywhere.cards(c.path, true))}>The ones here</button><button className="button" disabled={way.busy} onClick={() => does(() => cairvio.everywhere.cards(c.path, false))}>The other ones</button></Line>)}
      </ul>
      {only.length > 0 && <>
        <h3>Projects that are only on this computer</h3>
        <p className="soft">Your other computers can’t see these. On GitHub they become private. Cairvio looks for keys first, and sends nothing when it finds one.</p>
        <ul className="lines">{only.map((o) => <Line key={o.path} name={o.name} about={`${o.steps} saved ${o.steps === 1 ? 'step' : 'steps'}, none of them online`}>
          <button className="button" disabled={!signed || way.busy} aria-label={`Put ${o.name} on GitHub`} onClick={() => void way.run(() => cairvio.everywhere.put(o.path)).then(look)}>Put it on GitHub</button></Line>)}</ul>
      </>}
      {now && now.here.length > 0 && <>
        <h3>Work that isn’t finished here</h3>
        <p className="soft">To go on with it on another computer, send it along. It stands online beside the real version, so nothing that is live changes.</p>
        <ul className="lines">{now.here.map((w) => <Line key={w.session} name={w.title} about={<>{w.project} · {left(w)}{w.open && !w.sent ? '. This project is public, so everyone can read what you send' : ''}</>}>
          {w.sent ? <span className="green mark"><Icon name="ok" size={14} />Sent along</span> : <button className="button" disabled={way.busy} aria-label={`Send “${w.title}” along`} onClick={() => does(() => cairvio.everywhere.send(w.session))}>Send it along</button>}</Line>)}</ul>
      </>}
    </div>
  );
}
