import { useEffect, useMemo, useRef, useState, type PointerEvent as Point, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { changeReel, clipOf, clock, FRAMES, INSTRUMENTS, isFilm, LONGEST, NOISES, writeReel, type Clip, type Place, type Reel, type ReelAct, type ReelDo, type ReelTold, type Track, type Waves } from '../shared/reel';
import { wav } from '../shared/sound';
import type { Drawing, Like, Version } from '../shared/types';
import { Icon } from './Icon';
import { TAKES } from '../shared/like';
import { measure } from '../shared/listen';
import { Ask, leaveNote, Notes, readPicture, said, type Example } from './Notes';
import type { Sound } from './reelFile';
import './reel.css';
import { waitsFor } from '../shared/face';

const { cairvio } = window;
/** Where each drawing was, so the same moment of another version plays on when you go to it. */
const moments = new Map<string, { at: number; playing: boolean }>();
const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const NAMED: Record<Track['kind'], string> = { picture: 'Picture', title: 'Titles', music: 'Music', sound: 'Sound' };
const spanOf = (p: { from: number; to: number }) => `${clock(p.from, true)} to ${clock(p.to, true)}`;
/** A song or a sound that is shown as an example. It is only measured here: nothing of it is kept or sent. */
async function readSound(file: File): Promise<Example> {
  if (file.size > 100 << 20) throw Error('This is too long to listen to. Try one song.');
  const rate = 22050, read = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await file.arrayBuffer()).catch(() => { throw Error('This sound can’t be read here. Try an MP3 or WAV.'); });
  const all = new Float32Array(read.length), sides = read.numberOfChannels;
  for (let c = 0; c < sides; c++) { const s = read.getChannelData(c); for (let i = 0; i < all.length; i++) all[i]! += s[i]! / sides; }
  return { name: file.name, url: null, jpg: null, measured: measure(all, rate), lasts: { long: read.duration, piece: (from, to) => measure(all.subarray(from * rate, to * rate), rate) } };
}
const readAny = (file: File) => (file.type.startsWith('audio/') ? readSound(file) : readPicture(file));
/** What can be shown as an example for a part of it, or for the whole. */
const EXAMPLES = { picture: { takes: TAKES.picture, accept: 'image/*' }, sound: { takes: TAKES.sound, accept: 'audio/*' }, video: { takes: TAKES.video, accept: 'image/*,audio/*' } };

/**
 * A video or a piece of music: tracks under each other. Click a clip, or pull over a few seconds of one track, and say what should
 * change there or do it yourself. `slot`: the place at the top for its buttons.
 */
