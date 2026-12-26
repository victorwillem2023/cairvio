import { useEffect, useState } from 'react';
import { FAMILIES, isRecorded, readable, ROOMS, withInstruments, type Band, type Song } from '../shared/sounds';
import { hear, hush } from './hear';
import { said } from './Studio';

const { cairvio } = window;

/** The recorded instruments on this computer. While they are fetched it looks again and again, also when another page began it. */
function useBand() {
  const [band, setBand] = useState<Band | null>(null);
  useEffect(() => {
    let here = true, next: ReturnType<typeof setTimeout> | undefined;
    const look = () => void cairvio.sounds.band().then((b) => { if (!here) return; setBand(b); if (!b.there) next = setTimeout(look, b.far === undefined ? 3000 : 400); }, () => undefined);
    look();
    return () => { here = false; clearTimeout(next); };
  }, []);
  return [band, setBand] as const;
}

/** Asks once for the instruments. It costs a download, so the person decides. */
export function Fetch({ onWhy }: { onWhy: (why: string) => void }) {
  const [band, setBand] = useBand(), [asked, setAsked] = useState(false);
  if (!band || band.there) return null;
  const get = () => { setAsked(true); onWhy(''); cairvio.sounds.getBand().then(setBand, (e: unknown) => onWhy(said(e))).finally(() => setAsked(false)); };
  const busy = asked || band.far !== undefined;
  return (
    <div className="s-fetch"><p>Music can be played by recorded instruments, such as a cello, a harp or a piano. They are fetched once, 76 MB for all your projects. You may use them in games you sell.</p>
      {busy ? <label className="soft">Fetching the instruments<progress max={1} value={band.far ?? 0} /></label> : <button type="button" className="button small" onClick={get}>Get the instruments</button>}</div>
  );
}

interface Keeps { keep: (name: string, song: Song) => Promise<boolean>; get: (name: string) => () => Promise<Uint8Array>; setWhy: (why: string) => void }
/** Who plays a song, and where. Each change is made at once and heard, and the one before it can be put back. */
export function Players({ s, name, song }: { s: Keeps; name: string; song: Song }) {
  const [band] = useBand(), [busy, setBusy] = useState(false);
  if (!band) return null;
  const real = isRecorded(song, band.all), other = real ? null : withInstruments(song);
  if (!real && !other) return null;
  if (!band.there) return song.loop ? null /* it stands with the three to choose from */ : <Fetch onWhy={s.setWhy} />;
  const use = async (to: Song) => {
    hush(); setBusy(true);
    const ok = await s.keep(name, to);
    setBusy(false);
    if (ok) hear(`stage ${name}`, s.get(name), to.loop).catch((e: unknown) => s.setWhy(said(e)));
  };
  if (other) return <div className="s-who"><button className="button small" disabled={busy} onClick={() => void use(other)}>{busy && <span className="spin" />}{busy ? 'They are playing it' : 'Play it with recorded instruments'}</button></div>;
  const track = (i: number, how: Partial<Song['tracks'][number]>) => void use({ ...song, tracks: song.tracks.map((t, k) => (k === i ? { ...t, ...how } : t)) });
  return (
    <fieldset className="s-who" disabled={busy}><legend>Who plays{busy && <span className="soft"><span className="spin" />Playing it again</span>}</legend>
      {song.tracks.map((t, i) => {
        const drums = band.all.find((p) => p.id === t.sound)?.family === 'drums', label = t.name ?? (t.role ? readable(t.role) : `Track ${i + 1}`);
        return (
          <div key={i}><label>{label}<select value={t.sound} onChange={(e) => track(i, { sound: e.target.value })}>
            {Object.entries(FAMILIES).filter(([f]) => (f === 'drums') === drums).map(([f, title]) => <optgroup key={f} label={title}>{band.all.filter((p) => p.family === f).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</optgroup>)}</select></label>
            <label>How loud<select value={String(t.volume ?? .7)} onChange={(e) => track(i, { volume: Number(e.target.value) })}>{[...new Set([.35, .5, .7, .85, 1, t.volume ?? .7])].sort((a, b) => a - b).map((v) => <option key={v} value={String(v)}>{({ 0.35: 'Very soft', 0.5: 'Softer', 0.7: 'Normal', 0.85: 'Louder', 1: 'Loudest' } as Record<number, string>)[v] ?? `${Math.round(v * 100)}%`}</option>)}</select></label></div>
        );
      })}
      <div><label>Where they play<select value={song.room ?? 'hall'} onChange={(e) => void use({ ...song, room: e.target.value })}>{Object.entries(ROOMS).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label></div>
    </fieldset>
  );
}
