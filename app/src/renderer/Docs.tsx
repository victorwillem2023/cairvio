import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Doc, PageCheck, Point, Project } from '../shared/types';
import { worthALook, drift } from '../shared/drift';
import { Icon } from './Icon';
import { Markdown } from './Markdown';
import { PointList } from './Points';

const { cairvio } = window;
const day = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long' });

export function Docs({ project, first, onOpen, onBack }: { project: Project; first: string | null; onOpen: (id: string) => void; onBack: () => void }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [why, setWhy] = useState('');
  const [path, setPath] = useState(first);
  const [find, setFind] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.docs.list(project.path).then((d) => { if (here) setDocs(d); }, () => { if (here) { setDocs([]); setWhy('Cairvio couldn’t read the docs from git in this folder.'); } });
    return () => { here = false; };
  }, [project.path]);

  const word = find.trim().toLowerCase();
  const shown = useMemo(() => (docs ?? []).filter((d) => !word || `${d.title} ${d.path}`.toLowerCase().includes(word)), [docs, word]);
  const look = useMemo(() => shown.filter(worthALook).sort((a, b) => drift(b) - drift(a)), [shown]);
  const groups = useMemo(() => {
    const all = new Map<string, Doc[]>();
    for (const d of shown) all.set(d.group, [...(all.get(d.group) ?? []), d]);
    return [...all];
  }, [shown]);

  const doc = docs?.find((d) => d.path === path);
  if (doc) return <Page key={doc.path} project={project} doc={doc} docs={docs!} onBack={() => setPath(null)} onPage={setPath} onOpen={onOpen} />;
  return (
    <main className="main">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Docs</h1><label className="find"><Icon name="search" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a page" aria-label="Find a page" /></label></header>
      <div className="scroll"><div className="column wide">
        {!docs && <p className="thinking soft"><span className="spin" />Reading your docs</p>}
        {why && <p className="notice">{why}</p>}
        {docs && !why && !shown.length && <p className="soft">{word ? 'No page with that name.' : 'This project has no docs yet.'}</p>}
        {look.length > 0 && (
          <section className="shelf">
            <h2 className="amber">The code moved on</h2>
            <p className="soft">These pages were written before most of the code they are about changed.</p>
            <ul className="pages">{look.slice(0, word ? undefined : 6).map((d) => <li key={d.path}><button className="card" onClick={() => setPath(d.path)}><strong>{d.title}</strong><Moved doc={d} /></button></li>)}</ul>
            {!word && look.length > 6 && <details className="more"><summary>{look.length - 6} more</summary><ul className="pages">{look.slice(6).map((d) => <li key={d.path}><button className="card" onClick={() => setPath(d.path)}><strong>{d.title}</strong><Moved doc={d} /></button></li>)}</ul></details>}
          </section>
        )}
        <div className="shelves">
          {groups.map(([group, list]) => (
            <details className="shelf" key={`${group}${word}`} open={Boolean(word) || list.length <= 12}>
              <summary><h2>{group}</h2><span className="dim">{list.length}</span><Icon name="down" size={14} /></summary>
              <ul>{list.map((d) => <li key={d.path}><button className="row" title={d.path} onClick={() => setPath(d.path)}><span className="name">{d.title}</span>{worthALook(d) && <span className="amber"><Icon name="alert" size={14} /><span className="unseen">The code moved on</span></span>}</button></li>)}</ul>
            </details>
          ))}
        </div>
      </div></div>
    </main>
  );
}

function Moved({ doc }: { doc: Doc }) {
  const all = doc.named + doc.gone.length;
  const moved = doc.moved.length + doc.gone.length;
  return <span className="moved"><i aria-hidden="true"><b style={{ width: `${Math.round((moved / all) * 100)}%` }} /></i>{moved} of {all} changed since{doc.written ? ` ${day(doc.written)}` : ''}</span>;
}

interface PageProps { project: Project; doc: Doc; docs: Doc[]; onBack: () => void; onPage: (path: string) => void; onOpen: (id: string) => void }

