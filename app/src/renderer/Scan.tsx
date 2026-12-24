import { useEffect, useRef, useState } from 'react';
import type { PhoneWay, Pointed, ScanInto } from '../shared/types';
import { Icon } from './Icon';
import { LetIn } from './LetIn';
import { Menu } from './Menu';

const { cairvio } = window;
const plain = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '') : String(e));

/** What the person's phone sent for this place and still waits, each time that changes. */
export function useScans(into: ScanInto, set: (all: Pointed[]) => void) {
  const key = JSON.stringify(into), put = useRef(set);
  put.current = set;
  useEffect(() => {
    let nth = 0;
    const look = () => { const mine = ++nth; void cairvio.scan.list(JSON.parse(key) as ScanInto).then((all) => { if (mine === nth) put.current(all); }, () => undefined); };
    look();
    const off = cairvio.scan.onScan(look);
    return () => { nth = -1; off(); };
  }, [key]);
}

/** Keeps files beside the words, one after another. What can't be used is said at the end, so the rest still comes. `adding`: some are still on their way, and the words wait for them. */
export function useAdd(into: ScanInto, onTrouble: (why: string) => void) {
  const [busy, setBusy] = useState(0);
  const add = async (files: File[]) => {
    const no: string[] = [];
    onTrouble('');
    setBusy((n) => n + 1);
    try {
      for (const f of files) await cairvio.scan.add(into, f).catch((e) => { no.push(files.length > 1 ? `${f.name}: ${plain(e)}` : plain(e)); });
      // asked after the list that shows them, so they stand beside the words before those can go
      await cairvio.scan.list(into).catch(() => undefined);
    } finally { setBusy((n) => n - 1); }
    if (no.length) onTrouble(no.join(' '));
  };
  return { add: (files: File[]) => void add(files), adding: busy > 0 };
}

/** What can go along with the words: a file of this computer, or a scan with the phone, with the code behind it. `got`: how many came in and wait. */
export function AddButton({ into, got, onFiles }: { into: ScanInto; got: number; onFiles: (files: File[]) => void }) {
  const [open, setOpen] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  return (
    <>
      <Menu label="Add a picture or a file" className="tool" onPick={(v) => (v === 'phone' ? setOpen(true) : pick.current?.click())} items={[
        { value: 'file', label: 'A picture or a file', hint: 'You can also paste it or drop it here', mark: <Icon name="docs" />, act: true },
        { value: 'phone', label: 'Scan with your phone', mark: <Icon name="phone" />, act: true },
      ]}><Icon name="plus" /></Menu>
      <input ref={pick} type="file" multiple hidden onChange={(e) => { const all = [...(e.target.files ?? [])]; e.target.value = ''; if (all.length) onFiles(all); }} />
      {open && <ScanBox into={into} got={got} onClose={() => setOpen(false)} />}
    </>
  );
}

function ScanBox({ into, got, onClose }: { into: ScanInto; got: number; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [way, setWay] = useState<PhoneWay | null>(null);
  const [why, setWhy] = useState('');
  const first = useRef(got);
  const came = got - first.current;
  useEffect(() => {
    box.current?.showModal();
    void cairvio.app.cover(true);
    let here = true;
    const ask = () => cairvio.scan.open(into).then((w) => { if (here) { setWay(w); setWhy(''); } }, (e) => { if (here) setWhy(plain(e)); });
    void ask();
    // a phone that came in used the code up, so the one on the screen is asked for again
    const off = cairvio.scan.onScan((what) => { if (what === 'shut') onClose(); else void ask(); });
    return () => { here = false; off(); void cairvio.scan.close(); void cairvio.app.cover(false); };
  }, []);
  return (
    <dialog className="trycard scan" ref={box} aria-label="Scan with your phone" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <h2><Icon name="phone" />Scan with your phone</h2>
      <p className="soft">{way && !way.qr ? 'In practice this computer plays the phone. Open this page in your browser.' : 'Point your phone’s camera at this code. Your phone has to be on the same Wi-Fi.'}</p>
      {why && <p className="notice" role="alert">{why}</p>}
      {way && <div className="way">
        {way.qr && <img src={way.qr} alt="The code for your phone" />}
        <div>{way.code && <p>Code: <strong>{way.code}</strong></p>}{way.qr && <p className="soft">Or type this on your phone:</p>}<p className="at">{way.url}</p></div>
      </div>}
      {way?.qr && !way.phone && <LetIn />}
      {!way && !why && <p className="soft"><span className="spin" /> Making the code</p>}
      <div className="ends"><span className="soft" role="status">{came > 0 ? `${came} came in. ${came > 1 ? 'They wait' : 'It waits'} beside your words.` : way?.phone ? `Your ${way.phone === 'Phone' ? 'phone' : way.phone} is connected. Take a photo there.` : 'Photos, PDFs, drawings and 3D scans work. They stay on your own network.'}</span><button className="button main" onClick={onClose}>Done</button></div>
    </dialog>
  );
}
