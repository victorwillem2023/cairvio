import { useState } from 'react';
import type { Drifted, Effect, Neighbour } from '../shared/types';
import { gotWorse, meaning } from '../shared/ending';
import { Icon } from './Icon';

const ROW = 34, TALL = 26, SHOWN = 5;
const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;

interface End { name: string; files: string[]; fresh?: boolean }

/** What uses a part on the left, the part itself, and what it uses on the right. A thicker line means more files. */
export function Web({ left, middle, right = [], labels }: { left: Neighbour[]; middle: string[]; right?: End[]; labels: [left: string, middle: string, right: string] }) {
  const few = (list: End[]): End[] => (list.length > SHOWN ? [...list.slice(0, SHOWN - 1), { name: `${list.length - SHOWN + 1} more parts`, files: list.slice(SHOWN - 1).flatMap((n) => n.files) }] : list);
  const [l, r] = [few(left), few(right)];
  const m: End[] = few(middle.map((name) => ({ name, files: [] })));
  const rows = Math.max(l.length, m.length, r.length, 1);
  const high = 20 + rows * ROW;
  const y = (i: number, of: number) => 20 + ((rows - of) * ROW) / 2 + i * ROW + ROW / 2;
  const centre = y(0, 1);
  // several changed parts stand in one frame, because the lines are about all of them together
  const [from, to] = m.length > 1 ? [238, 450] : [244, 444];
  const line = (x1: number, y1: number, x2: number, y2: number, end: End, key: string) => (
    <path key={key} className={end.fresh ? 'fresh' : ''} d={`M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`} strokeWidth={Math.min(1.2 + Math.sqrt(end.files.length) * 0.8, 6)} />
  );
  const box = (end: End, x: number, w: number, at: number, kind: string) => (
    <g key={`${kind}${end.name}`} className={`${kind}${end.fresh ? ' fresh' : ''}`}>
      <title>{[end.name, ...end.files.slice(0, 12), ...(end.files.length > 12 ? [`and ${end.files.length - 12} more`] : [])].join('\n')}</title>
      <rect x={x} y={at - TALL / 2} width={w} height={TALL} rx="7" />
      <text x={x + 11} y={at + 4}>{short(end.name, end.files.length ? 22 : 25)}</text>
      {end.files.length > 0 && <text className="count" x={x + w - 10} y={at + 4} textAnchor="end">{end.files.length}</text>}
    </g>
  );
  const says = [`${labels[1]}: ${middle.join(', ')}.`, left.length ? `${labels[0]}: ${left.map((n) => `${n.name}, ${files(n.files.length)}`).join('; ')}.` : '', right.length ? `${labels[2]}: ${right.map((n) => n.name).join(', ')}.` : ''].join(' ');
  // without anything on the right the picture is narrower, so its words stay the same size
  const wide = r.length ? 690 : 452;
  return (
    <svg className="web" viewBox={`0 0 ${wide} ${high}`} style={{ maxWidth: wide }} role="img" aria-label={says}>
      {l.length > 0 && <text className="label" x="2" y="11">{labels[0]}</text>}
      <text className="label" x="246" y="11">{labels[1]}</text>
      {r.length > 0 && <text className="label" x="490" y="11">{labels[2]}</text>}
      <g className="lines">
        {l.map((n, i) => line(200, y(i, l.length), from, centre, n, `l${i}`))}
        {r.map((n, i) => line(to, centre, 488, y(i, r.length), n, `r${i}`))}
      </g>
      {m.length > 1 && <rect className="frame" x={from} y={y(0, m.length) - ROW / 2} width={to - from} height={m.length * ROW} rx="10" />}
      {l.map((n, i) => box(n, 0, 200, y(i, l.length), 'near'))}
      {m.map((n, i) => box(n, 244, 200, y(i, m.length), 'here'))}
      {r.map((n, i) => box(n, 488, 200, y(i, r.length), 'near'))}
    </svg>
  );
}

const SAYS = {
  simpler: ['green', 'ok', 'Simpler than before'], tangled: ['amber', 'alert', 'More tangled than before'], mixed: ['amber', 'alert', 'Some simpler, some more tangled'], same: ['dim', 'ok', 'As simple as it was'],
} as const;

/**
 * What the change did to the shape of the code, measured before and after it. When something got worse it says what that means and what can be
 * done; otherwise it is one quiet line. `onSimpler`: has the agent solve it first. `tidied`: that was tried once by itself. `past`: it is
 * committed, so nothing is asked.
 */
