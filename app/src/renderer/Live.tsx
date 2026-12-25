import { useEffect, useRef, useState } from 'react';
import type { AppState, Opened, Pointed } from '../shared/types';
import { FeelPanel, GameBar, Moment, TesterPanel, useGame } from './Game';
import { Icon } from './Icon';
import { GetNeed } from './GetNeed';
import { Menu } from './Menu';
import { RealPlayers } from './RealPlayers';
import { SeatBar, SeatCover, useSeat } from './PlayerSeat';
import { InsidePanel } from './Inside';
import { Apk } from './Apk';
import { Phone } from './Phone';
import { Share } from './Share';
import { StylePanel } from './Style';
import { said } from './Notes';
import { useMenusClear, useRoom } from './room';
import { answered, heard, type Side } from './side';

const { cairvio } = window;

/** What the menu opens beside the app, by its name there. A game has buttons of its own for the rest. */
const SIDES: Record<Exclude<NonNullable<Side>['is'], 'feel' | 'tester' | 'real'>, string> = { inside: 'Debug', style: 'Try a look', phone: 'On your phone', apk: 'On your phone', share: 'Share' };

/** The app that was just built, beside the timeline. The page itself is drawn by the program, in the room this leaves for it. */
/** `page`: the page of it that the person asked for. */
/** `own`: it runs only for this talk, so it starts by itself. */
export function Live({ session, turn, page, own = false, asked = false, growing = false, busy = false, away = false, onPointed, onSay, onDraw, onClose }: { /** The person's own words, typed beside the app, with the moment they are about. */ onSay?: ((text: string, moment: Pointed | null, typed?: boolean) => void) | undefined; onDraw: () => Promise<void>; session: string; turn: number; own?: boolean; /** The person pressed to open it, so it starts when it isn't running. */ asked?: boolean; /** The agent is still making its first screens, so it opens as soon as there is one. */ growing?: boolean; busy?: boolean; /** Something else stands in its place. The app stays open behind it. */ away?: boolean; page?: { url: string } | undefined; onPointed: (p: Pointed) => void; onClose: () => void }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [starting, setStarting] = useState(false);
  const [app, setApp] = useState<AppState | null>(null);
  const [phone, setPhone] = useState(false);
  /** They chose the size themselves, so it stays that way. */
  const sized = useRef(false);
  useEffect(() => { if (opened?.ok && opened.phone && !sized.current) setPhone(true); }, [opened]);
  const [drawing, setDrawing] = useState(false);
  const [missed, setMissed] = useState(false);
  const [side, setSide] = useState<Side>(null);
  const [expo, setExpo] = useState(false);
  /** The engine this game needs and this computer misses. */
  const [engine, setEngine] = useState<Awaited<ReturnType<typeof cairvio.plugins.engine>>>(null);
  const room = useRef<HTMLDivElement>(null);
  /** How often something else was opened here, so a late start doesn't take its place. */
  const asks = useRef(0);

  useEffect(() => cairvio.app.onState(setApp), []);
  useEffect(() => cairvio.phone.onState((s) => setSide((now) => heard(now, s))), []);
  useEffect(() => { let here = true; void cairvio.phone.expo(session).then((is) => { if (here) setExpo(is); }, () => undefined); return () => { here = false; }; }, [session, turn]);
  useEffect(() => {
    let here = true;
    asks.current++;
    // a link is pressed again
    if (page) tried.current = false;
    setOpened(null);
    void cairvio.app.open(session, page?.url).then((o) => { if (here) setOpened(o); }, (e) => { if (here) setOpened({ ok: false, start: true, why: said(e) }); });
    return () => { here = false; };
  }, [session, turn, page]);
  useEffect(() => () => { void cairvio.app.close(); }, []);
  useEffect(() => { let here = true; void cairvio.plugins.engine(session).then((e) => { if (here) setEngine(e); }, () => undefined); return () => { here = false; }; }, [session, turn]);
  // that was about the screen that was there
  useEffect(() => { setMissed(false); }, [session, turn, page, app?.url]);

  // what is pointed at has to be the app itself, not a style that is only tried on it
  useEffect(() => { if (app?.pointing || app?.drawing) setSide((now) => (now?.is === 'style' ? null : now)); }, [app?.pointing, app?.drawing]);

  const game = useGame(session, opened?.ok === true, app?.url, app?.loading === true);
  /** Goes up each time somebody gave the maker what they did. */
  const [played, setPlayed] = useState(0);
  const seat = useSeat(session, opened?.ok !== false, () => { setPlayed((n) => n + 1); setSide({ is: 'real' }); });
  const theirs = seat.stage !== null, covers = theirs && seat.stage !== 'opening' && seat.stage !== 'plays';
  // the agent can finish a turn while somebody plays, and the game stays where it is
  useRoom(room, (opened?.ok === true || seat.stage === 'plays') && !game.back && !away && !covers, phone && !theirs);
  useMenusClear(room);

  const start = async () => { setStarting(true); const nth = asks.current; const o = await cairvio.app.start(session, page?.url).catch((e): Opened => ({ ok: false, start: true, why: said(e) })); if (nth === asks.current) setOpened(o); setStarting(false); };
  const hand = async (what: Promise<Pointed | null>) => { const p = await what; if (p) onPointed(p); };
  const tried = useRef(false);
  const shut = useRef(onClose);
  shut.current = onClose;
  // finished work isn't started again by itself
  useEffect(() => cairvio.app.onGone((gone) => {
    if (gone.session !== session) return;
    tried.current = true;
    if (gone.meant) shut.current(); else setOpened({ ok: false, start: true });
  }), [session]);
  useEffect(() => { if (opened && !opened.ok && (own || asked || opened.asleep) && opened.start && !opened.why && !tried.current) { tried.current = true; void start(); } }, [own, asked, opened]);
  // while it grows, one that doesn't start yet is no news: it is tried again a moment later, and once more when the agent is done
  const grows = growing && busy, grew = useRef(false);
  useEffect(() => {
    if (!growing || starting || opened?.ok !== false) return;
    const again = () => { void cairvio.app.open(session, page?.url).then((o) => { tried.current = false; setOpened((was) => (was?.ok ? was : o)); }, () => undefined); };
    if (!grows) { if (grew.current) { grew.current = false; again(); } return; }
    grew.current = true;
    const soon = setTimeout(again, 2500);
    return () => clearTimeout(soon);
  }, [grows, opened, starting]);
  const toPhone = async () => { const asked: Side = { is: 'phone', opened: null }; setSide(asked); const o = await cairvio.phone.open(session).catch(() => ({ ok: false, why: 'failed' }) as const); setSide((now) => answered(now, asked, o)); };
  /** The phone's door is open only while its panel is. */
  const toSide = (next: Side) => { if (side?.is === 'phone' || side?.is === 'apk') void cairvio.phone.stop(); setSide(next); };
  /** A copy of the screen, without the lines that were drawn on it. */
  const toStudio = async () => { setDrawing(true); setMissed(false); try { await cairvio.app.drawn('stop'); await onDraw(); } catch { setMissed(true); } finally { setDrawing(false); } };
  const onPhone = side?.is === 'phone' ? side : null;
  /** While a file of the app is being made, that is what one wants to see. */
  const goPhone = async () => { const busy = expo && (await cairvio.apk.look(session).catch(() => null))?.busy?.mine; if (busy) setSide({ is: 'apk' }); else await toPhone(); };
  const live = opened?.ok ? app : null;
  /** The findings come in beside the game while it is played. */
  const letPlay = () => { toSide({ is: 'tester' }); void game.play(); };
  const more = (what: string) => {
    if (what === 'size') { sized.current = true; setPhone(!phone); }
    else if (what === 'phone') { if (!onPhone && side?.is !== 'apk') void goPhone(); }
    else if (what === 'share' || what === 'style' || what === 'inside') toSide({ is: what });
  };
  const path = live?.url ? new URL(live.url).pathname + new URL(live.url).search : '';

  const marking = missed || Boolean(live?.pointing || live?.drawing);
  const head = useRef<HTMLElement>(null), high = useRef<number | undefined>(undefined);
  // what stands in the header meanwhile makes it no higher: many apps put their view back when they get another size
  if (!marking) high.current = undefined; else high.current ??= head.current?.offsetHeight;

  return (
    <section className={`live${away && !theirs ? ' stepped' : ''}${theirs ? ' theirs' : ''}`} aria-label="Your app">
      {theirs ? <header><span className="name">{seat.stage === 'plays' ? 'You are playing' : 'A game to try'}</span></header> : <header ref={head} className={marking ? 'marking' : ''} style={{ height: high.current }}>
        {/* at the left: at the right it would stand against the button that closes all of Cairvio */}
        <button className="tool" onClick={onClose} aria-label="Close the app"><Icon name="close" /></button>
        {/* in the header and not under it, where a line that comes in would make the app smaller */}
        {missed ? <><span className="grow">This screen could not be copied.</span><button className="button small" onClick={() => setMissed(false)}>OK</button></>
          : live?.pointing ? <><span className="grow">Click what you mean in your app. Esc stops.</span><button className="button small" onClick={() => void cairvio.app.point()}>Cancel</button></>
          : live?.drawing ? <DrawBar app={live} onStudio={() => void toStudio()} /> : <>
        <button className="tool" disabled={!live?.canBack} onClick={() => cairvio.app.back()} aria-label="Back"><Icon name="back" /></button>
        <button className="tool" disabled={!live} onClick={() => { if (game.back) game.on(); cairvio.app.reload(); }} aria-label="Reload">{live?.loading ? <span className="spin" /> : <Icon name="reload" />}</button>
        <Menu label="More for your app" className="tool" onPick={more} items={[
          { value: 'phone', label: 'On your phone', hint: 'Open it on your own phone', mark: <Icon name="phone" size={14} />, act: true, off: !live && !expo },
          { value: 'share', label: 'Share', hint: 'As a page on claude.ai', mark: <Icon name="web" size={14} />, act: true },
          { value: 'style', label: 'Try a look', hint: 'Try a style on it, or blend two', mark: <Icon name="fill" size={14} />, act: true, off: !live },
          ...(live?.inside ? [{ value: 'inside', label: 'Debug', hint: 'What goes on inside it', mark: <Icon name="run" size={14} />, act: true }] : []),
          { value: 'size', label: phone ? 'Show it full size' : 'Show it as on a phone', mark: <Icon name={phone ? 'app' : 'phone'} size={14} />, act: true, apart: true },
        ]}><Icon name="more" /></Menu>
        <span className="name dim">{path}</span>
        {live && live.errors > 0 && <button className="button small amber" title="Add them to your message" onClick={() => hand(cairvio.app.faults())}><Icon name="alert" size={14} />{live.errors === 1 ? '1 error' : `${live.errors} errors`}</button>}
        {side && side.is !== 'feel' && side.is !== 'tester' && side.is !== 'real' && <button className="button small on" aria-label={`Close “${SIDES[side.is]}”`} title={`Close “${SIDES[side.is]}”`} onClick={() => toSide(null)}>{SIDES[side.is]}<Icon name="close" size={14} /></button>}
        <button className="button small" disabled={!live || live.loading} title="Click what isn’t right in your app, then say what should change" onClick={() => hand(cairvio.app.point())}><Icon name="point" size={14} />Point</button>
        <button className="button small" disabled={!live || drawing || live.loading} title="Draw on top of your app: circle what isn’t right, then say what should change" onClick={() => hand(cairvio.app.draw())}><Icon name="pen" size={14} />Draw</button>
        </>}
      </header>}
      {!theirs && own && <Make session={session} busy={busy} />}
      {!theirs && engine && (
        <div className="hint drawbar">
          <span className="grow">Your game is made in {engine.need}, and that isn’t on this computer yet. It is free, about 90 MB.</span>
          <GetNeed {...engine} onHere={() => { setEngine(null); cairvio.app.reload(); }} />
        </div>
      )}
      <div className="beside">
      <div className="room" ref={room}>
        {covers && <SeatCover seat={seat} />}
        {game.back && <Moment back={game.back} />}
        {!opened && <span className="soft thinking"><span className="spin" />Opening your app</span>}
        {opened && !opened.ok && (
          <div className="empty">
            {starting ? <span className="soft thinking"><span className="spin" />Starting your app, this can take a minute</span> : (
              <>
                <strong>{grows ? 'Your app appears here as it grows' : opened.why ? 'Your app didn’t start' : 'Your app isn’t running'}</strong>
                {!grows && opened.why && <pre>{opened.why}</pre>}
                {grows ? null : opened.start ? <button className="button main" onClick={start}>{opened.why ? 'Try again' : 'Start it'}</button>
                  : <span className="soft">It opens here as soon as the agent has something to try.</span>}
              </>
            )}
          </div>
        )}
      </div>
      {!theirs && <>
      {side?.is === 'inside' && live?.inside && <InsidePanel onSay={onSay} />}
      {live && game.is && side?.is === 'feel' && <FeelPanel session={session} busy={busy} onMake={onSay && ((words) => onSay(words, null))} />}
      {live && game.is && side?.is === 'tester' && <TesterPanel game={game} onSolve={onSay} onPlay={letPlay} />}
      {live && side?.is === 'style' && <StylePanel session={session} busy={busy} page={`${live.url}${live.loading ? ' loading' : ''}`} onSay={onSay} />}
      {onPhone && <Phone opened={onPhone.opened} qr={onPhone.opened?.ok ? onPhone.opened.state.qr ?? null : null} onSolve={(e) => void hand(cairvio.phone.solve(session, e.id)).catch(() => undefined)} onPlay={(w) => cairvio.phone.play(session, w)} onRoutes={() => cairvio.phone.routes(session)} onClear={() => void cairvio.phone.clear()} onStop={() => toSide(null)} onRetry={() => void toPhone()} onApk={expo ? () => toSide({ is: 'apk' }) : undefined} />}
      {side?.is === 'apk' && <Apk session={session} onPointed={onPointed} onBack={() => void toPhone()} onClose={() => toSide(null)} />}
      {side?.is === 'share' && <Share session={session} busy={busy} onClose={() => toSide(null)} />}
      {live && game.is && side?.is === 'real' && <RealPlayers session={session} again={played} onSeat={() => { if (game.back) game.on(); seat.hello(); }} onSolve={onSay} />}
      </>}
      </div>
      {(seat.stage === 'plays' || seat.stage === 'opening') && <SeatBar seat={seat} />}
      {!theirs && live && game.is && <GameBar game={game} side={side?.is ?? null} onSide={(is) => toSide(side?.is === is ? null : { is })} onPlay={letPlay} onSay={onSay} />}
    </section>
  );
}

