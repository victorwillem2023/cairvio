import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buildsOn } from '../shared/again';
import { choicesChanged, choseOf, isWeighing } from '../shared/choices';
import { feelSaid } from '../shared/feel';
import { answerOf, firstOf, gameOf, isSkipped, nextQuestion, piecesOf, QUESTIONS, questionsOf, said, UNSURE, type Place } from '../shared/starting';
import { answersChanged, briefChanged } from '../shared/story';
import type { About, Brief, Start } from '../shared/types';
import { engineOf, notStarted } from '../shared/ways';
import { AgainList } from './Again';
import { BriefLines } from './Brief';
import { BigGiven } from './Choices';
import { GivenAnswers } from './GivenAnswers';
import { Icon, type IconName } from './Icon';
import './start-summary.css';

const AT: Record<Place, [x: number, y: number]> = { screens: [10, 34], rules: [262, 34], data: [514, 34], copy: [262, 146], people: [514, 146] };
const [WIDE, TALL] = [196, 58];

/** The parts of an app that isn't there yet. It grows with the answers. */
export function Fits({ s }: { s: Start }) {
  const pieces = piecesOf(s);
  // only what comes in while you look at it lights up
  const known = useRef<Set<string> | null>(null);
  const fresh = pieces.filter((p) => known.current && !known.current.has(`${p.id} ${p.name}`)).map((p) => p.id);
  useEffect(() => { known.current = new Set(pieces.map((p) => `${p.id} ${p.name}`)); });
  const mid = (p: Place): [number, number] => [AT[p][0] + WIDE / 2, AT[p][1] + TALL / 2];
  // the lower row only takes room when there is something in it
  const tall = Math.max(...pieces.map((p) => AT[p.id][1])) + TALL + 22;
  return (
    <svg className="fits" viewBox={`0 ${34 - 22} 720 ${tall - 12}`} role="img" aria-label={pieces.map((p) => `${p.name}: ${p.does}`).join('. ')}>
      <g className="lines">{pieces.flatMap((p) => p.uses.map((u) => {
        const [[x1, y1], [x2, y2]] = [mid(p.id), mid(u)];
        const [from, to] = [x1 + WIDE / 2, x2 - WIDE / 2];
        return <path key={`${p.id} ${u}`} d={x1 === x2 ? `M${x1} ${y1 - TALL / 2}V${y2 + TALL / 2}` : `M${from} ${y1}C${(from + to) / 2} ${y1} ${(from + to) / 2} ${y2} ${to} ${y2}`} />;
      }))}</g>
      {pieces.map((p) => (
        <g key={`${p.id} ${p.name}`} className={fresh.includes(p.id) ? 'fresh' : ''} transform={`translate(${AT[p.id].join(' ')})`}>
          <g><rect width={WIDE} height={TALL} rx="10" /><text x={WIDE / 2} y="25" textAnchor="middle">{p.name}</text><text className="count" x={WIDE / 2} y="43" textAnchor="middle">{p.does}</text></g>
        </g>
      ))}
    </svg>
  );
}

/** One answered setup section in the unified summary card, before rendering its body. */
export interface SummaryItem {
  id: 'answers' | 'brief' | 'again' | 'fits' | 'choices' | 'design';
  icon: IconName;
  label: string;
  summary: string;
  hint: string;
  defaultOpen: boolean;
}

/** An extra row that can slot into the unified setup summary card (such as a tech stack choice). */
export interface SummaryExtra {
  id: string;
  icon: IconName;
  label: string;
  summary: string;
  hint?: string;
  defaultOpen?: boolean;
  body: ReactNode;
}

