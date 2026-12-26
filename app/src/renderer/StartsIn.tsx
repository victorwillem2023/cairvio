import { useState } from 'react';
import type { MadeHow, StartTool } from '../shared/types';
import { madeFrom } from '../shared/ways';

/** The engines and languages that a plugin can start a project in, as rows of the list. */
export function StartsIn({ starts, now, onPick }: { starts: StartTool[]; now: StartTool | null; onPick: (t: StartTool) => void }) {
  return <>{starts.map((t) => (
    <li key={t.name}><div><strong>{t.title}</strong><span className="soft">{t.use ? `${t.use}. ` : ''}{t.shown ? 'You can play it here.' : 'It opens in a window of its own.'}</span></div><span className="soft cost">{t.ours ? 'With a free plugin' : 'With a plugin of yours'}</span>
      <button className="button small" aria-pressed={t.name === now?.name} aria-label={`${t.name === now?.name ? 'Picked' : 'Use this'}: ${t.title}`} onClick={() => onPick(t)}>{t.name === now?.name ? 'Picked' : 'Use this'}</button></li>
  ))}</>;
}

/** The one question before a plugin starts a project: what it is, what it can do on this computer, and which programs it works with. */
export function MayStart({ tool, busy, onYes, onNo, onBack }: { tool: StartTool; busy: boolean; onYes: (m: MadeHow) => Promise<void>; onNo: () => void; onBack: () => void }) {
  const [doing, setDoing] = useState(false), away = tool.needs.filter((n) => !n.here);
  return (
    <section className="may-add" aria-label="May Cairvio add this?">
      <div><h3>May Cairvio add this?</h3><p className="soft">You are asked once. {tool.ours ? 'This plugin comes with Cairvio.' : 'This is a plugin of your own, and Cairvio has not checked it.'} It is only for this project.</p></div>
      <ul>
        <li><div><strong>The {tool.title} plugin</strong><span className="soft">{tool.does}</span><details><summary>What it can do on this computer</summary><ul>{tool.reach.map((r) => <li key={r}>{r}</li>)}</ul></details></div></li>
        {away.map((n) => <li key={n.name}><div><strong>{n.name}</strong><span className="soft">This isn’t on your computer. {tool.shown ? 'You can start without it, and get it when you want to use it.' : 'You need it to open what is made.'}</span></div><a href={n.web} target="_blank" rel="noreferrer">Get it from its page</a></li>)}
      </ul>
      <div className="choices">
        <button className="button main" disabled={busy || doing} onClick={() => { setDoing(true); void onYes(madeFrom(tool)).finally(() => setDoing(false)); }}>Add and build</button><button className="button" disabled={busy || doing} onClick={onNo}>No, build it from code</button><button className="button quiet" disabled={busy || doing} onClick={onBack}>Back</button>
      </div>
    </section>
  );
}
