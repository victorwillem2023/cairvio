import { useEffect, useState } from 'react';
import type { Agent, Agents, Local } from '../../shared/types';
import { AGENTS, NAMES } from '../../shared/agents';
import { Icon } from '../Icon';
import { Menu } from '../Menu';
import { said } from '../Studio';
import { Line } from './rows';

const { cairvio } = window;
const stateOf = (m: Local) => (m.busy || m.state === 'loading' ? `Loading${m.percent === undefined ? '' : `, ${Math.round(m.percent)}%`}`
  : { off: 'Off', ready: 'On', idle: 'On. It loads when it is asked something.', other: 'Something answers there, but Cairvio can’t tell how it is doing.', loading: 'Loading' }[m.state]);

/** The models that run on this computer: how they are doing, turning one on, and giving new work to it. */
export function OnThisComputer({ agents, onAgents }: { agents: Agents; onAgents: (a: Agents) => void }) {
  const [list, setList] = useState<Local[]>([]);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [why, setWhy] = useState('');
  const loading = list.some((m) => m.busy || m.state === 'loading');
  useEffect(() => {
    let here = true;
    const look = () => void cairvio.local.list().then((l) => { if (here) setList(l); }, () => undefined);
    look();
    // a big model takes a minute or two, and it can also be turned on or off outside this window
    const timer = setInterval(look, loading ? 1500 : 10_000);
    return () => { here = false; clearInterval(timer); };
  }, [loading]);
  if (!list.length) return null;
  const go = (run: Promise<Local[]>) => { setWhy(''); run.then(setList, (e) => setWhy(said(e))); };
  const use = async (agent: Agent, model: string) => { setWhy(''); try { await cairvio.pickAgent(agent); onAgents(await cairvio.wantModel(agent, model)); } catch (e) { setWhy(said(e)); } };
  return (
    <section>
      <header><h2>On this computer</h2></header>
      <ul className="lines">
        {list.map((m) => {
          const start = picked[m.url] ?? m.start ?? m.starts[0]?.id ?? '';
          const off = m.state === 'off' && !m.busy;
          return [
            <Line key={m.url + m.id} name={m.name} about={<>{stateOf(m)}{m.note && <> · {m.note}</>}{off && !m.starts.length && ' Start it yourself: Cairvio didn’t find Basalt with settings for it.'}</>}>
              {off && m.starts.length > 1 && <Menu label={`Settings to start ${m.name} with`} items={m.starts.map((s) => ({ value: s.id, label: s.name }))} value={start} onPick={(v) => setPicked({ ...picked, [m.url]: v })} className="boxed" />}
              {off && m.starts.length > 0 && <button className="button" onClick={() => go(cairvio.local.start(m.url, start))}>Turn on</button>}
              {m.busy && <span className="spin" />}
              {m.mine && <button className="button quiet" onClick={() => go(cairvio.local.stop(m.url))}>Turn off</button>}
            </Line>,
            ...AGENTS.flatMap((a) => {
              const ref = m.refs[a];
              if (!ref || !agents.here.includes(a)) return [];
              const on = agents.pick === a && agents.wants[a] === ref;
              return [<Line key={`${m.url}${m.id}${a}`} name={<span className="soft">{m.name} in {NAMES[a].full}</span>} about={on ? undefined : `Then new work goes here, and your open ${NAMES[a].short} sessions too.`}>{on ? <span className="green mark"><Icon name="ok" size={14} />In use</span> : <button className="button quiet" onClick={() => void use(a, ref)}>Use this</button>}</Line>];
            }),
            m.why && <li key={`${m.url} why`} className="missing"><span className="amber mark"><Icon name="alert" size={14} />{m.why}</span></li>,
          ];
        })}
      </ul>
      {why && <p className="notice" role="alert">{why}</p>}
    </section>
  );
}
