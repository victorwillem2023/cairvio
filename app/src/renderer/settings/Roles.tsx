import { useEffect, useRef, useState } from 'react';
import type { Phase, Plans, ReadyLists, Who } from '../../shared/types';
import { NAMES, STEPS } from '../../shared/agents';
import { Icon } from '../Icon';
import { said } from '../Studio';
import { Line } from './rows';

const { cairvio } = window;
const PAID: Record<keyof Plans, { name: string; about?: string }> = {
  claude: { name: 'Claude' }, codex: { name: 'ChatGPT', about: 'Codex works with it.' }, antigravity: { name: 'Google AI', about: 'Antigravity works with it.' }, local: { name: 'A model on this computer', about: 'It costs nothing, and nothing leaves your computer.' },
};
const SIZES: ['no' | 'normal' | 'large', string][] = [['no', 'No'], ['normal', 'Yes'], ['large', 'A large one']];

/** What the lists are, read again when what the person has changes. */
export function useLists(project: string, phase?: Phase, again?: unknown) {
  const [all, setAll] = useState<ReadyLists | null>(null);
  const [plans, setPlans] = useState<Plans>();
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.settings.presets(project, plans, phase).then((a) => { if (here) { setAll(a); setWhy(''); } }, (e: unknown) => { if (here) setWhy(said(e)); });
    return () => { here = false; };
  }, [project, phase, plans, again]);
  // what was just pressed shows at once, and the lists follow
  return { all: all && plans ? { ...all, plans } : all, plans, setPlans, why };
}

/** Said in place of advice, when it would leave out something the person pays for. */
export const Unknown = ({ all }: { all: ReadyLists }) => (all.unknown.length ? <p className="soft">Cairvio doesn’t know the models of {all.unknown.map((s) => PAID[s].name).join(' and ')} yet, so they aren’t in these lists. Its first session tells them.</p> : null);

/** Which subscriptions the person has. */
export const Paid = ({ all, onPlans }: { all: ReadyLists; onPlans: (p: Plans) => void }) => (
  <ul className="lines">{all.here.map((s) => {
    const now = all.plans[s] ?? 'no';
    const pick = (v: (typeof SIZES)[number][0]) => { const { [s]: _was, ...rest } = all.plans; onPlans(v === 'no' ? rest : { ...rest, [s]: v }); };
    return <Line key={s} name={PAID[s].name} about={PAID[s].about}><span className="switch" role="group" aria-label={PAID[s].name}>{SIZES.filter(([v]) => s !== 'local' || v !== 'large').map(([v, name]) => <button key={v} type="button" aria-pressed={now === v} onClick={() => { if (now !== v) pick(v); }}>{name}</button>)}</span></Line>;
  })}</ul>
);

/** The lists to pick from, each with who does what in it. */
export function Lists({ all, picked, onPick, busy = false, keep = false }: { all: ReadyLists; picked: string | undefined; onPick: (id: string) => void; busy?: boolean; /** Keeping the list there is, is a choice too. */ keep?: boolean }) {
  return (
    <div className="ready" role="radiogroup" aria-label="Ready lists">
      {keep && <button type="button" role="radio" aria-checked={picked === 'keep'} onClick={() => onPick('keep')}><strong>Keep what you have</strong><small>The list you use in your other projects.</small></button>}
      {all.list.map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={picked === p.id} disabled={busy} onClick={() => onPick(p.id)}>
          <strong>{p.name}{all.advised?.id === p.id && <span className="own">Fits this project</span>}</strong><small>{p.about}</small>
          <dl>{STEPS.flatMap(([step, name]) => { const s = p.steps.find((x) => x.step === step); return s ? [<div key={step}><dt>{name}</dt><dd>{s.name}{(s.agent === 'pi' || s.agent === 'opencode') && ` in ${NAMES[s.agent].short}`}</dd></div>] : []; })}</dl>
        </button>
      ))}
    </div>
  );
}

/** Fills in the list below it in one press. What the person has is asked once, and stays open to change. */
export function Ready({ project, who, onWho, busy, onBusy }: { project: string; who: Who[]; onWho: (w: Who[]) => void; busy: boolean; onBusy: (b: boolean) => void }) {
  const { all, plans, setPlans, why: cant } = useLists(project, undefined, who);
  const [why, setWhy] = useState('');
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  if (cant) return <p className="notice">{cant}</p>;
  if (!all) return <p className="thinking soft"><span className="spin" />Looking at what fits you</p>;
  const use = async (id: string) => {
    if (busy || id === all.now) return;
    onBusy(true); setWhy('');
    try { const w = await cairvio.settings.usePreset(project, id, plans ?? all.plans); if (here.current) onWho(w); } catch (e) { if (here.current) setWhy(said(e)); }
    onBusy(false);
  };
  return (
    <details className="fill">
      <summary>{all.now ? `Filled in with “${all.list.find((p) => p.id === all.now)!.name}”` : 'Fill it in for me'}<Icon name="down" size={14} /></summary>
      <p className="soft">Which subscriptions do you have?</p>
      <Paid all={all} onPlans={setPlans} />
      {all.advised && <p><span className="soft">For this project I’d take</span> “{all.list.find((p) => p.id === all.advised!.id)?.name}”. <span className="soft">{all.advised.why}</span></p>}
      <Unknown all={all} />
      {all.list.length ? <Lists all={all} picked={all.now} onPick={(id) => void use(id)} busy={busy} /> : <p className="soft">Say what you have, and lists that fit it stand here.</p>}
      {why && <p className="notice" role="alert">{why}</p>}
    </details>
  );
}
