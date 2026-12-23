import { useRef, useState } from 'react';
import { coloursOf } from '../shared/like';
import type { Drawing, Like, Note } from '../shared/types';
import { Icon } from './Icon';

/** What every kind of drawing shares: you point at something, and say what should change there. */
const { cairvio } = window;
export const said = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '') : 'That didn’t work.');

/** Leaves a note at a part, and with `go` has it done at once. */
export function leaveNote(d: Drawing, note: Omit<Note, 'id'>, go: boolean, onTrouble: (why: string) => void) {
  const left = cairvio.studio.note(d.id, note);
  (go ? left.then(() => cairvio.studio.again(d.id, note.version, '', false)) : left).catch((e) => onTrouble(said(e)));
}

/** Something shown as an example, read here in the window. `jpg`: what goes to the agent; null when only what was measured does. */
export interface Example { name: string; url: string | null; jpg: Uint8Array | null; measured: string; /** Something that lasts: how long, and what is measured in one piece of it, from and to in seconds. */ lasts?: { long: number; piece: (from: number, to: number) => string } }

const BIG = 1400, SMALL = 96;
/** Drawing the picture again also leaves behind where a photo was taken. */
export async function readPicture(file: File): Promise<Example> {
  const bitmap = await createImageBitmap(file).catch(() => { throw Error('This picture can’t be read here. Try a PNG or JPG, or a screenshot of it.'); });
  const drawn = (most: number) => {
    const k = Math.min(1, most / Math.max(bitmap.width, bitmap.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bitmap.width * k)); c.height = Math.max(1, Math.round(bitmap.height * k));
    const pen = c.getContext('2d')!;
    pen.imageSmoothingQuality = 'high';
    return { c, pen };
  };
  const small = drawn(SMALL), big = drawn(BIG);
  small.pen.drawImage(bitmap, 0, 0, small.c.width, small.c.height);
  const colours = coloursOf(small.pen.getImageData(0, 0, small.c.width, small.c.height).data);
  // a jpg can't be see-through, and black behind a logo or a sprite would hide it
  big.pen.fillStyle = '#fff';
  big.pen.fillRect(0, 0, big.c.width, big.c.height);
  big.pen.drawImage(bitmap, 0, 0, big.c.width, big.c.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => big.c.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) throw Error('This picture can’t be read here. Try a PNG or JPG, or a screenshot of it.');
  return { name: file.name || 'A picture', url: small.c.toDataURL(), jpg: new Uint8Array(await blob.arrayBuffer()), measured: colours.length ? `most of it first, the colours ${colours.join(', ')}` : '' };
}

/**
 * Say what should change, with an example if you like: paste it, drop it here or choose it. `takes`: what can be taken over from it.
 * `accept` and `read`: which files, and how they are read; pictures when left out. What it is about is up to who shows this.
 */
export function Ask({ d, drawing, takes, onNote, onTrouble, accept = 'image/*', read = readPicture, label = 'What should change here?' }: { d: Drawing; drawing: boolean; takes: readonly string[]; onNote: (text: string, go: boolean, like?: Like) => void; onTrouble: (why: string) => void; accept?: string; read?: (file: File) => Promise<Example>; label?: string }) {
  const [note, setNote] = useState('');
  const [got, setGot] = useState<Example | null>(null);
  const [take, setTake] = useState<readonly string[]>([]);
  const [piece, setPiece] = useState<[number, number] | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const fits = (all: DataTransfer | null) => [...(all?.files ?? [])].find((f) => accept.split(',').some((a) => f.type.startsWith(a.trim().replace('*', ''))));
  const show = (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    read(file).then((x) => { setGot(x); setTake([]); setPiece(null); }, (e) => onTrouble(said(e))).finally(() => setBusy(false));
  };
  const ready = (note.trim() !== '' || got !== null) && !busy;
  const leave = async (go: boolean) => {
    if (!ready) return;
    setBusy(true);
    try {
      const like = got && { file: got.jpg ? await cairvio.studio.show(d.id, got.jpg) : '', name: piece ? `${got.name}, ${piece[0]} to ${piece[1]} s` : got.name, take: [...take], measured: piece && got.lasts ? got.lasts.piece(...piece) : got.measured };
      onNote(note.trim() || 'Make it like this.', go, like ?? undefined);
      setNote(''); setGot(null);
    } catch (e) { onTrouble(said(e)); } finally { setBusy(false); }
  };
  const long = Math.floor(got?.lasts?.long ?? 0), [from, to] = piece ?? [0, long];
  const second = (label: string, value: number, set: (n: number) => [number, number]) => <label>{label}<input key={value} type="number" min={0} max={long} defaultValue={value} onBlur={(e) => { const [a, b] = set(Math.round(Number(e.currentTarget.value) || 0)); if (a >= 0 && b <= long && b - a >= 1) setPiece(a === 0 && b === long ? null : [a, b]); else e.currentTarget.value = String(value); }} /></label>;
  return (
    <div className={`note-ask ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); show(fits(e.dataTransfer)); }}
      onPaste={(e) => { const f = fits(e.clipboardData); if (f) { e.preventDefault(); show(f); } }}>
      <textarea rows={2} value={note} placeholder={got ? 'Say more, if you like' : label} aria-label={label} onChange={(e) => setNote(e.target.value)} />
      {got ? (
        <div className="shown-to">
          <div>{got.url && <img src={got.url} alt="" />}<span className="name">{got.name}</span><button className="tool" aria-label="Leave this example out" onClick={() => setGot(null)}><Icon name="close" size={13} /></button></div>
          {long > 1 && <><p className="soft">Which seconds of it?</p><div className="between">{second('From', from, (n) => [n, to])}{second('To', to, (n) => [from, n])}</div></>}
          <p className="soft">Make it like this. Take over:</p>
          <div className="made-of" role="group" aria-label="Take over">{takes.map((t) => <button key={t} className="button" aria-pressed={take.includes(t)} onClick={() => setTake(take.includes(t) ? take.filter((x) => x !== t) : [...take, t])}>{t}</button>)}</div>
        </div>
      ) : <button className="more" disabled={busy} onClick={() => pick.current?.click()}>Show an example</button>}
      <input ref={pick} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; show(f); }} />
      <div className="choices"><button className="button main" disabled={!ready || drawing} onClick={() => void leave(true)}>Change it</button><button className="button" disabled={!ready} onClick={() => void leave(false)}>Leave as note</button></div>
    </div>
  );
}

export function Notes({ d, notes }: { d: Drawing; notes: Note[] }) {
  if (!notes.length) return null;
  return <ol className="notes">{notes.map((n, i) => <li key={n.id}><b>{i + 1}</b><span><small>{n.part}</small>{n.text}{n.like && <small>With {n.like.name}{n.like.take.length > 0 && `: ${n.like.take.join(', ').toLowerCase()}`}</small>}</span><button className="tool" aria-label="Remove this note" onClick={() => cairvio.studio.unnote(d.id, n.id)}><Icon name="close" size={13} /></button></li>)}</ol>;
}