/** The buttons of a drawing. The app keeps its place under it, and turns only when the person wants that. */
function DrawBar({ app, onStudio }: { app: AppState; onStudio: () => void }) {
  const { turning = false, views = 0, moved = false } = app;
  const turn = (to: boolean) => { if (to !== turning) void cairvio.app.drawn('turn'); };
  return (
    <>
      <span className={moved ? 'grow amber' : 'grow'} role="status" title={moved ? 'The size of your app changed, so your lines can lie beside what you mean.' : undefined}>
        {moved ? 'Check your lines' : turning ? 'Move it, then draw' : views ? 'Draw here too' : 'Hold Space to turn'}
      </span>
      {views > 0 && <span className="views" title="Each view goes along with the lines you drew on it. Undo takes the last one away.">{views === 1 ? '1 view kept' : `${views} views kept`}</span>}
      <div className="switch" role="group" aria-label="What the mouse does">
        <button aria-pressed={!turning} onClick={() => turn(false)}>Draw</button>
        <button aria-pressed={turning} title="Move your app, or hold Space while you draw" onClick={() => turn(true)}>Turn</button>
      </div>
      <button className="tool" aria-label="Open in the Studio" title="Take this screen into the Studio and change it there yourself" onClick={onStudio}><Icon name="studio" /></button>
      <button className="button small" onClick={() => void cairvio.app.drawn('undo')}>Undo</button>
      <button className="button small" onClick={() => void cairvio.app.drawn('stop')}>Cancel</button>
      <button className="button small main" onClick={() => void cairvio.app.drawn('done')}>Done</button>
    </>
  );
}

