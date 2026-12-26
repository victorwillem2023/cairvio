import { useId, useRef, useState } from 'react';
import { ruleSays } from '../shared/allowed';
import { NAMES } from '../shared/agents';
import type { Agent, SessionView, Settings } from '../shared/types';
import { Icon } from './Icon';
import { EXTRA, forceOf, freshEyes, tally } from './settings/changed';

const { cairvio } = window;

/** What is on for this work, where the person types: how free the agent is, what it may always do, what is checked and what waits for them. */
export function HowFree({ session, project, asks, agent, onChecks }: { session: string; project: string; asks: SessionView['asks']; agent: Agent; onChecks: () => void }) {
  const id = useId(), box = useRef<HTMLDivElement>(null);
  const [always, setAlways] = useState<string[]>([]);
  const [rules, setRules] = useState<Settings | null>(null);
  const [why, setWhy] = useState('');
  const look = () => {
    setWhy('');
    cairvio.always.list(session).then(setAlways, () => setAlways([]));
    cairvio.settings.read(project).then(setRules, () => setRules(null));
  };
  const takeBack = (rule: string) => { setWhy(''); cairvio.always.takeBack(session, rule).then(setAlways, (e: unknown) => setWhy((e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''))); };
  const { full } = NAMES[agent], off = asks === 'agent';
  const way = (on: boolean, name: string, about: string, to: boolean, shut = false) => (
    <button type="button" role="radio" aria-checked={on} disabled={shut} onClick={() => { if (!on) void cairvio.asks(to); }}><span className="name">{name}<small className={shut ? 'amber' : ''}>{about}</small></span>{on && <Icon name="ok" size={14} />}</button>
  );
  return (
    <>
      <button type="button" className={`opens quiet how ${off ? 'amber' : ''}`} popoverTarget={id} title="What is on for this work"><span className="name">{asks ? 'Asks first' : 'Auto mode'}</span><Icon name="down" size={14} /></button>
      <div id={id} ref={box} className="menu what-is-on" popover="auto" role="dialog" aria-label="What is on for this work" onToggle={(e) => { if (e.newState === 'open') look(); }}>
        <div data-by-hand role="radiogroup" aria-label="How it works">
          {way(!asks, 'Auto mode', off ? `${full} doesn’t give it to this session now. Another model or a new session may have it.` : 'It works on, and asks only when it isn’t sure', false, off)}
          {way(Boolean(asks), 'Ask before each step', 'For all your work, until you change it', true)}
        </div>
        <section>
          <h3>Never asks for</h3>
          <ul>
            <li><span className="grow">Reading files here{agent === 'claude' && ', and looking things up in Cairvio'}</span></li>
            {always.map((r) => { const { say, code } = ruleSays(r); return <li key={r}><span className="grow" title={r}>{say}{code && <> <code>{code}</code></>}</span><button type="button" className="link" onClick={() => takeBack(r)} aria-label={`Ask again for: ${say} ${code ?? ''}`}>Ask again</button></li>; })}
          </ul>
          {why && <p className="amber" role="status">{why}</p>}
        </section>
        {rules && (
          <section>
            <h3>Checked before it’s done<button type="button" className="link" onClick={() => { box.current?.hidePopover(); onChecks(); }}>Change</button></h3>
            <ul>
              <li><span className="grow">Checks</span><span className="soft">{tally(rules.checks, (c) => forceOf(rules.rules, rules, c))}</span></li>
              <li><span className="grow">{EXTRA.review}</span><span className="soft">{freshEyes(rules)}</span></li>
            </ul>
          </section>
        )}
        <section><h3>Always waits for you</h3><p>A plan it shows you, each time work is saved and each push</p></section>
      </div>
    </>
  );
}