export function Timeline({ d, v, drawing, slot, onTrouble, onPick, onSession, onMade, notYet }: { /** Why it can't be used now. */ notYet?: string | undefined; /** It is for a talk that goes on already, so no new one starts. */ onMade?: ((files: { name: string; bytes: Uint8Array }[]) => Promise<void>) | undefined; d: Drawing; v: Version; drawing: boolean; slot: HTMLElement | null; onTrouble: (why: string) => void; onPick: (version: string) => void; onSession: (id: string) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [reel, setReel] = useState<Reel | null>(null);
  const [waves, setWaves] = useState<Waves | null>(null);
  const [at, setAt] = useState(moments.get(d.id)?.at ?? 0);
  const [playing, setPlaying] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [only, setOnly] = useState<number | null>(null);
  /** What is being made to save or to use, and how far it is. */
  const [making, setMaking] = useState<string | null>(null);
  const stopping = useRef<AbortController | null>(null), left = useRef(false);
  // who goes away halfway doesn't get it anymore
  useEffect(() => { left.current = false; return () => { left.current = true; stopping.current?.abort(); }; }, []);
  const asked = useRef(0), waiting = useRef<{ done: (s: Sound) => void; stop: (why: Error) => void } | null>(null);
  const notes = d.notes.filter((n) => n.version === v.id);
  const send = (m: ReelDo) => frame.current?.contentWindow?.postMessage(m, '*');
  const now = useRef({ only, stamp: v.stamp }), base = useRef(v.stamp);
  now.current = { only, stamp: v.stamp };

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data as ReelTold;
      if (m.cairvio === 'reel') {
        setReel(m.reel);
        base.current = now.current.stamp;
        setPlace((p) => { const c = clipOf(m.reel, p?.clip)?.clip; return !p || !m.reel.tracks.some((t) => t.id === p.track) ? null : p.clip === undefined ? p : c ? { ...p, from: c.from, to: c.to } : null; });
        if (!m.reel.tracks.some((t) => t.id === now.current.only)) { now.current.only = null; setOnly(null); }
        const was = moments.get(d.id);
        if (now.current.only !== null) send({ do: 'only', tracks: [now.current.only] });
        if (was) send(was.playing ? { do: 'play', from: was.at } : { do: 'seek', at: was.at });
      } else if (m.cairvio === 'waves') { setWaves(m.waves); if (m.missing.length) onTrouble('One of your own files has no sound in it, or can’t be played here.'); }
      else if (m.cairvio === 'broken') onTrouble('One of your own films can’t be played here, or not to its end. Take it out, or save it as an MP4 first.');
      else if (m.cairvio === 'time') { setAt(m.at); setPlaying(m.playing); moments.set(d.id, { at: m.at, playing: m.playing }); }
      else if (m.cairvio === 'sound') { if (m.nth === asked.current) { waiting.current?.done(m); waiting.current = null; } }
      else if (m.cairvio === 'trouble') { if (waiting.current) waiting.current.stop(Error(m.why)); else onTrouble(m.why); waiting.current = null; }
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [d.id, v.id]);

  const act = (a: ReelAct) => {
    if (!reel) return;
    if (making) { onTrouble('This is being made now. Change it when that is done.'); return; }
    try {
      const { reel: next, chosen } = changeReel(reel, a);
      setReel(next);
      if (a.do !== 'track') setPlace(chosen);
      send({ do: 'reel', reel: next });
      cairvio.studio.edit(d.id, v.id, writeReel(next), base.current).catch((e) => onTrouble(said(e)));
    } catch (e) { onTrouble(said(e)); }
  };
  const play = () => send(playing ? { do: 'pause' } : { do: 'play' });
  const hearOnly = (id: number) => { const next = only === id ? null : id; setOnly(next); send({ do: 'only', tracks: next === null ? null : [next] }); };
  const soundOf = (tracks: number[] | null) => new Promise<Sound>((done, stop) => { const late = setTimeout(() => { waiting.current = null; stop(Error('The sound could not be made.')); }, 60_000), signal = stopping.current?.signal; signal?.addEventListener('abort', () => { clearTimeout(late); waiting.current = null; stop(signal.reason as Error); }, { once: true }); waiting.current = { done: (s) => { clearTimeout(late); done(s); }, stop: (why) => { clearTimeout(late); stop(why); } }; send({ do: 'sound', tracks, nth: ++asked.current }); });
  const film = async () => (await import('./reelFile')).filmWithSound(d.id, v.id, reel!, await soundOf(null).then((s) => { still(); setMaking('Making the video, 0%'); return s; }), (n) => setMaking(`Making the video, ${Math.round(n * 100)}%`), stopping.current!.signal);
  const make = async (what: string, run: () => Promise<unknown>) => { const mine = stopping.current = new AbortController(); send({ do: 'pause' }); setMaking(what); try { await run(); } catch (e) { if (!mine.signal.aborted) onTrouble(said(e)); } finally { stopping.current = null; if (!left.current) setMaking(null); } };
  /** After each wait: whether the person stopped it. */
  const still = () => stopping.current?.signal.throwIfAborted();
  const save = () => make('Making the sound', async () => {
    if (reel!.frame) { const f = await film(); still(); await cairvio.studio.keepFilm(d.id, f.bytes, f.kind, v.id); return; }
    const s = await soundOf(null);
    still();
    await cairvio.studio.keepFilm(d.id, wav(s.left, s.right, s.rate), 'wav', v.id);
  });
  const use = () => make('Making the sound', async () => {
    const files: { name: string; bytes: Uint8Array }[] = [], whole = await soundOf(null);
    files.push({ name: 'sound.wav', bytes: wav(whole.left, whole.right, whole.rate) });
    for (const t of reel!.tracks) if (t.on && (t.kind === 'music' || t.kind === 'sound')) { const s = await soundOf([t.id]); still(); files.push({ name: `track-${t.id}-${t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}.wav`, bytes: wav(s.left, s.right, s.rate) }); }
    if (reel!.frame) { const f = await film(); files.push({ name: `video.${f.kind}`, bytes: f.bytes }); }
    still();
    if (onMade) await onMade(files); else onSession(await cairvio.studio.build(d.id, v.id, files));
  });

  // the three beside it, or what it was before the last change
  const round = d.rounds.find((r) => r.versions.some((x) => x.id === v.id)), before = round && !round.three ? d.rounds.flatMap((r) => r.versions).find((x) => x.id === round.from) : undefined;
  const after = round ? d.rounds.filter((r) => !r.three && r.from === v.id).at(-1)?.versions[0] : undefined;
  const beside: [Version, string][] = before ? [[before, 'Before'], [v, 'Now']] : after ? [[v, 'Before'], [after, 'Now']] : (round?.versions ?? []).map((x) => [x, x.name]);
  const src = useMemo(() => `cairvio-drawing://${d.id}/${v.id}?s=${v.stamp}`, [d.id, v.id, v.stamp]);
  const track = reel?.tracks.find((t) => t.id === place?.track), found = reel ? clipOf(reel, place?.clip) : null;
  const noteAt = (part: string, at: number[]) => (text: string, go: boolean, like?: Like) => leaveNote(d, { version: v.id, part, at, text, ...(like ? { like } : {}) }, go, onTrouble);
  const partOf = (p: Place) => `${track!.name}, ${spanOf(p)}`;

  const keys = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, select, iframe')) return;
    if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); play(); }
    else if (e.key === 'Escape') setPlace(null);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && place) { e.preventDefault(); act({ do: 'remove', at: place }); }
  };
  return (
    <div className="desk reel" onKeyDown={keys} tabIndex={-1}>
      {slot && createPortal(
        <>
          {beside.length > 1 && <div className="switch" role="group" aria-label="Compare">{beside.map(([x, label]) => <button key={x.id} aria-pressed={x.id === v.id} title={x.idea} onClick={() => onPick(x.id)}>{label}</button>)}</div>}
          <button className="button quiet" disabled={!waves || making !== null} onClick={() => void save()}>{d.shape === 'video' ? 'Save as video' : 'Save as sound'}</button>
          <button className="button main" disabled={!waves || waitsFor(d, v.id) || making !== null || Boolean(notYet)} title="Puts it in your project, with a session" onClick={() => void use()}>{notYet ?? 'Use this one'}</button>
        </>, slot)}
      <div className="reel-main">
        <div className={`reel-seen ${reel && !reel.frame ? 'only-sound' : ''}`}><iframe ref={frame} key={v.stamp} src={src} sandbox="allow-scripts" allow="autoplay" title={v.name} tabIndex={-1} /></div>
        {making && <p className="reel-making" role="status"><span className="spin" />{making}<button className="more" onClick={() => stopping.current?.abort()}>Stop</button></p>}
        <div className="reel-play">
          <button className="button" onClick={play} disabled={!waves}><Icon name={playing ? 'pause' : 'run'} size={14} />{playing ? 'Pause' : waves ? 'Play' : 'Making the sound'}</button>
          <span className="reel-clock">{clock(at)} of {clock(reel?.long ?? 0)}</span>
          {place && <button className="button quiet" disabled={!waves} onClick={() => send({ do: 'play', from: place.from, to: place.to })}>Play only this piece</button>}
        </div>
        {reel && <Tracks reel={reel} waves={waves} at={at} place={place} only={only} notes={notes.map((n, i) => ({ n: i + 1, at: n.at }))} files={(f) => `cairvio-drawing://${d.id}/${f}`} strip={`cairvio-drawing://${d.id}/${v.id}?strip&s=${v.stamp}`} onPlace={setPlace} onSeek={(t) => send({ do: 'seek', at: t })} onOnly={hearOnly} act={act} />}
      </div>
      <aside className="side-of" aria-label="Change it">
        {reel && place && track ? (
          <div className="part-of" key={`${place.track} ${place.clip ?? place.from}`}>
            <h2><span className="name">{found ? found.clip.name : track.name}</span><button className="tool" onClick={() => setPlace(null)} aria-label="Let go of this"><Icon name="close" size={14} /></button></h2>
            <Between place={place} long={reel.long} onSet={(from, to) => (found ? act({ do: 'trim', clip: found.clip.id, ...(from !== place.from ? { from } : {}), ...(to !== place.to ? { to } : {}) }) : setPlace({ ...place, from, to }))} />
            <Ask d={d} drawing={drawing} {...EXAMPLES[track.kind === 'picture' || track.kind === 'title' ? 'picture' : 'sound']} read={readAny} onTrouble={onTrouble}
              onNote={noteAt(found ? `${found.clip.name}, ${spanOf(place)}` : partOf(place), [place.track, place.from, place.to, ...(place.clip === undefined ? [] : [place.clip])])} />
            <h3>Or do it yourself</h3>
            <div className="hand">
              {track.kind !== 'title' && (track.kind !== 'picture' || (found && 'shot' in found.clip && found.clip.file && isFilm(found.clip.file))) && <><button className="button" onClick={() => act({ do: 'loud', at: place, by: 1 / 1.3 })}>Quieter</button><button className="button" onClick={() => act({ do: 'loud', at: place, by: 1.3 })}>Louder</button></>}
              <button className="button" onClick={() => act({ do: 'shift', at: place, by: -0.5 })}>Earlier</button><button className="button" onClick={() => act({ do: 'shift', at: place, by: 0.5 })}>Later</button>
              <button className="button" onClick={() => act({ do: 'copy', at: place })}>Copy</button><button className="button" onClick={() => act({ do: 'remove', at: place })}>{found ? 'Remove' : 'Silence it'}</button>
            </div>
            {found && <OneClip key={found.clip.id} clip={found.clip} act={act} />}
            <OneTrack track={track} act={act} />
          </div>
        ) : (
          <>
            <div className="words"><strong>{v.name}</strong><p className="soft">{v.idea}</p><p className="soft">Click a piece to change it, or pull over a few seconds of one track. Pull a chosen piece to move it.</p></div>
            <div className="part-of"><Ask d={d} drawing={drawing} {...EXAMPLES[d.shape === 'video' ? 'video' : 'sound']} read={readAny} onTrouble={onTrouble} onNote={noteAt('The whole of it', [])} label="What should change in all of it?" /></div>
            {reel && <Add d={d} reel={reel} at={at} act={act} onTrouble={onTrouble} />}
          </>
        )}
        {(v.back ?? 0) > 0 && <div className="choices"><button className="button" disabled={making !== null} onClick={() => void cairvio.studio.undo(d.id, v.id)}><Icon name="undo" size={14} />Undo</button></div>}
        <Notes d={d} notes={notes} />
      </aside>
    </div>
  );
}