function answersSummary(s: Start): string {
  const game = gameOf(s);
  const what = game ? 'A game' : s.heard?.mixed ? 'An app with parts of a game in it' : 'An app, not a game';
  const known = !(s.heard?.kind === 'unsure' && !isSkipped(s, 'kind') && !s.answers.kind);
  const lines = [
    ...questionsOf(s).filter((q) => q.id !== 'kind' && s.answers[q.id] !== undefined),
    ...QUESTIONS.filter((q) => isSkipped(s, q.id)),
  ];
  const values = lines.map((q) => {
    if (q.id === 'first' && s.answers.first === UNSURE) return firstOf(s) ?? 'Not sure yet';
    if ((q.id === 'who' || q.id === 'where' || q.id === 'offline') && isSkipped(s, q.id)) {
      return said({ ...s, answers: { [q.id]: answerOf(s, q.id) } }, q.id);
    }
    return said(s, q.id);
  }).filter(Boolean);
  if (values.length) return game || s.answers.kind ? [what, ...values].join(' · ') : values.join(' · ');
  const engineNote = !s.made && engineOf(s) ? notStarted(s) : '';
  return known ? what : engineNote;
}

function againSummary(s: Start): string {
  if (!s.again?.found.length) return '';
  if (!s.again.settled) return s.again.found.length === 1 ? s.again.found[0]!.name : `${s.again.found.length} things from your other projects`;
  const chosen = buildsOn(s);
  return chosen.length ? chosen.map((a) => a.name).join(' · ') : 'Starting without them';
}

function choicesSummary(s: Start): string {
  const w = s.weighed;
  if (!w) return '';
  const given = w.big.filter((b) => b.picked !== undefined);
  if (given.length) return given.map((b) => choseOf(b)).join(' · ');
  if (w.failed) return 'Skipped for now';
  if (!w.big.length) return w.small.length ? `None to choose · ${w.small.length === 1 ? '1 small choice' : `${w.small.length} small choices`}` : 'None needed';
  if (w.small.length) return w.small.length === 1 ? '1 small choice made' : `${w.small.length} small choices made`;
  return choicesChanged(s).length ? 'Open again' : '';
}

/** The answered setup sections for a new project, each with a concise 1-line summary and no empty rows. */
export function summaryItems(s: Start): SummaryItem[] {
  const items: SummaryItem[] = [];
  const asked = nextQuestion(s);
  const answered = answersSummary(s);
  if (answered) {
    items.push({
      id: 'answers', icon: 'talk', label: 'Answers', summary: answered,
      hint: s.path ? 'Kept in your docs' : 'About you and the app',
      defaultOpen: !s.path && Boolean(asked),
    });
  }
  if (s.brief) {
    items.push({
      id: 'brief', icon: 'light', label: 'In short', summary: s.brief.for || s.brief.good || s.brief.not || 'Three lines about your project',
      hint: s.path ? 'Kept in your docs' : 'Press a line that isn’t right',
      defaultOpen: !s.path,
    });
  }
  if (s.again && s.again.found.length > 0) {
    items.push({
      id: 'again', icon: 'collection', label: s.again.settled ? 'Builds on' : 'You already have this', summary: againSummary(s),
      hint: s.path ? 'Kept in your docs' : s.again.settled ? 'From your other projects' : 'Untick what you don’t want here',
      defaultOpen: !s.path && !s.again.settled && !asked,
    });
  }
  const pieces = piecesOf(s);
  if (pieces.length > 0) {
    items.push({
      id: 'fits', icon: 'shape', label: 'How it fits together', summary: pieces.map((p) => p.name).join(' · '),
      hint: s.path ? 'Kept in your docs' : 'Grows with every answer',
      defaultOpen: false,
    });
  }
  const weighed = s.weighed && !isWeighing(s) && !asked ? choicesSummary(s) : '';
  if (weighed) {
    items.push({
      id: 'choices', icon: 'fork', label: 'Big choices', summary: weighed,
      hint: s.path ? 'Kept in your docs' : 'Only what is hard to undo later',
      defaultOpen: false,
    });
  }
  if (s.feel) {
    items.push({
      id: 'design', icon: 'studio', label: 'Design', summary: feelSaid(s.feel),
      hint: s.path ? 'Kept in your docs' : s.feel.ideas ? 'Your design starts from this' : 'Your three looks start from this',
      defaultOpen: false,
    });
  }
  return items;
}