/** Turns what was made here into the program itself. Only for a project that says how, like Cairvio. */
function Make({ session, busy }: { session: string; busy: boolean }) {
  const [can, setCan] = useState(false);
  const [now, setNow] = useState<'' | 'busy' | 'ready'>('');
  const [why, setWhy] = useState('');
  useEffect(() => { void cairvio.live.makes(session).then(setCan); }, [session]);
  // what was built is not what is there anymore
  useEffect(() => { if (busy) setNow((n) => (n === 'ready' ? '' : n)); }, [busy]);
  if (!can) return null;
  const said = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
  const make = async () => { setNow('busy'); setWhy(''); const no = await cairvio.live.make(session).catch(said); setWhy(no ?? ''); setNow(no === null ? 'ready' : ''); };
  return (
    <div className="make">
      <span className="soft">{now === 'busy' ? 'Making your new Cairvio. This takes a few minutes, and you can go on meanwhile.' : now === 'ready' ? 'It is ready. Installing it closes this one, and your talks come back. This one stays on your desktop as “Cairvio (earlier)”.' : 'A live copy, with made-up projects.'}</span>
      {now === 'busy' ? <span className="spin" /> : now === 'ready' ? <button className="button small main" onClick={() => void cairvio.live.install(session).catch((e: unknown) => { setNow(''); setWhy(said(e)); })}>Install it</button>
        : <button className="button small" disabled={busy} onClick={() => void make()}>Make it my Cairvio</button>}
      {why && <details open><summary className="red">That didn’t work</summary><pre>{why}</pre></details>}
    </div>
  );
}
