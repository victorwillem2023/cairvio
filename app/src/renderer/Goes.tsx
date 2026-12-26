import { useEffect, useState, type ReactNode } from 'react';
import type { Answer, Asking, Block, Project } from '../shared/types';
import { ask as skill } from '../shared/skills';
import { Icon, type IconName } from './Icon';
import { Learned } from './Learned';
import { SafetyActions } from './SafetyActions';
import { SwitchOn } from './SwitchOn';

const { cairvio } = window;
const TABS = [['week', 'This week'], ['learned', 'What it learned'], ['safety', 'Safety']] as const;
type Tab = (typeof TABS)[number][0];
/** What the agent can do with it, one press away. */
const NEXT = { week: ['retro', 'Look back at the week'], safety: ['secops', 'Go through the security report'] } as const;

/** What Cairvio measured about the project, what it learned, and owner-only safety actions. */
export function Goes({ project, onSession, onSwitched, onBack }: { project: Project; onSession: (id: string) => void; onBack: () => void; onSwitched: () => void }) {
  const [tab, setTab] = useState<Tab>('week');
  const next = tab !== 'learned' && project.cairvio ? NEXT[tab] : null;
  return (
    <main className="main settings">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>How it goes</h1>
        {project.cairvio && <div className="switch" role="group" aria-label="How it goes">{TABS.map(([t, label]) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{label}</button>)}</div>}
      </header>
      <div className="scroll"><div className="column wide">
        {!project.cairvio ? <SwitchOn project={project} onDone={onSwitched} /> : tab === 'learned' ? <Learned project={project} onSession={onSession} /> : <Told key={tab} project={project} tab={tab} next={next && <button className="button quiet" onClick={() => void cairvio.begin({ project: project.path, ...skill(next[0]) }).then(onSession)}>{next[1]}</button>} />}
      </div></div>
    </main>
  );
}

const TONES: Record<string, [IconName, string]> = { good: ['ok', 'green'], warn: ['alert', 'amber'], bad: ['close', 'red'] };

function Drawn({ block }: { block: Block }) {
  if (block.kind === 'bars') {
    const most = Math.max(...block.rows.map((r) => r.value), 1);
    return <section><h3>{block.title}</h3><ul className="bars">{block.rows.map((r) => <li key={r.label}><span>{r.label}</span><i><b style={{ width: `${Math.max((r.value / most) * 100, r.value ? 1 : 0)}%` }} /></i><span className="soft">{r.says}</span></li>)}</ul></section>;
  }
  return (
    <section>{block.title && <h3>{block.title}</h3>}
      <ul className="told">{block.rows.map((r, i) => { const t = TONES[r.tone]; return <li key={i}><span className={t?.[1]}>{t ? <Icon name={t[0]} size={14} /> : <span className="dot" />}</span><span className="grow">{r.text}</span>{r.note && <span className="soft">{r.note}</span>}</li>; })}</ul>
    </section>
  );
}

function Told({ project, tab, next }: { project: Project; tab: Asking['tab']; next: ReactNode }) {
  const [all, setAll] = useState<Asking[]>([]);
  const [id, setId] = useState('');
  const [answers, setAnswers] = useState<Record<string, Answer | 'busy' | 'failed'>>({});
  const ask = (what: string) => {
    setAnswers((a) => ({ ...a, [what]: 'busy' }));
    cairvio.settings.ask(project.path, what).then((r) => setAnswers((a) => ({ ...a, [what]: r })), () => setAnswers((a) => ({ ...a, [what]: 'failed' })));
  };
  useEffect(() => {
    let here = true;
    void cairvio.settings.askings().then((l) => { const mine = l.filter((a) => a.tab === tab); if (here && mine[0]) { setAll(mine); setId(mine[0].id); ask(mine[0].id); } });
    return () => { here = false; };
  }, [project.path, tab]);
  const now = all.find((a) => a.id === id);
  const answer = answers[id];
  const groups = [...new Set(all.map((a) => a.group))];
  return (
    <div className="asks">
      <nav aria-label="What Cairvio can tell">
        {groups.map((g) => (
          <section key={g}>{groups.length > 1 && <h2>{g}</h2>}{all.filter((a) => a.group === g).map((a) => <button key={a.id} className="row" aria-current={a.id === id} onClick={() => { setId(a.id); if (!answers[a.id] || answers[a.id] === 'failed') ask(a.id); }}><span className="name">{a.title}</span></button>)}</section>
        ))}
        {next}
      </nav>
      {now && (
        <article aria-live="polite">
          <header><div className="grow"><h2 className="title">{now.title}</h2><p className="soft">{now.about}</p></div><button className="tool" aria-label="Look again" disabled={answer === 'busy'} onClick={() => ask(id)}><Icon name="reload" /></button></header>
          {answer === 'busy' ? <p className="thinking soft"><span className="spin" />Cairvio is looking</p>
            : answer === 'failed' ? <p className="notice">Cairvio couldn’t answer this time. Try it again.</p>
            : answer && <>
              {answer.blocks.map((b, i) => <Drawn key={i} block={b} />)}
              <details className="own-words" open={!answer.blocks.length}><summary>The whole answer</summary><pre>{answer.raw || 'It had nothing to say.'}</pre></details>
            </>}
          {tab === 'safety' && <SafetyActions project={project} id={id} answer={typeof answer === 'object' ? answer : null} checking={answer === 'busy'} onRefresh={() => ask(id)} />}
        </article>
      )}
    </div>
  );
}