/** From when to when, in seconds: the way in without a mouse. */
function Between({ place, long, onSet }: { place: Place; long: number; onSet: (from: number, to: number) => void }) {
  const field = (label: string, value: number, set: (n: number) => void) => (
    <label>{label}<input key={value} type="number" min={0} max={long} step={0.1} defaultValue={Math.round(value * 100) / 100} onBlur={(e) => { const n = Number(e.currentTarget.value); if (Number.isFinite(n) && Math.abs(n - value) > 0.004) set(Math.min(long, Math.max(0, n))); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
  );
  return <div className="between">{field('From', place.from, (n) => { if (n < place.to - 0.09) onSet(n, place.to); })}{field('to', place.to, (n) => { if (n > place.from + 0.09) onSet(place.from, n); })}<span className="soft">sec</span></div>;
}

const FADES: [string, number][] = [['At once', 0], ['Short', 0.5], ['Slow', 2]];
/** Buttons of which one is on. */
function Pick<T extends string | number>({ label, all, value, onSet }: { label: string; all: readonly (readonly [string, T])[]; value: T | undefined; onSet: (v: T) => void }) {
  return <><h3>{label}</h3><div className="made-of" role="group" aria-label={label}>{all.map(([name, x]) => <button key={x} className="button" aria-pressed={value === x} onClick={() => onSet(x)}>{name}</button>)}</div></>;
}
function OneClip({ clip: c, act }: { clip: Clip; act: (a: ReelAct) => void }) {
  const set = (x: Extract<ReelAct, { do: 'set' }>['set']) => act({ do: 'set', clip: c.id, set: x });
  const near = (n: number) => FADES.reduce((a, b) => (Math.abs(b[1] - n) < Math.abs(a[1] - n) ? b : a))[1];
  return (
    <>
      {'text' in c && (
        <>
          <input key={c.text} defaultValue={c.text} maxLength={160} aria-label="Words" onBlur={(e) => { const text = e.currentTarget.value.trim(); if (text && text !== c.text) set({ text, name: text.slice(0, 60) }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          <Pick label="Size" all={[['Small', 'small'], ['Medium', 'medium'], ['Big', 'big']] as const} value={c.size} onSet={(size) => set({ size })} />
          <Pick label="Place" all={[['Top', 'top'], ['Middle', 'middle'], ['Bottom', 'bottom']] as const} value={c.place} onSet={(place) => set({ place })} />
          <h3>Colour</h3>
          <div className="paints"><label style={{ background: c.colour }} title="Colour of the words"><input key={c.colour} type="color" aria-label="Colour of the words" defaultValue={c.colour} onBlur={(e) => { if (e.currentTarget.value !== c.colour) set({ colour: e.currentTarget.value }); }} /></label></div>
        </>
      )}
      {'move' in c && <Pick label="How the camera moves" all={[['Still', 'still'], ['Closer', 'closer'], ['Away', 'away'], ['Left', 'left'], ['Right', 'right']] as const} value={c.move} onSet={(move) => set({ move })} />}
      {'sound' in c && c.sound && <Pick label="How high" all={[['Lower', 0.7], ['As it is', 1], ['Higher', 1.4]] as const} value={c.pitch as 0.7 | 1 | 1.4} onSet={(pitch) => set({ pitch })} />}
      <Pick label="How it comes in" all={FADES} value={near(c.fadeIn)} onSet={(fadeIn) => set({ fadeIn })} />
      <Pick label="How it goes" all={FADES} value={near(c.fadeOut)} onSet={(fadeOut) => set({ fadeOut })} />
    </>
  );
}
function OneTrack({ track: t, act }: { track: Track; act: (a: ReelAct) => void }) {
  if (t.kind === 'picture' || t.kind === 'title') return null;
  const set = (x: Extract<ReelAct, { do: 'track' }>['set']) => act({ do: 'track', track: t.id, set: x });
  const slide = (label: string, key: 'loud' | 'side' | 'room', min: number, max: number) => {
    const say = (e: { currentTarget: HTMLInputElement }) => { const n = Number(e.currentTarget.value); if (n !== t[key]) set({ [key]: n }); };
    return <label className="wait" key={key}><span>{label}</span><input key={t[key]} type="range" min={min} max={max} step="any" defaultValue={t[key]} onPointerUp={say} onKeyUp={(e) => { if (e.key.startsWith('Arrow')) say(e); }} /></label>;
  };
  return (
    <>
      <h3>All of {t.name}</h3>
      <div className="tune">{slide('Loudness', 'loud', 0, 2)}{slide('Left, right', 'side', -1, 1)}{slide('Echo', 'room', 0, 1)}
        {t.kind === 'music' && t.instrument !== 'drums' && <label className="wait"><span>Played by</span><select value={t.instrument} onChange={(e) => set({ instrument: e.target.value as typeof t.instrument })}>{INSTRUMENTS.filter((i) => i !== 'drums').map((i) => <option key={i} value={i}>{upper(i)}</option>)}</select></label>}
      </div>
    </>
  );
}

function Add({ d, reel, at, act, onTrouble }: { d: Drawing; reel: Reel; at: number; act: (a: ReelAct) => void; onTrouble: (why: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const bring = async (f: File) => {
    setBusy(true);
    try {
      if (f.size > 300 << 20) throw Error('This file is too big. Take one under 300 MB.');
      const film = f.type.startsWith('video/'), heard = f.type.startsWith('audio/');
      if (film && !reel.frame) throw Error('This is only music. A picture or film goes in a video.');
      const long = film || heard ? await lengthOf(f) : 4;
      const kept = await cairvio.studio.bring(d.id, new Uint8Array(await f.arrayBuffer()), f.name);
      act({ do: 'file', at, file: kept, name: f.name.replace(/\.\w+$/, '').slice(0, 60) || 'My file', long });
    } catch (e) { onTrouble(said(e)); } finally { setBusy(false); }
  };
  return (
    <div className="part-of">
      <h3>Add at {clock(at, true)}</h3>
      <div className="hand">
        {reel.frame && <button className="button" onClick={() => act({ do: 'title', at, text: 'Your words' })}>Words</button>}
        <button className="button" disabled={busy} onClick={() => file.current?.click()}>{busy ? <span className="spin" /> : null}My own file</button>
      </div>
      {reel.frame && <p className="soft">The agent sees your own pictures and films when it changes the video.</p>}
      <input ref={file} type="file" hidden accept={`audio/*${reel.frame ? ',video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp,image/gif' : ''}`} onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void bring(f); }} />
      <label className="wait"><span>A sound</span><select value="" onChange={(e) => act({ do: 'noise', at, sound: e.target.value as (typeof NOISES)[number] })}><option value="" disabled>Choose one</option>{NOISES.map((n) => <option key={n} value={n}>{upper(n)}</option>)}</select></label>
    </div>
  );
}
/** How many seconds a film or sound lasts. The window may not play a file itself, so this reads what the file says. */
async function lengthOf(f: File): Promise<number> {
  const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny');
  const long = await new Input({ formats: ALL_FORMATS, source: new BlobSource(f) }).computeDuration().catch(() => 0);
  if (!long) throw Error('This file can’t be played here. Try an MP4, MP3 or WAV.');
  return Math.min(LONGEST, long);
}

interface TracksProps { reel: Reel; waves: Waves | null; at: number; place: Place | null; only: number | null; notes: { n: number; at: number[] }[]; files: (f: string) => string; /** All shots under each other in one picture. */ strip: string; onPlace: (p: Place | null) => void; onSeek: (t: number) => void; onOnly: (id: number) => void; act: (a: ReelAct) => void }
/** What a pull with the mouse does: mark seconds, move a chosen clip, or pull one of its ends. */
type Pull = { kind: 'mark' | 'move' | 'start' | 'end' | 'seek'; track: number; clip: Clip | null; x: number; from: number; far: boolean };
function Tracks({ reel, waves, at, place, only, notes, files, strip, onPlace, onSeek, onOnly, act }: TracksProps) {
  const lane = useRef<HTMLDivElement>(null), pull = useRef<Pull | null>(null);
  /** What it will be when the mouse is let go. */
  const [ghost, setGhost] = useState<{ track: number; from: number; to: number } | null>(null);
  const share = (t: number) => `${(t / reel.long) * 100}%`;
  const when = (e: Point) => { const b = lane.current!.getBoundingClientRect(); return Math.min(reel.long, Math.max(0, ((e.clientX - b.left) / b.width) * reel.long)); };
  const step = [1, 2, 5, 10, 15, 30].find((s) => reel.long / s <= 10) ?? 30;
  /** Lands on what is close: an end of a clip, or where it plays now. */
  const snap = (t: number, but?: number) => { const near = 6 / (lane.current?.clientWidth ?? 800) * reel.long; let best = t, far = near; for (const x of [0, reel.long, at, ...reel.tracks.flatMap((k) => k.clips.flatMap((c) => (c.id === but ? [] : [c.from, c.to])))]) if (Math.abs(x - t) < far) { best = x; far = Math.abs(x - t); } return Math.round(best * 100) / 100; };

  const down = (e: Point, track: number, kind: Pull['kind'], clip: Clip | null) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.stopPropagation();
    const t = when(e);
    pull.current = { kind: kind === 'mark' && clip && clip.id === place?.clip ? 'move' : kind, track, clip, x: e.clientX, from: t, far: false };
    if (kind === 'seek') onSeek(t);
  };
  const spanNow = (e: Point, p: Pull) => {
    const t = when(e), c = p.clip;
    if (p.kind === 'mark') { const a = snap(p.from), b = snap(t); return { from: Math.min(a, b), to: Math.max(a, b) }; }
    if (p.kind === 'start') return { from: Math.min(c!.to - 0.1, snap(t, c!.id)), to: c!.to };
    if (p.kind === 'end') return { from: c!.from, to: Math.max(c!.from + 0.1, snap(t, c!.id)) };
    const long = c!.to - c!.from, from = Math.min(reel.long - long, Math.max(0, snap(c!.from + t - p.from, c!.id)));
    return { from, to: from + long };
  };
  const move = (e: Point) => {
    const p = pull.current;
    if (!p) return;
    if (p.kind === 'seek') { onSeek(when(e)); return; }
    if (!p.far && Math.abs(e.clientX - p.x) < 5) return;
    p.far = true;
    setGhost({ track: p.track, ...spanNow(e, p) });
  };
  const up = (e: Point) => {
    const p = pull.current;
    pull.current = null; setGhost(null);
    if (!p || p.kind === 'seek') return;
    if (!p.far) { onPlace(p.clip ? { track: p.track, from: p.clip.from, to: p.clip.to, clip: p.clip.id } : null); onSeek(p.from); return; }
    const s = spanNow(e, p);
    if (p.kind === 'mark') { if (s.to - s.from >= 0.1) { onPlace({ track: p.track, ...s }); onSeek(s.from); } }
    else if (p.kind === 'move') act({ do: 'shift', at: { track: p.track, from: p.clip!.from, to: p.clip!.to, clip: p.clip!.id }, by: s.from - p.clip!.from });
    else act({ do: 'trim', clip: p.clip!.id, ...(p.kind === 'start' ? { from: s.from } : { to: s.to }) });
  };
  const pulls = { onPointerMove: move, onPointerUp: up, onPointerCancel: () => { pull.current = null; setGhost(null); } };
  return (
    <div className="reel-tracks" role="group" aria-label="Tracks">
      <div className="reel-row ruler"><span /><div ref={lane} className="lane" onPointerDown={(e) => down(e, 0, 'seek', null)} {...pulls}>{Array.from({ length: Math.ceil(reel.long / step) }, (_, i) => <span key={i} style={{ left: share(i * step) }}>{clock(i * step)}</span>)}</div></div>
      <div className="reel-rows">
        {reel.tracks.map((t) => {
          const marked = place?.track === t.id ? place : null, seen = ghost?.track === t.id ? ghost : null, off = only === null ? !t.on : (t.kind === 'music' || t.kind === 'sound') && only !== t.id;
          return (
            <div key={t.id} className={`reel-row is-${t.kind} ${off ? 'off' : ''}`}>
              <div className="head"><span className="who" title={t.name}>{t.name}</span><small>{t.kind === 'picture' ? `${t.clips.length} ${t.clips.length === 1 ? 'shot' : 'shots'}` : NAMED[t.kind]}</small>
                <span className="acts">
                  {(t.kind === 'music' || t.kind === 'sound') && <button className="tool" aria-pressed={only === t.id} title={`Hear only ${t.name}`} aria-label={`Hear only ${t.name}`} onClick={() => onOnly(t.id)}><Icon name="ear" size={14} /></button>}
                  <button className="tool" aria-pressed={!t.on} title={t.on ? `Switch ${t.name} off` : `Switch ${t.name} on`} aria-label={t.on ? `Switch ${t.name} off` : `Switch ${t.name} on`} onClick={() => act({ do: 'track', track: t.id, set: { on: !t.on } })}><Icon name={t.kind === 'picture' || t.kind === 'title' ? (t.on ? 'see' : 'unseen') : t.on ? 'sound' : 'mute'} size={14} /></button>
                </span>
              </div>
              <div className="lane" onPointerDown={(e) => down(e, t.id, 'mark', null)} {...pulls}>
                {t.clips.map((c) => (
                  <button key={c.id} className="clip" aria-pressed={place?.clip === c.id} aria-label={`${c.name}, ${spanOf(c)}`} style={{ left: share(c.from), width: `max(3px, calc(${share(c.to - c.from)} - 2px))` }}
                    onPointerDown={(e) => down(e, t.id, 'mark', c)} aria-keyshortcuts="ArrowLeft ArrowRight"
                    onKeyDown={(e) => { const here = { track: t.id, from: c.from, to: c.to, clip: c.id }, by = e.key === 'ArrowLeft' ? -.5 : e.key === 'ArrowRight' ? .5 : 0; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPlace(here); } else if (by) { e.preventDefault(); act({ do: 'shift', at: here, by }); } }}>
                    <Face clip={c} reel={reel} waves={waves?.[t.id]} files={files} strip={strip} />
                    {place?.clip === c.id && <><i className="end start" onPointerDown={(e) => down(e, t.id, 'start', c)} /><i className="end" onPointerDown={(e) => down(e, t.id, 'end', c)} /></>}
                  </button>
                ))}
                {(seen ?? (marked && marked.clip === undefined ? marked : null)) && <span className="marked" style={{ left: share((seen ?? marked!).from), width: share((seen ?? marked!).to - (seen ?? marked!).from) }} />}
                {notes.filter((n) => n.at[0] === t.id).map((n) => <b key={n.n} className="pin" style={{ left: share(n.at[2] ?? 0) }}>{n.n}</b>)}
              </div>
            </div>
          );
        })}
        <div className="reel-now" aria-hidden="true"><i style={{ left: share(at) }} /></div>
      </div>
    </div>
  );
}

function Face({ clip: c, reel, waves, files, strip }: { clip: Clip; reel: Reel; waves: number[] | undefined; files: (f: string) => string; strip: string }): ReactNode {
  if ('shot' in c) {
    const f = FRAMES[reel.frame ?? 'wide'], style = { aspectRatio: `${f.width} / ${f.height}` };
    const all = Object.keys(reel.shots), nth = c.shot ? all.indexOf(c.shot) : -1;
    return <>{nth >= 0 ? <span className="strip" style={{ backgroundImage: `url("${strip}")`, backgroundSize: `auto ${all.length * 100}%`, backgroundPosition: `0 ${all.length > 1 ? (nth / (all.length - 1)) * 100 : 0}%` }} /> : c.file && !isFilm(c.file) ? <img src={files(c.file)} alt="" style={style} draggable={false} /> : null}<span className="says">{c.name}</span></>;
  }
  if ('text' in c) return <span className="says">{c.text}</span>;
  if (!waves) return <span className="says">{c.name}</span>;
  const a = Math.floor((c.from / reel.long) * waves.length), part = waves.slice(a, Math.max(a + 1, Math.ceil((c.to / reel.long) * waves.length))), top = Math.max(0.05, ...waves);
  return <><svg viewBox={`0 0 ${part.length} 40`} preserveAspectRatio="none" aria-hidden="true"><path d={part.map((x, i) => { const h = Math.max(0.6, (x / top) * 17); return `M${i + 0.5} ${20 - h}V${20 + h}`; }).join('')} /></svg><span className="says">{c.name}</span></>;
}