const Changed = ({ list }: { list: { id: string; text: string }[] }) => (list.length ? <ul className="was">{list.map((x) => <li key={x.id}>{x.text}</li>)}</ul> : null);

/** Props for the unified setup summary card shown during new-project planning. */
export interface StartSummaryProps {
  s: Start;
  off: string[];
  onAnswer: (q: About, answer: string | null) => void;
  onBrief: (to: Brief) => Promise<unknown>;
  onOff: (key: string) => void;
  onAgainOpen: () => void;
  onChoice: (choice: string) => void;
  onFeelChange: () => void;
  onSession: (id: string) => void;
  /** Optional extra rows (such as a tech stack advisor row) appended inside the same card. */
  extra?: SummaryExtra[];
}

function bodyFor(id: SummaryItem['id'], p: StartSummaryProps): ReactNode {
  const { s } = p;
  if (id === 'answers') return <><GivenAnswers s={s} onAnswer={p.onAnswer} /><Changed list={answersChanged(s)} /></>;
  if (id === 'brief') return <><BriefLines brief={s.brief!} onChange={s.path || s.doing ? undefined : p.onBrief} /><Changed list={briefChanged(s)} /></>;
  if (id === 'again') return <AgainList s={s} off={p.off} onOff={p.onOff} onOpen={s.path || s.doing ? undefined : p.onAgainOpen} onSession={p.onSession} />;
  if (id === 'fits') return <Fits s={s} />;
  if (id === 'choices') return <BigGiven s={s} onChange={p.onChoice} />;
  return (
    <ul className="given">
      <li>
        <span className="soft">The design you want</span>
        <strong>{feelSaid(s.feel!)}</strong>
        {!s.path && <button className="link" disabled={!!s.doing} aria-label="Change: the design you want" onClick={p.onFeelChange}>Change</button>}
      </li>
    </ul>
  );
}

/** One calm, expandable card grouping every answered setup section of a new project. */
export function StartSummary(props: StartSummaryProps) {
  const { s, extra } = props;
  const made = Boolean(s.path);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  useEffect(() => { setToggled({}); }, [s.id, made]);

  const rows: (SummaryExtra & { defaultOpen: boolean })[] = [
    ...summaryItems(s).map((item) => ({ ...item, body: bodyFor(item.id, props) })),
    ...(extra ?? []).map((item) => ({ ...item, defaultOpen: Boolean(item.defaultOpen) })),
  ];
  if (!rows.length) return null;

  const title = made ? 'Project setup' : 'Your setup so far';
  const side = made ? 'Kept in your docs' : 'Click any row to view or change';
  const toggle = (id: string, was: boolean) => setToggled((all) => ({ ...all, [id]: !was }));

  return (
    <li>
      <span className="sign"><Icon name="read" size={15} /></span>
      <section className="setup-summary" aria-label={title}>
        <h2>{title}<span>{side}</span></h2>
        <div className="setup-card">
          <ul className="setup-rows">
            {rows.map((row) => {
              const open = toggled[row.id] ?? row.defaultOpen;
              return (
                <li key={row.id} className={open ? 'setup-row is-open' : 'setup-row'}>
                  <button type="button" className="setup-toggle" aria-expanded={open} onClick={() => toggle(row.id, open)}>
                    <span className="setup-icon"><Icon name={row.icon} size={14} /></span>
                    <span className="setup-label">{row.label}</span>
                    <span className="soft setup-preview">{open && row.hint ? row.hint : row.summary}</span>
                    <span className={open ? 'setup-chevron flip' : 'setup-chevron'}><Icon name="down" size={14} /></span>
                  </button>
                  {open && <div className="setup-body">{row.body}</div>}
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </li>
  );
}
