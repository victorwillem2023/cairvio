import { useCallback, useEffect, useRef, useState } from 'react';
import type { LinesNow } from '../shared/tale';
import { said } from './Studio';

const { cairvio } = window;
const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'code' });
const nameOf = (lang: string) => { try { return names.of(lang.replaceAll('_', '-')) ?? lang; } catch { return lang; } };
const LANGS = ['nl', 'fr', 'de', 'es', 'it', 'pt_BR', 'pl', 'ja', 'ko', 'zh_CN'];
const what = (parts: [n: number, text: string][]) => parts.filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ');

/** The lines of the story for the people outside it. `ready`: what was typed is written, so the lists hold it. */
export function TaleLines({ project, ready }: { project: string; ready: () => Promise<boolean> }) {
  const [is, setIs] = useState<LinesNow | null>(null);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState('look');
  const [lang, setLang] = useState('');
  const here = useRef(true);
  const run = useCallback(async (make?: 'give' | 'voices', to?: string) => {
    setBusy(make ?? 'look'); setWhy('');
    try { if (!await ready()) return; const now = await cairvio.tale.lines(project, make, to); if (here.current) { setIs(now); if (to) setLang(''); } } catch (e) { if (here.current) setWhy(said(e)); } finally { if (here.current) setBusy(''); }
  }, [project]);
  useEffect(() => {
    here.current = true;
    const look = () => void run();
    look();
    // a translator's file or a recording was put in the folder meanwhile
    window.addEventListener('focus', look);
    return () => { here.current = false; window.removeEventListener('focus', look); };
  }, [run]);
  const folder = <button className="button" onClick={() => void cairvio.tale.linesFolder(project)}>Open the folder</button>;
  if (!is) return <div className="scroll"><div className="column wide talebook">{why ? <p className="notice" role="alert">{why}</p> : <p className="thinking soft"><span className="spin" />Counting the lines</p>}</div></div>;
  if (!is.lines) return <div className="scroll"><div className="column wide talebook"><p className="soft">There are no lines yet. Write a scene on the storyboard first.</p></div></div>;
  const left = LANGS.filter((l) => !is.languages.some((x) => x.lang === l)), behind = is.old || is.languages.some((l) => l.behind) || (is.unnamed > 0 && is.started);
  return (
    <div className="scroll"><div className="column wide talebook">
      {why && <p className="notice" role="alert">{why}</p>}
      {behind && <p className="notice">The story changed since these lists were made. Bring them up to date before you send them to somebody.</p>}
      <section><h2>Languages</h2><p className="soft">Each language gets one file with all {is.lines} texts. A translator opens it in Poedit, Weblate or Crowdin. Put the file back in the folder, and you see here how far it is.</p>
        {is.languages.length > 0 && <ul className="t-counts">{is.languages.map((l) => <li key={l.lang}><strong>{nameOf(l.lang)}</strong><progress max={is.lines} value={l.done} aria-label={`${nameOf(l.lang)}: ${l.done} of ${is.lines} done`} /><span>{l.done} of {is.lines} done</span>
          {(l.again > 0 || l.wrong.length > 0) && <em>{what([[l.again, 'to look at again, because your words changed'], [l.wrong.length, 'where a value such as {coins} got lost']])}</em>}</li>)}</ul>}
        <form className="t-add" onSubmit={(e) => { e.preventDefault(); if (lang) void run('give', lang); }}><select aria-label="Another language" value={lang} onChange={(e) => setLang(e.target.value)}><option value="">Another language</option>{left.map((l) => <option key={l} value={l}>{nameOf(l)}</option>)}</select><button className="button" disabled={!lang || busy !== ''}>Add</button></form>
        {is.languages.length > 0 && <div className="btnrow"><button className="button" disabled={busy !== ''} onClick={() => void run('give')}>Bring up to date</button>{folder}</div>}</section>
      <section><h2>Voices</h2><p className="soft">Each character gets a list with every line, what is said just before it, and how they talk. It opens in Excel. Save a recording in the folder “{is.folder}” of your game, under the name that stands beside its line.</p>
        {is.started && is.voices.length > 0 && <ul className="t-counts">{is.voices.map((v) => <li key={v.who}><strong>{v.name}</strong><progress max={v.lines} value={v.there} aria-label={`${v.name}: ${v.there} of ${v.lines} recorded`} /><span>{v.there} of {v.lines} recorded</span>{v.again > 0 && <em>{v.again} to record again, because your words changed</em>}</li>)}</ul>}
        {is.strange.length > 0 && <p className="soft">{is.strange.length === 1 ? 'One recording belongs' : `${is.strange.length} recordings belong`} to no line: {is.strange.slice(0, 3).join(', ')}{is.strange.length > 3 ? ' and more' : ''}.</p>}
        {is.voices.length > 0 ? <div className="btnrow"><button className="button" disabled={busy !== ''} onClick={() => void run('voices')}>{is.started ? 'Make the lists again' : 'Make the lists'}</button>{is.started && folder}</div> : <p className="soft">Nobody speaks in your story yet.</p>}</section>
      {is.loose.length > 0 && <section><h2>Not in the lists</h2><p className="soft">{is.loose.length === 1 ? 'This line is' : 'These lines are'} put together from pieces, so nobody can translate or speak {is.loose.length === 1 ? 'it' : 'them'} as a whole. Ask your agent to write {is.loose.length === 1 ? 'it' : 'them'} out.</p>
        <ul className="t-counts">{is.loose.slice(0, 8).map((l) => <li key={`${l.file} ${l.row}`}><code>{l.text}</code></li>)}</ul></section>}
    </div></div>
  );
}
