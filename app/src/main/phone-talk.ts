import { hostname } from 'node:os';
import { join } from 'node:path';
import type { BrowserWindow } from 'electron';
import { ownCert } from '../engine/own-cert';
import { ScanWay } from '../engine/scanway';
import { TalkDesk, type Ears } from '../engine/talkdesk';
import type { PhoneSays, PhoneTalk, TalkTo } from '../shared/phone-talk';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  win: () => BrowserWindow | null;
  hearing: (words: (text: string) => void, sentence: (text: string) => void) => Ears & { ready: () => boolean; names: (names: string[]) => void; near: (yes: boolean) => void };
  /** Where Cairvio keeps its own things. */ folder: string;
  address?: () => string | null;
  /** A live copy of Cairvio never opens a port. */ may: boolean;
}

/** The person's phone as a microphone: a page with one button, over https, which is the only place where a phone gives a page its microphone. */
export function handlePhoneTalk(handle: Handle, { win, hearing, folder, address, may }: Needs): { close: () => Promise<void> } {
  const tell = (what: PhoneTalk) => win()?.webContents.send('phone-talk', what);
  let name = 'phone';
  const ears = hearing((text) => { desk.words(text); tell({ is: 'words', text }); }, (text) => desk.sentence(text));
  const desk: TalkDesk = new TalkDesk({
    computer: hostname().replace(/\.local$/, '').slice(0, 30), ears,
    talks: (on) => tell({ is: 'talks', on }), said: (text) => tell({ is: 'said', text }), to: (to) => tell({ is: 'to', to }), pressed: (id) => tell({ is: 'pressed', id }),
    here: (yes) => tell({ is: 'phone', name: yes ? name : null }),
  });
  const over = () => { ears.near(false); desk.shut(); tell({ is: 'phone', name: null, shut: true }); };
  const way: ScanWay = new ScanWay((shut) => { if (shut) over(); else void open().catch(() => undefined); }, address, { place: '/talk/', safe: (at) => ownCert(join(folder, 'phone-talk.json'), at) });
  /** Also after a phone used the code up: then there is a new one, and it says which phone came. */
  const open = async () => { const now = await way.open(desk); if (now.phone) { name = now.phone; tell({ is: 'phone', name }); } return now; };
  handle('phone-talk-open', () => {
    if (!may) throw Error('In a live copy your phone can’t come in. Try it in Cairvio itself.');
    if (!ears.ready()) throw Error('Cairvio needs its speech model first.');
    desk.open();
    ears.near(true);
    return open();
  });
  handle('phone-talk-leave', async () => { await way.leave(); if (!way.on) ears.near(false); });
  const close = async () => { await way.close(); over(); };
  handle('phone-talk-stop', close);
  handle('phone-talk-names', (names: string[]) => ears.names(Array.isArray(names) ? names.map(String) : []));
  handle('phone-talk-show', (says: PhoneSays | null) => desk.show(says));
  handle('phone-talk-listen', (on: boolean) => desk.listen(on === true));
  handle('phone-talk-to', (to: TalkTo) => desk.to(to === 'prompt' ? 'prompt' : 'board'));
  return { close };
}
