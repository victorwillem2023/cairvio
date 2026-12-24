import type { ToolAsk } from '../shared/types';
import { agentSaid } from '../shared/plain';
import { Icon } from './Icon';
import './toolask.css';

/** What the agent misses: what it is for, why now, and what it could do. A yes counts for this project only. */
export const ToolWish = ({ ask }: { ask: ToolAsk }) => (
  <div className="tool-wish">
    <p>{agentSaid(ask.gives)}</p>
    <p className="soft">Why now: {agentSaid(ask.why)}</p>
    {ask.reach.length > 0 && <ul>{ask.reach.map((r) => <li key={r}>{r}</li>)}</ul>}
    {ask.needs.length > 0 && <p className="amber">{ask.needs.join(' and ')} {ask.needs.length > 1 ? 'weren’t' : 'wasn’t'} found on this computer. It can’t do much without.</p>}
    {ask.what === 'have' && (ask.open ? <p className="amber">Everyone can read this project on GitHub, so also this copy. Only say yes when {ask.app} is your own work{ask.licence === '' ? '' : ', or its licence allows it'}.{ask.licence ? ` Its licence: ${ask.licence}.` : ''}</p>
      : ask.licence !== undefined && <p className="soft">{ask.licence ? `${ask.app} has a licence: ${ask.licence}. Your agent looks at what it asks before it uses anything.` : ask.licence === null ? `${ask.app} has a licence of its own. Your agent reads it before it uses anything.` : `${ask.app} has no licence file. That is fine when you made it yourself.`}</p>)}
    <p className="where"><Icon name={ask.what === 'have' ? 'collection' : ask.what === 'code' ? 'run' : 'helper'} size={14} />{ask.what === 'have' ? `Your agent takes a copy to build from. ${ask.app} stays as it is.` : ask.what === 'use' ? 'For this project only' : ask.what === 'code' ? 'A small program, for this project only. You see what it can do before it is used.' : 'Written steps for your agent, for this project only. You see what they are for before they are used.'}</p>
  </div>
);