function Page({ project, doc, docs, onBack, onPage, onOpen }: PageProps) {
  const [text, setText] = useState<string | null>(null);
  const [check, setCheck] = useState<PageCheck | null>(null);
  const [state, setState] = useState<'idle' | 'reading' | 'failed'>('idle');
  useEffect(() => {
    let here = true;
    cairvio.docs.read(project.path, doc.path).then((d) => { if (here) { setText(d.text); setCheck(d.check ?? null); } }, () => { if (here) setText(''); });
    return () => { here = false; };
  }, [project.path, doc.path]);

  const compare = () => {
    setState('reading');
    cairvio.docs.compare(project.path, doc.path).then((c) => { setCheck(c); setState('idle'); }, () => setState('failed'));
  };
  const pageAt = useCallback((to: string) => {
    const at = decodeURIComponent(new URL(to, `file:///${doc.path.split('/').map(encodeURIComponent).join('/')}`).pathname.slice(1));
    return docs.find((d) => d.path === at);
  }, [doc.path, docs]);
  const link = useCallback((to: string) => { const at = pageAt(to); if (at) onPage(at.path); }, [pageAt, onPage]);
  const peek = useCallback(async (to: string) => { const at = pageAt(to); return at ? { title: at.title, text: (await cairvio.docs.read(project.path, at.path)).text } : null; }, [pageAt, project.path]);
  const points = check?.points ?? [];
  const off = points.filter((p) => p.state !== 'same');
  const chosen = off.filter((p) => p.right).length;
  const choose = (at: number, right: Point['right']) => setCheck((c) => c && { ...c, points: c.points.map((p, i) => (i === at ? { ...p, right } : p)) });

  return (
    <main className="main">
      <header className="top">
        <button className="tool" aria-label="Back to all docs" onClick={onBack}><Icon name="back" /></button>
        <h1 className="grow">{doc.title}</h1>
        {doc.kind === 'page' && <button className="button quiet" disabled={state === 'reading' || !text} onClick={compare}>{state === 'reading' ? <span className="spin" /> : <Icon name="search" />}{state === 'reading' ? 'Reading the code' : check ? 'Compare again' : 'Compare with the code'}</button>}
      </header>
      <div className="scroll"><div className="column paper">
        {state === 'reading' && <p className="notice calm">Claude lays this page beside the code. That can take a few minutes and uses a little of your plan. You can go on with something else.</p>}
        {state === 'failed' && <p className="notice">Claude couldn’t compare them this time. Try it again.</p>}
        {check && state !== 'reading' && (
          <section className={`report ${off.length ? 'open' : 'approved'}`}>
            <div className="head"><span className="name">This page and the code</span><span className="soft">{day(check.at)}</span>{off.length ? <span className="amber mark"><Icon name="alert" size={14} />{off.length} {off.length === 1 ? 'differs' : 'differ'}</span> : <span className="green mark"><Icon name="ok" size={14} />{points.length ? 'The same' : 'Nothing to compare'}</span>}</div>
            {check.old && <p className="notice">This code changed after the comparison. Compare again to be sure.</p>}
            <PointList points={points} left="The page says" onRight={choose} />
            {off.length > 0 && <div className="foot-row"><span className="soft">{chosen ? `${chosen} of ${off.length} chosen` : 'Which side is right?'}</span><button className="button main" disabled={!chosen} onClick={() => { void cairvio.docs.settle(project.path, doc.path, points).then(onOpen, () => setState('failed')); }}>Make them the same</button></div>}
          </section>
        )}
        {!check && state === 'idle' && (doc.moved.length > 0 || doc.gone.length > 0) && (
          <details className="report"><summary className="head"><span className="name">{doc.moved.length + doc.gone.length} of the {doc.named + doc.gone.length} things it names changed since</span><Icon name="down" size={14} /></summary>
            <ul className="lines">
              {doc.gone.map((g) => <li className="line" key={g}><span className="tag gone">Gone</span><code>{g}</code></li>)}
              {doc.moved.map((m) => <li className="line" key={m.path} title={m.path}><span className="tag">Changed</span><span className="name">{m.name}</span></li>)}
            </ul>
          </details>
        )}
        {text === null ? null : text ? <Markdown text={text} onPage={link} onPeek={peek} /> : <p className="soft">This page couldn’t be opened.</p>}
      </div></div>
    </main>
  );
}
