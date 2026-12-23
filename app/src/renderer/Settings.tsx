import { useEffect, useState, type ReactNode } from 'react';
import type { Agent, Agents, Answer, Asking, Block, Command, Force, Phase, Project, Rules, Settings as Read, Size, Who } from '../shared/types';
import { NAMES } from '../shared/agents';
import { ALWAYS, CHECKS, GROUPS, type Group } from '../shared/checks';
import { Icon, type IconName } from './Icon';
import { Learned } from './Learned';
import { SwitchOn } from './SwitchOn';

const { cairvio } = window;
const TABS = [['gate', 'The gate'], ['work', 'How you work'], ['project', 'Your project'], ['learned', 'What it learned'], ['help', 'Help']] as const;
type Tab = (typeof TABS)[number][0];

const PHASES: [Phase, string, string][] = [
  ['prototype', 'Prototype', 'Only you use it. Move fast.'],
  ['pilot', 'Pilot', 'A few people use it.'],
  ['production', 'Production', 'People rely on it, or pay for it.'],
];
const FORCES: [Force, string][] = [['fail', 'Stops'], ['advise', 'Warns'], ['off', 'Off']];
const nameOfPhase = (p: Phase) => PHASES.find(([x]) => x === p)![1];

/** What counts for a check: the person's own choice, or else what the phase says. */
const forceOf = (rules: Rules, s: Read, check: string, phase: Phase = rules.phase ?? 'production'): Force => rules.checks?.[check] ?? s.presets[phase].checks[check] ?? 'fail';

export function Settings({ project, onSession, onSwitched }: { project: Project; onSession: (id: string) => void; onSwitched: () => void }) {
  const [tab, setTab] = useState<Tab>('gate');
  const [read, setRead] = useState<Read | null>();
  const [rules, setRules] = useState<Rules>({});
  const [why, setWhy] = useState('');
  const [saving, setSaving] = useState(false);
  const take = (s: Read | null) => { setRead(s); setRules(s?.rules ?? {}); };
  useEffect(() => {
    let here = true;
    cairvio.settings.read(project.path).then((s) => { if (here) take(s); }, (e: Error) => { if (here) { setRead(null); setWhy(e.message); } });
    return () => { here = false; };
  }, [project.path]);

  const changed = read ? differences(read, rules) : [];
  const save = async () => {
    if (!read) return;
    setSaving(true);
    setWhy('');
    // what the person changes while it saves is not saved yet, and stays on the page
    try { const s = await cairvio.settings.save(project.path, rules, read.stamp); setRead(s); setRules((now) => (now === rules ? s.rules : now)); } catch (e) { setWhy(said(e)); }
    setSaving(false);
  };
  const edit = { project, read: read as Read, rules, onRules: setRules };
  return (
    <main className="main settings">
      <header className="top"><h1 className="grow">Settings</h1>
        <div className="switch" role="group" aria-label="Settings">{TABS.map(([t, label]) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{label}</button>)}</div>
      </header>
      <div className="scroll"><div className="column wide">
        {tab === 'help' ? <Help project={project} onSession={onSession} />
          : read === undefined ? null
          : read === null ? (why ? <p className="notice">{why}</p> : <SwitchOn project={project} onDone={onSwitched} />)
          : tab === 'project' ? <Ask project={project} />
          : tab === 'learned' ? <Learned project={project} onSession={onSession} />
          : <>{read.why && <p className="notice">{read.why}</p>}{tab === 'gate' ? <Gate {...edit} /> : <Work {...edit} onSession={onSession} />}</>}
      </div></div>
      {changed.length > 0 && (tab === 'gate' || tab === 'work') && (
        <footer className="dock"><div className="column save">
          <div className="grow"><strong>{changed.slice(0, 3).join(', ')}{changed.length > 3 && ` and ${changed.length - 3} more`}</strong><p className={why ? 'red' : 'soft'}>{why || `Saving makes one commit in ${project.name}, with only these rules. Nothing is pushed. Sessions you start after that follow them.`}</p></div>
          <button className="button" disabled={saving} onClick={() => { setRules(read!.rules); setWhy(''); }}>Put back</button>
          <button className="button main" disabled={saving || Boolean(read?.why)} onClick={() => void save()}>{saving && <span className="spin" />}Save and commit</button>
        </div></footer>
      )}
    </main>
  );
}

const said = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');

