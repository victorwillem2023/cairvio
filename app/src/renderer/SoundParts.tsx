import { useMemo } from 'react';
import { areasOf, belowAll, finds, MANY, placesIn, type Part as Some } from '../shared/soundparts';
import { listed, placesOf, readable, type Sound } from '../shared/sounds';
import type { Placed } from '../shared/tale';
import { Face } from './Face';
import type { Sounds } from './SoundPick';
import { isSilent, SoundStrip, type Part } from './SoundStrip';
import { Wave } from './Wave';

/** What the person looks at in a game with many sounds. It stays while they are in one moment. */
export interface Look { find: string; only: 'all' | 'silent' | 'missing'; place: string; area: string; /** The long lists that the person opened whole. */ more: string[] }
export const START: Look = { find: '', only: 'all', place: '', area: '', more: [] };
/** Something says this name and there is no file. */
export const unmade = (s: Sounds, name: string) => name !== '' && name !== 'none' && !s.by(name)?.file;
/** Which sound of a scene to open: the one that is still to be made, when that is what the person goes through. */
export const partOf = (s: Sounds, look: Look, x: Placed, or: Part): Part => (look.only !== 'missing' ? or : unmade(s, x.sound) ? 'sound' : unmade(s, x.under) ? 'under' : or);
type Long = { id: string; look: Look; onLook: (l: Look) => void };

/** The first so many of a long list, and the rest when the person asks. */
function first<T>(all: T[], most: number, by?: Long) {
  const long = by && !by.look.more.includes(by.id) && all.length > most * 1.5; // a button for the last few would only be in the way
  return { some: long ? all.slice(0, most) : all, rest: long && <button className="button small quiet s-more" onClick={() => by.onLook({ ...by.look, more: [...by.look.more, by.id] })}>Show {all.length - most} more</button> };
}

export function Moments({ s, all, long, onOpen }: { s: Sounds; long?: Long; all: Sound[]; onOpen: (name: string) => void }) {
  const { some, rest } = first(all, MANY, long);
  return <><div className="s-moments">{some.map((x) => { const where = placesOf(x.used); return (
    <button key={x.name} className={`s-moment ${x.file ? '' : 'none'}`} onClick={() => onOpen(x.name)}>{x.file ? <Wave id={x.name} mark={`${x.name} ${x.mark!}`} get={s.get(x.name)} /> : <span className="s-gap">Not made yet</span>}
      <strong>{readable(x.name)}</strong><span className="soft">{where.length ? listed(where, 2) : 'Not used yet'}</span></button>); })}</div>{rest}</>;
}

/** The parts of the game to choose from, each with how much is still to do in it. */
function Parts<T>({ label, long, parts, now, open, onPick }: { label: string; long: Long; parts: Some<T>[]; now: Some<T>; open: (it: T) => boolean; onPick: (name: string) => void }) {
  const { some, rest } = first(parts, 40, long);
  return <div className="s-parts" role="group" aria-label={label}>{[...some, ...(some.includes(now) ? [] : [now])].map((p) => { const left = p.all.filter(open).length; return <button key={p.name} aria-pressed={p === now} onClick={() => onPick(p.name)}>{p.name}{left > 0 && <span>{left} to do</span>}</button>; })}{rest}</div>;
}

