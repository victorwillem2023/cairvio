import { useEffect, useState } from 'react';
import type { Learned as Kept, Project } from '../shared/types';
import { ask } from '../shared/skills';
import { capital } from './Collection';
import { Composer } from './Composer';
import { Noticed } from './Habits';
import { Icon } from './Icon';
import { Likes } from './Likes';

const { cairvio } = window;
const date = (at: string | number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long' });

/** What stays after a session ends: your taste, the rules your agents follow, and what the code itself shows. */
export function Learned({ project, onSession }: { project: Project; onSession: (id: string) => void }) {
  const [kept, setKept] = useState<Kept | null>(null);
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.settings.learned(project.path).then((l) => { if (here) setKept(l); }, () => { if (here) setWhy('This couldn’t be read from the project.'); });
    return () => { here = false; };
  }, [project.path]);
  const teach = (text: string) => cairvio.begin({ project: project.path, ...ask('lesson', text) }).then(onSession, () => setWhy('That session couldn’t start.'));
  const own = kept?.rules.filter((r) => r.own) ?? [], others = kept?.rules.filter((r) => !r.own) ?? [];
  return (
    <div className="learned">
      <section className="teach">
        <h2>Teach it something</h2>
        <Composer placeholder="Say it once, like “always show distances in kilometres”" onSend={(t) => void teach(t)} />
        <p className="soft">{why || 'Your agent shows you the rule before it writes it down.'}</p>
      </section>
      <Noticed project={project.path} />
      <Likes />
      {!kept && !why && <p className="thinking soft"><span className="spin" />Reading what it knows</p>}
      {kept && (
        <>
          <section>
            <h2>The style of this app</h2>
            {kept.taste.length ? <ul className="liked">{kept.taste.map((t) => <li key={`${t.at} ${t.teaches}`}><Icon name="light" size={15} /><span className="grow">{capital(t.teaches)}{t.pick && <small>You picked {t.pick.replace(/^picked /, '')}</small>}</span><span className="dim">{date(t.at)}</span></li>)}</ul>
              : <p className="soft">Each time you pick a design, what you liked about it lands here. New screens start from it.</p>}
          </section>
          <section>
            <h2>What your agents stick to</h2>
            {own.length ? <><Rules rules={own.slice(0, 6)} />{own.length > 6 && <details className="more"><summary>{own.length - 6} more of your own</summary><Rules rules={own.slice(6)} /></details>}</> : <p className="soft">No rules of your own yet.</p>}
            {others.length > 0 && <details className="more"><summary>{others.length} more for one part of the app</summary><Rules rules={others} /></details>}
          </section>
          <div className="measured">
            {kept.weeks && <Twice weeks={kept.weeks} />}
            {kept.busy.length > 0 && (
              <section>
                <h2>What keeps changing</h2>
                <ul className="bars">{kept.busy.map((b) => <li key={b.file} title={b.file}><span>{b.name}</span><i><b style={{ width: `${(b.times / kept.busy[0]!.times) * 100}%` }} /></i><span className="soft">{b.times} times</span></li>)}</ul>
                <p className="soft">In 90 days. When one of these keeps breaking, a review of its design comes up on What’s next.</p>
              </section>
            )}
          </div>
          {kept.later.length > 0 && (
            <section>
              <h2>You said later</h2>
              <ul className="liked">{kept.later.map((l) => (
                <li key={l.id}><Icon name="clock" size={15} /><span className="grow">{l.name}<small>{l.id === 'package ' ? 'They come back by themselves when there is something newer' : 'It comes back by itself when it gets clearly worse'}</small></span><span className="dim">{date(l.at)}</span>
                  <button className="button quiet" onClick={() => void cairvio.settings.lookNow(project.path, l.id).then(() => setKept({ ...kept, later: kept.later.filter((x) => x.id !== l.id) }))}>Bring it up again</button></li>
              ))}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** A long rule shows its first lines until it is pressed. */
function Rule({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  return text.length < 190 ? <span className="grow">{text}</span> : <button className={`grow rule ${all ? '' : 'short'}`} aria-expanded={all} onClick={() => setAll(!all)}>{text}</button>;
}

const Rules = ({ rules }: { rules: Kept['rules'] }) => (
  <ul className="liked">{rules.map((r, i) => <li key={i}><Icon name="lock" size={15} /><Rule text={r.text} />{r.when && <span className="tag">{r.when}</span>}</li>)}</ul>
);

function Twice({ weeks }: { weeks: NonNullable<Kept['weeks']> }) {
  const most = Math.max(...weeks.map((w) => w.made + w.repaired), 1);
  const [made, repaired] = [weeks.reduce((n, w) => n + w.made, 0), weeks.reduce((n, w) => n + w.repaired, 0)];
  return (
    <section>
      <h2>New work and repairs</h2>
      <ol className="twice">{weeks.map((w) => <li key={w.at} title={`Week from ${date(w.at)}: ${w.made} new, ${w.repaired} repaired`}><b className="repaired" style={{ height: `${(w.repaired / most) * 100}%` }} /><b style={{ height: `${(w.made / most) * 100}%` }} /></li>)}</ol>
      <p className="counts"><span><i />{made} new</span><span><i className="repaired" />{repaired} repairs</span><span className="soft">in 12 weeks</span></p>
    </section>
  );
}