/** What saving would change, in words. */
function differences(read: Read, now: Rules): string[] {
  const was = read.rules;
  const out: string[] = [];
  if ((was.phase ?? 'production') !== (now.phase ?? 'production')) out.push(`${nameOfPhase(now.phase ?? 'production')} phase`);
  for (const c of new Set([...Object.keys(was.checks ?? {}), ...Object.keys(now.checks ?? {})])) {
    if (was.checks?.[c] !== now.checks?.[c]) out.push(`${CHECKS[c]?.label ?? c}: ${FORCES.find(([f]) => f === forceOf(now, read, c))![1].toLowerCase()}`);
  }
  for (const k of new Set([...Object.keys(was.process ?? {}), ...Object.keys(now.process ?? {})])) if (was.process?.[k] !== now.process?.[k]) out.push(EXTRA[k] ?? k);
  if (was.replies !== now.replies) out.push('How it talks to you');
  if (was.reach !== now.reach || was.cache !== now.cache) out.push('Which tests run');
  return out;
}

interface Edit { project: Project; read: Read; rules: Rules; onRules: (r: Rules) => void }
/** Leaves out what is empty or as the phase says, so the file holds only what the person chose. */
const withKey = <T extends string>(all: Record<string, T> | undefined, key: string, value: T | undefined) => {
  const { [key]: _was, ...rest } = all ?? {};
  return (value === undefined ? rest : { ...rest, [key]: value }) as Record<string, T>;
};

function Gate({ project, read, rules, onRules }: Edit) {
  const phase = rules.phase ?? 'production';
  const later = PHASES.findIndex(([p]) => p === phase) > PHASES.findIndex(([p]) => p === (read.rules.phase ?? 'production'));
  const [missing, setMissing] = useState<{ phase: Phase; what: string[] | null } | null>(null);
  useEffect(() => {
    if (!later) return;
    let here = true;
    cairvio.settings.before(project.path, phase).then((what) => { if (here) setMissing({ phase, what }); }, () => { if (here) setMissing({ phase, what: null }); });
    return () => { here = false; };
  }, [project.path, phase, later]);
  const choose = (check: string, force: Force) => onRules({ ...rules, checks: withKey(rules.checks, check, force === (read.presets[phase].checks[check] ?? 'fail') ? undefined : force) });
  const groups = Object.keys(GROUPS) as Group[];
  const inGroup = (g: Group) => read.checks.filter((c) => (CHECKS[c]?.group ?? 'tidy') === g);
  return (
    <>
      <ol className="phases">
        {PHASES.map(([p, name, about]) => {
          const count = (f: Force) => read.checks.filter((c) => forceOf(rules, read, c, p) === f).length;
          return (
            <li key={p}><button aria-pressed={p === phase} onClick={() => onRules({ ...rules, phase: p })}>
              <strong>{name}</strong><span className="soft">{about}</span>
              <i className="mix" aria-hidden="true">{FORCES.map(([f]) => <b key={f} className={f} style={{ flexGrow: count(f) }} />)}</i>
              <span className="soft">{[`${count('fail')} stop you`, count('advise') && `${count('advise')} warn`, count('off') && `${count('off')} off`].filter(Boolean).join(', ')}</span>
            </button></li>
          );
        })}
      </ol>
      {later && missing?.phase === phase && (
        <section className="missing">
          {!missing.what ? <span className="amber mark"><Icon name="alert" size={14} />Cairvio couldn’t say what is still missing for {nameOfPhase(phase)}</span> : missing.what.length ? <><strong>Still missing before {nameOfPhase(phase)}</strong><ul>{missing.what.map((m) => <li key={m}><span className="amber"><Icon name="alert" size={14} /></span>{m}</li>)}</ul></> : <span className="green mark"><Icon name="ok" size={14} />Nothing is missing for {nameOfPhase(phase)}</span>}
        </section>
      )}
      <div className="gates">
        {groups.map((g) => {
          const all = inGroup(g);
          const first = all.filter((c) => CHECKS[c]?.key || !CHECKS[c] || read.rules.checks?.[c]);
          const rest = all.filter((c) => !first.includes(c));
          const row = (c: string) => <Row key={c} check={c} force={forceOf(rules, read, c)} own={rules.checks?.[c] !== undefined} known={read.known[c]} onForce={(f) => choose(c, f)} />;
          return (
            <section key={g}>
              <h2>{GROUPS[g]}</h2>
              <ul>{first.map(row)}</ul>
              {rest.length > 0 && <details className="more"><summary>{rest.length} more</summary><ul>{rest.map(row)}</ul></details>}
            </section>
          );
        })}
      </div>
      <section className="always">
        <h2><Icon name="lock" />Always on</h2>
        <p className="soft">Nobody can loosen these. Your yes on the plan, the commit and the push is one of them.</p>
        <ul className="facts">{read.always.map((a) => <li className="tag" key={a}>{ALWAYS[a] ?? a}</li>)}</ul>
      </section>
    </>
  );
}