/** A game with more than fits on one page: a part of it at a time, or what the person looks for in all of it. */
export function AllParts({ s, scenes, moments, story, look, onLook, onScene, onSound }: { s: Sounds; scenes: Placed[]; moments: Sound[]; /** The whole story, when that fits. */ story: React.ReactNode; look: Look; onLook: (l: Look) => void; onScene: (key: string, part: Part, row: string[]) => void; onSound: (name: string) => void }) {
  const places = useMemo(() => placesIn(scenes), [scenes]), low = useMemo(() => belowAll(scenes), [scenes]), areas = moments.length > MANY ? areasOf(moments) : [{ name: '', all: moments }];
  const half = (x: Placed) => unmade(s, x.sound) || unmade(s, x.under), missing = (x: Sound) => !x.file;
  const place = places.find((p) => p.name === look.place) ?? places[0], area = areas.find((a) => a.name === look.area) ?? areas[0];
  const typed = look.find.trim(), looking = typed !== '' || look.only !== 'all';
  const foundScenes = !looking ? [] : scenes.filter((x) => (look.only === 'all' || (look.only === 'silent' ? isSilent(x) : half(x))) && finds(typed, x.title, x.place, x.hear, ...[x.sound, x.under].filter((n) => n !== 'none')));
  const foundSounds = !looking || look.only === 'silent' ? [] : moments.filter((x) => (look.only === 'all' || missing(x)) && finds(typed, x.name, ...placesOf(x.used)));
  const silent = scenes.filter(isSilent).length, gone = scenes.filter(half).length + moments.filter(missing).length;
  const long = (id: string) => ({ id, look, onLook }), found = `${look.only} ${typed}`;
  const kinds: [Look['only'], string][] = [['all', 'All'], ...(silent || look.only === 'silent' ? [['silent', `Still silent, ${silent}`] as [Look['only'], string]] : []), ...(gone || look.only === 'missing' ? [['missing', `Not made yet, ${gone}`] as [Look['only'], string]] : [])];
  return <>
    <div className="s-find"><input type="search" aria-label="Find a scene or a sound" placeholder="Find a scene or a sound" value={look.find} onChange={(e) => onLook({ ...look, find: e.target.value })} />
      {kinds.length > 1 && <div className="switch" role="group" aria-label="What to show">{kinds.map(([only, say]) => <button key={only} aria-pressed={look.only === only} onClick={() => onLook({ ...look, only })}>{say}</button>)}</div>}</div>
    {looking ? <>
      {foundScenes.length > 0 && <section><h2>{foundScenes.length === 1 ? '1 scene' : `${foundScenes.length} scenes`}</h2><Found long={long(`scenes ${found}`)} all={foundScenes} onOpen={(x) => onScene(x.key, partOf(s, look, x, 'sound'), foundScenes.map((y) => y.key))} /></section>}
      {foundSounds.length > 0 && <section><h2>While you play</h2><Moments long={long(`sounds ${found}`)} s={s} all={foundSounds} onOpen={onSound} /></section>}
      {!foundScenes.length && !foundSounds.length && <p className="soft" role="status">{typed ? 'Nothing here has these words.' : 'Nothing left here.'}</p>}
    </> : <>
      {story ?? (place && <section>{places.length > 1 && <h2>The story</h2>}{places.length > 1 && <Parts label="Places in the story" long={long('places')} parts={places} now={place} open={(x) => isSilent(x) || half(x)} onPick={(name) => onLook({ ...look, place: name })} />}
        <SoundStrip key={place.name} {...{ s }} way={place.all} low={place.all.map((x) => low.get(x.key)!)} title={place.name} say="Play this part" onOpen={(key, part) => onScene(key, part, place.all.map((x) => x.key))} /></section>)}
      {area && moments.length > 0 && <section><h2>While you play</h2>{areas.length > 1 && <Parts label="Parts of the game" long={long('areas')} parts={areas} now={area} open={missing} onPick={(name) => onLook({ ...look, area: name })} />}<Moments long={long(`area ${area.name}`)} s={s} all={area.all} onOpen={onSound} /></section>}
    </>}
  </>;
}

function Found({ all, long, onOpen }: { all: Placed[]; long: Long; onOpen: (x: Placed) => void }) {
  const { some, rest } = first(all, MANY, long);
  return <><div className="s-moments">{some.map((x) => <button key={x.key} className="s-moment" onClick={() => onOpen(x)}><span className="s-face"><Face s={x} /></span><strong>{x.title}</strong><span className="soft">{[x.place, x.hear].filter(Boolean).join('. ')}</span></button>)}</div>{rest}</>;
}
