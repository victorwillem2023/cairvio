import type { Flow, FlowAct, FlowStep, StepId } from '../shared/flow';
import { Icon, type IconName } from './Icon';
import './flowbar.css';

const { cairvio } = window;
const PICTURE: Record<StepId, IconName> = { plan: 'docs', build: 'terminal', checks: 'run', proof: 'point', review: 'search', yes: 'person', pull: 'pull' };
const SAID: Record<FlowStep['state'], string> = { done: 'done', busy: 'busy', stuck: 'waits for you', open: 'not all there yet', later: 'later' };
const TONE = { look: 'alert', good: 'ok', open: 'see', busy: null } as const;

/** Does what a button of the flow says. `show`: opens the place where it stands; `watch`: makes room for the app. */
export function act(session: string, what: FlowAct, { show, watch }: { show: (step: StepId, row?: string) => void; watch: (tests: number[]) => void }) {
  switch (what.do) {
    case 'show': show(what.step, what.row); return;
    case 'try': watch(what.tests); return;
    case 'stop': void cairvio.app.stopTry(); return;
    case 'gap': void cairvio.promiseMissed(session, what.promise); return;
    case 'second': show('review'); void cairvio.second(session); return;
    case 'fix-pull': void cairvio.fixPull(session); return;
    case 'say': void cairvio.say(session, what.text, [], false); return;
    case 'answer': void cairvio.answer(session, what.question, [what.key]);
  }
}

/** The whole way on top, with the step where it stands still and what solves that. */
export function FlowBar({ flow: { steps, stop }, held, at, onStep, onAct }: { flow: Flow; /** Why a try-out didn't start. */ held: string | null; /** The step whose proof is open beside the talk. */ at: StepId | null; onStep: (step: StepId) => void; onAct: (what: FlowAct) => void }) {
  const here = steps.findIndex((s) => s.state !== 'done'), busy = steps.findIndex((s) => s.state === 'busy'), now = busy < 0 ? here : busy;
  return (
    <section className="flowbar" aria-label="How far it is">
      <ol>{steps.map((s, i) => (
        <li key={s.id} className={`${s.state}${here < 0 || i <= here ? ' past' : ''}`} aria-current={i === now ? 'step' : undefined}>
          <button aria-pressed={at === s.id} aria-label={`${s.name}: ${s.part ? `${s.part.done} of ${s.part.of} shown, ` : ''}${SAID[s.state]}`} onClick={() => onStep(s.id)}>
            <i>{s.part && s.state !== 'done' && <Ring {...s.part} />}{s.state === 'busy' ? <span className="spin" /> : s.state === 'done' ? <Icon name="ok" size={16} /> : s.part ? <b>{s.part.done}/{s.part.of}</b> : <Icon name={PICTURE[s.id]} size={15} />}</i>
            <span>{s.name}</span>
          </button>
        </li>
      ))}</ol>
      {stop && (
        <div className={`halt ${stop.tone}`} aria-live="polite">
          <span className="haltsign">{TONE[stop.tone] ? <Icon name={TONE[stop.tone]!} size={17} /> : <span className="spin" />}</span>
          <p><strong>{stop.say}</strong>{(held ?? stop.more) && <small>{held ?? stop.more}</small>}</p>
          {stop.also && <button className="button quiet" onClick={() => onAct(stop.also!.act)}>{stop.also.label}</button>}
          {stop.button && <button className={`button${stop.button.act.do === 'stop' ? '' : ' main'}`} onClick={() => onAct(stop.button!.act)}>{stop.button.label}</button>}
        </div>
      )}
    </section>
  );
}

/** How many of them are there, as a part of a circle. */
function Ring({ done, of }: { done: number; of: number }) {
  return <svg className="ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16.5" /><circle className="there" cx="18" cy="18" r="16.5" pathLength={of} strokeDasharray={`${done} ${of}`} transform="rotate(-90 18 18)" /></svg>;
}