function Row({ check, force, own, known, onForce }: { check: string; force: Force; own: boolean; known: number | undefined; onForce: (f: Force) => void }) {
  const words = CHECKS[check];
  const name = words?.label ?? check;
  return (
    <li className="check">
      <span className={`light ${force}`} aria-hidden="true" />
      <span className="grow">{name}{own && <span className="own">your choice</span>}<small>{words?.catches ?? 'A check of this project itself'}{known ? <span title="These were there already. Only new ones count."> · {known} known</span> : null}</small></span>
      <span className="switch force" role="group" aria-label={name}>{FORCES.map(([f, label]) => <button key={f} className={f} aria-pressed={f === force} onClick={() => onForce(f)}>{label}</button>)}</span>
    </li>
  );
}

const SIZE: Record<Size, string> = { always: 'For every card', small: 'From small cards', medium: 'From medium cards', large: 'For large cards', never: 'Never' };
/** The extra steps, as they are called on this page. */
const EXTRA: Record<string, string> = { pitch: 'Is it worth it?', spec: 'Written plan', designs: 'Two designs side by side', uiBoard: 'Screen drawn first', review: 'Fresh eyes', reviewAt: 'Fresh eyes on big changes', upkeep: 'Docs in the same change' };
const BIG = ['400 lines or 15 files', '800 lines or 25 files', '1500 lines or 50 files', 'never'];

