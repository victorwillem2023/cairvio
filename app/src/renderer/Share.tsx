import { useEffect, useState, type ReactNode } from 'react';
import type { Held as HeldBy, ShareLook, SharePage } from '../shared/share';
import { said } from './Notes';
import './phone.css';
import './apk.css';
import './share.css';

const { cairvio } = window;
const size = (n: number) => (n >= 100_000 ? `${(n / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const EVERY = 2500;

/** The app as one page on claude.ai: the agent makes it, the person looks and says yes, and a Claude window puts it there. */
export function Share({ session, busy, onClose }: { session: string; busy: boolean; onClose: () => void }) {
  const [s, setS] = useState<ShareLook | null>(null);
  const [why, setWhy] = useState('');
  /** It couldn't look just now. The next time it can, this goes away. */
  const [lost, setLost] = useState('');
  const [waits, setWaits] = useState(false);
  /** The person wants to change the page that is online already. */
  const [again, setAgain] = useState(false);
  useEffect(() => {
    let here = true;
    const look = () => void cairvio.share.look(session).then((l) => { if (here) { setS(l); setLost(''); } }, (e: unknown) => { if (here) setLost(said(e)); });
    look();
    // the agent and the Claude window both work outside this panel
    const often = setInterval(look, EVERY);
    return () => { here = false; clearInterval(often); };
  }, [session, busy]);

  const go = async (run: Promise<ShareLook | void>) => { setWhy(''); setWaits(true); try { const l = await run; if (l) setS(l); return true; } catch (e) { setWhy(said(e)); return false; } finally { setWaits(false); } };
  const make = () => void go(cairvio.share.make(session));
  const put = (p: SharePage, fresh = false) => void go(cairvio.share.put(session, p.mark, fresh)).then((ok) => { if (ok) setAgain(false); });
  const page = s?.page;

  return (
    <section className="onphone" aria-label="Share on claude.ai">
      <header className="bar">
        <span className="name">Share on claude.ai</span>
        <button className="button small quiet" onClick={onClose}>Close</button>
      </header>
      {!s ? <div className="middle">{!lost && <span className="soft thinking"><span className="spin" />Looking for your page</span>}</div>
        : s.asked && cant(s.held) ? <Middle title="Your agent is making the page"><span className="soft thinking">{s.held === 'works' && <span className="spin" />}{s.held === 'asks' ? 'It has a question for you in the chat' : 'You can follow it in the chat'}</span></Middle>
        : s.sent ? <Sent waits={waits} page={page} onAgain={(p) => put(p)} onBack={() => void go(cairvio.share.stop(session))} />
        : s.link && !again ? <Online newer={s.newer} waits={waits} onOpen={() => void go(cairvio.share.open(session))} onAgain={() => setAgain(true)} />
        : page ? <Ready page={page} looked={s.looked} held={s.held} waits={waits} online={Boolean(s.link)} onShow={() => void go(cairvio.share.show(session))} onMake={make} onRepair={() => void go(cairvio.share.repair(session))} onPut={(fresh) => put(page, fresh)} onBack={s.link ? () => setAgain(false) : undefined} />
        : <Start asked={s.asked} online={Boolean(s.link)} held={s.held} waits={waits} onMake={make} />}
      {(why || lost) && <p className="limit red" role="alert">{why || lost}</p>}
    </section>
  );
}

const Middle = ({ title, children }: { title: string; children: ReactNode }) => <div className="middle"><strong>{title}</strong>{children}</div>;

/** The agent makes the page, so it needs a moment that it has time. */
const cant = (held: HeldBy) => held === 'works' || held === 'asks';
const HELD = {
  works: 'Your agent is busy. You can ask for the page when it is done.',
  asks: 'Your agent has a question in the chat. Answer that first, then you can ask for the page.',
  waits: 'Your agent still waits to hear from you in the chat. It makes the page first, and asks you again after.',
};
const Held = ({ held }: { held: HeldBy }) => held && <span className="soft">{HELD[held]}</span>;

const Start = ({ asked, online, held, waits, onMake }: { asked: boolean; online: boolean; held: HeldBy; waits: boolean; onMake: () => void }) => (
  <Middle title={asked ? 'There is no page yet' : online ? 'Make the page again' : 'Your app as a page on claude.ai'}>
    <span className="soft">{asked ? 'Your agent stopped before it was there. Its last message in the chat says why.' : 'Your agent makes one page of it. You look at it first, and nothing goes online before you say so.'}</span>
    <ul className="parts">
      <li><span>Works well<small>Small games, mockups and simple tools, also in 3D</small></span></li>
      <li><span>Doesn’t work there<small>Your own server, other sites, playing together</small></span></li>
    </ul>
    <button className="button main" disabled={cant(held) || waits} onClick={onMake}>{asked ? 'Ask again' : 'Make the page'}</button>
    <Held held={held} />
  </Middle>
);

const Ready = ({ page, looked, held, waits, online, onShow, onMake, onRepair, onPut, onBack }: { page: SharePage; looked: boolean; held: HeldBy; waits: boolean; online: boolean; onShow: () => void; onMake: () => void; onRepair: () => void; onPut: (fresh: boolean) => void; onBack: (() => void) | undefined }) => {
  const stopped = page.stops.length > 0;
  return (
    <Middle title={stopped ? 'This page can’t go online yet' : 'Your page is ready to look at'}>
      <span className="soft">{size(page.bytes)}, made {new Date(page.at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
      {(stopped || page.notes.length > 0) && <ul className="parts said">{page.stops.map((t) => <li key={t} className="red">{t}</li>)}{page.notes.map((t) => <li key={t}>{t}</li>)}</ul>}
      <div className="both">
        <button className={stopped ? 'button' : 'button main'} disabled={waits} onClick={onShow}>Look at it</button>
        {stopped ? <button className="button main" disabled={cant(held) || waits} onClick={onRepair}>Have it repaired</button> : <button className="button" disabled={cant(held) || waits} onClick={onMake}>Make it again</button>}
      </div>
      {cant(held) && <Held held={held} />}
      {!stopped && (
        <div className="or">
          {!looked && <span className="soft">Look at it first. After that you can say yes.</span>}
          {looked && <span className="soft">This sends the page to claude.ai with your Claude account. Only you can open it, until you share it there. Check that nothing private is in it.</span>}
          <button className="button" disabled={waits || !looked} onClick={() => onPut(false)}>{online ? 'Yes, update my page' : 'Yes, put it on claude.ai'}</button>
          {online && <button className="button small quiet" disabled={waits || !looked} onClick={() => onPut(true)}>Put it on a new address</button>}
        </div>
      )}
      {onBack && <button className="button small quiet" onClick={onBack}>Back</button>}
    </Middle>
  );
};

const Sent = ({ page, waits, onAgain, onBack }: { page: SharePage | null | undefined; waits: boolean; onAgain: (p: SharePage) => void; onBack: () => void }) => (
  <Middle title="Claude puts it online in its own window">
    <span className="soft">The first time, it asks if you trust the folder. That folder holds only this page. Say yes there, and answer what else it asks.</span>
    <span className="soft thinking"><span className="spin" />The link comes here when it is online</span>
    {page && page.stops.length === 0 && <button className="button small quiet" disabled={waits} onClick={() => onAgain(page)}>Window closed? Open it again</button>}
    <button className="button small quiet" disabled={waits} onClick={onBack}>Stop waiting</button>
  </Middle>
);

const Online = ({ newer, waits, onOpen, onAgain }: { newer: boolean; waits: boolean; onOpen: () => void; onAgain: () => void }) => (
  <Middle title="Your page is on claude.ai">
    <button className="button main" disabled={waits} onClick={onOpen}>Open it</button>
    <ul className="parts">
      <li><span>Share it<small>With the Share button on that page. Until then only you can open it.</small></span></li>
      <li><span>Install it as an app<small>Open it in the Claude app on your computer, and choose “Install as app” in the menu of its title.</small></span></li>
    </ul>
    <button className="button" onClick={onAgain}>{newer ? 'Look at the newer page' : 'Change it'}</button>
  </Middle>
);