export function EffectCard({ effect, onSimpler, tidied = false, past = false }: { effect: Effect; onSimpler?: (() => void) | undefined; tidied?: boolean; past?: boolean }) {
  const [tone, icon, says] = SAYS[effect.result];
  const { usedBy, parts, links, moved } = effect;
  const warns = gotWorse(effect) && !past;
  const [all, setAll] = useState(false);
  const up = moved.filter((m) => m.after > m.before), down = moved.filter((m) => m.after < m.before);
  const fresh = [...new Map(links.map((l) => [l.to, { name: l.to, files: [], fresh: true }])).values()].filter((l) => !parts.includes(l.name));
  const numbers = (list: Effect['moved'], explained: boolean) => list.length > 0 && (
    <ul className="moves">{list.map((m) => (
      <li key={m.what} title={m.where.join('\n')}>
        <span>{m.what}</span><span className="dim">{m.before}</span><Icon name="right" size={14} /><strong className={m.after > m.before ? 'amber' : 'green'}>{m.after}</strong>
        {m.where.length > 0 && <small>{m.where.slice(0, 2).join(', ')}{m.where.length > 2 ? ` and ${m.where.length - 2} more` : ''}</small>}
        {explained && meaning(m.what) && <p className="soft">{meaning(m.what)}</p>}
      </li>
    ))}</ul>
  );
  const picture = <>
    {links.length > 0 && <ul className="moves">{links.slice(0, 6).map((l) => <li key={`${l.from} ${l.to}`}><span>New link</span>{l.from}<Icon name="right" size={14} />{l.to}</li>)}{links.length > 6 && <li className="dim">and {links.length - 6} more new links</li>}</ul>}
    {(usedBy.length > 0 || fresh.length > 0) && <div className="weave"><Web left={usedBy} middle={parts} right={fresh} labels={['Uses what changed', 'What changed', 'New link']} /></div>}
  </>;
  const drawn = links.length > 0 || usedBy.length > 0 || fresh.length > 0;
  if (!warns) return (
    <li className="report">
      <button className="head" aria-expanded={all} onClick={() => setAll(!all)}><span className="name">How your code hangs together</span><span className={`${past ? 'dim' : tone} mark`}><Icon name={icon} size={14} />{says}</span><span className={all ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
      {all && <>{numbers(moved, false)}{picture}</>}
    </li>
  );
  return (
    <li className="report open harder">
      <div className="head"><span className="amber"><Icon name="alert" /></span><span className="name">{down.length ? 'Part of your code got harder to follow' : 'Your code got harder to follow'}</span></div>
      <p className="soft">This is about the code behind your app, not about whether the app works. The next change here can take longer and go wrong sooner.{tidied && ' The agent was already asked once to tidy this work up.'}</p>
      {numbers(up, true)}
      {down.length > 0 && <><p className="soft">This got simpler:</p>{numbers(down, false)}</>}
      <div className="under">
        {onSimpler && <button className="button" onClick={onSimpler}>Make it simpler first</button>}
        {drawn && <button className="button quiet" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Hide what it touches' : 'Show what it touches'}</button>}
        {onSimpler && <span className="soft">Or leave it like this. It doesn’t stop you.</span>}
      </div>
      {all && picture}
    </li>
  );
}

/** The values themselves, the way they look. */
export function Swatches({ values }: { values: Drifted[] }) {
  return (
    <ul className="swatches">{values.slice(0, 8).map((v) => (
      <li key={`${v.kind} ${v.value}`} title={v.file}>
        {v.kind === 'colour' ? <i style={{ backgroundColor: v.value }} /> : v.kind === 'corner radius' ? <i className="corner" style={{ borderTopLeftRadius: Math.min(Number(v.value) || 0, 22) }} /> : v.kind === 'gap' ? <i className="gap" style={{ columnGap: Math.min(Number(v.value) || 0, 20) }}><b /><b /></i> : <i className="size" style={{ fontSize: Math.min(Number(v.value) || 13, 24) }}>Aa</i>}
        <span>{v.value}{v.kind !== 'colour' && ' px'}<small>{v.same ? `Your style calls it ${v.same}` : v.kind[0]!.toUpperCase() + v.kind.slice(1)}</small></span>
      </li>
    ))}{values.length > 8 && <li className="dim">and {values.length - 8} more</li>}</ul>
  );
}

export const Facts = ({ facts }: { facts: string[] }) => <span className="facts">{facts.map((f) => <span className="tag" key={f}>{f}</span>)}</span>;