function Pick({ label, value, normal, options, onPick }: { label: string; value: string | undefined; normal: string; options: [string, string][]; onPick: (v: string | undefined) => void }) {
  return (
    <label className="pick"><span>{label}</span>
      <select className={value === undefined ? '' : 'mine'} value={value ?? ''} onChange={(e) => onPick(e.target.value || undefined)}>
        <option value="">{normal}</option>
        {options.filter(([v, l]) => l !== normal || v === value).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function Work({ project, read, rules, onRules, onSession }: Edit & { onSession: (id: string) => void }) {
  const [who, setWho] = useState<Who[] | null>(null);
  const [agents, setAgents] = useState<Agents | null>(null);
  useEffect(() => {
    let here = true;
    void cairvio.agents().then((a) => { if (here) setAgents(a); });
    cairvio.settings.who(project.path).then((w) => { if (here) setWho(w); }, () => { if (here) setWho([]); });
    return () => { here = false; };
  }, [project.path]);
  const preset = read.presets[rules.phase ?? 'production'];
  const size = (key: string) => (
    <Pick label={EXTRA[key]!} value={rules.process?.[key]} normal={SIZE[preset.process[key] ?? 'never']} options={(['always', 'small', 'medium', 'large', 'never'] as Size[]).map((s) => [s, SIZE[s]])}
      onPick={(v) => onRules({ ...rules, process: withKey(rules.process, key, v) })} />
  );
  const one = (key: 'replies' | 'reach' | 'cache', label: string, normal: string, options: [string, string][]) => (
    <Pick label={label} value={rules[key]} normal={normal} options={options} onPick={(v) => { const { [key]: _was, ...rest } = rules; onRules({ ...rest, ...(v ? { [key]: v } : {}) } as Rules); }} />
  );
  const at = preset.reviewAt;
  const big = (v: string) => (v === 'never' ? 'Never' : `From ${v}`);
  const by = (step: Who['step']) => { const w = who?.find((x) => x.step === step); return w ? w.model : who ? 'Its own model' : ''; };
  const Step = ({ icon, name, does, children }: { icon: IconName; name: string; does: string; children?: ReactNode }) => (
    <li><header><span className="face"><Icon name={icon} /></span><strong>{name}</strong><span className="soft">{does}</span></header>{children}</li>
  );
  return (
    <>
      <div className="state">
        {agents && agents.here.length > 1 && <span className="starts">New work goes to<span className="switch" role="group" aria-label="New work goes to">{agents.here.map((a: Agent) => <button key={a} aria-pressed={agents.pick === a} onClick={() => void cairvio.pickAgent(a).then(setAgents)}>{NAMES[a].full}</button>)}</span></span>}
        <button className="button quiet" onClick={() => void cairvio.begin({ project: project.path, text: '/models' }).then(onSession)}>Choose the models</button>
      </div>
      <ol className="flow">
        {Step({ icon: 'read', name: 'Plan', does: by('plan'), children: <>{size('pitch')}{size('spec')}{size('designs')}</> })}
        {Step({ icon: 'studio', name: 'Design', does: by('design'), children: size('uiBoard') })}
        {Step({ icon: 'change', name: 'Build', does: by('build'), children: size('upkeep') })}
        {Step({ icon: 'run', name: 'Checks', does: 'The gate, no model', children: <>
          {one('reach', 'Tests it looks at', 'All it can reach', [['direct', 'Only right beside it']])}
          {one('cache', 'Tests that passed before', 'Again before shipping', [['all', 'Skipped if nothing changed']])}
        </> })}
        {Step({ icon: 'search', name: 'Review', does: by('review'), children: <>
          {size('review')}
          <Pick label={EXTRA.reviewAt!} value={rules.process?.reviewAt} normal={at ? big(`${at.lines} lines or ${at.files} files`) : 'Never'} options={[...new Set([...BIG, ...(rules.process?.reviewAt ? [rules.process.reviewAt] : [])])].map((b) => [b, big(b)])} onPick={(v) => onRules({ ...rules, process: withKey(rules.process, 'reviewAt', v) })} />
        </> })}
        {Step({ icon: 'helper', name: 'You', does: 'Always your yes', children: one('replies', 'How it talks to you', 'Everyday words', [['technical', 'With some technical words'], ['detailed', 'With every detail']]) })}
      </ol>
      <p className="soft">Before it ships, {preset.ship === 'all' ? 'all tests run' : 'the tests your change can reach run'}. That comes from the phase.</p>
    </>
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

function Ask({ project }: { project: Project }) {
  const [all, setAll] = useState<Asking[]>([]);
  const [id, setId] = useState('weeks');
  const [answers, setAnswers] = useState<Record<string, Answer | 'busy' | 'failed'>>({});
  const ask = (what: string) => {
    setAnswers((a) => ({ ...a, [what]: 'busy' }));
    cairvio.settings.ask(project.path, what).then((r) => setAnswers((a) => ({ ...a, [what]: r })), () => setAnswers((a) => ({ ...a, [what]: 'failed' })));
  };
  useEffect(() => { void cairvio.settings.askings().then(setAll); ask('weeks'); }, [project.path]);
  const now = all.find((a) => a.id === id);
  const answer = answers[id];
  return (
    <div className="asks">
      <nav aria-label="What Cairvio can tell">
        {[...new Set(all.map((a) => a.group))].map((g) => (
          <section key={g}><h2>{g}</h2>{all.filter((a) => a.group === g).map((a) => <button key={a.id} className="row" aria-current={a.id === id} onClick={() => { setId(a.id); if (!answers[a.id] || answers[a.id] === 'failed') ask(a.id); }}><span className="name">{a.title}</span></button>)}</section>
        ))}
      </nav>
      {now && (
        <article aria-live="polite">
          <header><div className="grow"><h2>{now.title}</h2><p className="soft">{now.about}</p></div><button className="tool" aria-label="Look again" disabled={answer === 'busy'} onClick={() => ask(id)}><Icon name="reload" /></button></header>
          {answer === 'busy' ? <p className="thinking soft"><span className="spin" />Cairvio is looking</p>
            : answer === 'failed' ? <p className="notice">Cairvio couldn’t answer this time. Try it again.</p>
            : answer && <>
              {answer.blocks.map((b, i) => <Drawn key={i} block={b} />)}
              <details className="own-words" open={!answer.blocks.length}><summary>In Cairvio’s own words</summary><p className="dim"><code>{now.command}</code></p><pre>{answer.raw || 'It had nothing to say.'}</pre></details>
            </>}
        </article>
      )}
    </div>
  );
}

function Help({ project, onSession }: { project: Project; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Command[]>([]);
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState('');
  useEffect(() => { void cairvio.settings.commands().then(setAll); }, []);
  const word = find.trim().toLowerCase();
  const shown = all.filter((c) => !word || `${c.name} ${c.about}`.toLowerCase().includes(word));
  const start = (c: Command) => void cairvio.begin({ project: project.path, text: `${c.name} ${more.trim()}`.trim() }).then(onSession);
  const part = (title: string, about: string, list: Command[]) => list.length > 0 && (
    <section className="shelf"><h2>{title}</h2><p className="soft">{about}</p>
      <ul className="commands">{list.map((c) => (
        <li key={c.name} className={open === c.name ? 'open' : ''}>
          <button className="row" aria-expanded={open === c.name} onClick={() => { setOpen(open === c.name ? null : c.name); setMore(''); }}><span className="name">{c.about}</span><code className="dim">{c.name}</code></button>
          {open === c.name && (c.skill ? (
            <form onSubmit={(e) => { e.preventDefault(); if (!c.needs || more.trim()) start(c); }}>
              {c.needs && <input autoFocus value={more} onChange={(e) => setMore(e.target.value)} placeholder={c.needs} aria-label={c.needs} />}
              <button className="button main" disabled={Boolean(c.needs) && !more.trim()}>Start</button>
            </form>
          ) : <p><span className="dim">In a terminal, in your project</span><code className="typed">{c.usage}</code></p>)}
        </li>
      ))}</ul>
    </section>
  );
  return (
    <div className="help">
      <label className="find"><Icon name="search" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="What do you want to do?" aria-label="What do you want to do?" /></label>
      {part('Ask your agent', 'Each one starts a session.', shown.filter((c) => c.skill))}
      {part('Commands', 'The agents run these for you. You never have to.', shown.filter((c) => !c.skill))}
      {all.length > 0 && !shown.length && <p className="soft">Nothing with that name.</p>}
    </div>
  );
}
