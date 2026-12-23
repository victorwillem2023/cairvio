import type { PhoneWay } from '../shared/types';
import { lanAddress, openDoor, type Door } from './phone';
import { qrOf } from './qr';
import type { ScanDesk } from './scandesk';

const PLACE = '/scan/';

/** A code as a picture of its own: the window shows it in an image. */
function pictureOf(url: string): string {
  const [size, path] = qrOf(url).split('|');
  return `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${path}"/></svg>`).toString('base64')}`;
}

/**
 * The way from the person's phone to the desk that takes in scans. It is a door like the one to their app, with a code that works once, but
 * it leads to the desk only, so it needs no app that is open. It opens when the person asks for it, and shuts when nothing comes for long.
 */
export class ScanWay {
  private up: Promise<Door> | null = null;
  private looks: ReturnType<typeof setInterval> | undefined;
  private seen = '';

  private at: string | null = null;
  private asked = 0;
  /** The code is on the screen, so another phone can still come. */
  private sight = false;

  /** `changed`: a phone came in, so there is another code, or it shut by itself. `address`: where this computer is on the network. */
  constructor(private readonly changed: (shut: boolean) => void, private readonly address: () => string | null = lanAddress, private readonly every = 5_000) {}

  /** Opens it, or says how the phone gets in now. */
  async open(desk: ScanDesk): Promise<PhoneWay> {
    this.asked++;
    this.sight = true;
    const at = this.address();
    if (!at) throw Error('This computer isn’t on a network your phone can reach. Connect it to the same Wi-Fi as your phone.');
    // on another network the old door is at an address no phone can reach
    if (this.up && at !== this.at) void this.close();
    this.at = at;
    const up = this.up ??= this.start(desk, at);
    let door: Door;
    try { door = await up; } catch (e) { if (this.up === up) this.up = null; throw e; }
    if (this.up !== up) throw Error('It was closed while it opened. Try it again.');
    const { url, phone } = door.state();
    this.seen = url;
    return { url, qr: pictureOf(url), ...(phone?.live ? { phone: phone.device } : {}) };
  }

  private async start(desk: ScanDesk, address: string): Promise<Door> {
    const door = await openDoor({
      target: `http://127.0.0.1${PLACE}`, address,
      pages: (req, res) => {
        const at = req.url!;
        if (at.startsWith(PLACE)) return void desk.answer(req, res, at.slice(PLACE.length));
        req.resume();
        res.writeHead(404).end();
      },
      changed: (s) => { if (this.seen && s.url !== this.seen) { this.seen = s.url; this.changed(false); } },
    });
    clearInterval(this.looks);
    this.looks = setInterval(() => { if (desk.quiet || (!this.sight && desk.empty)) { void this.close(); this.changed(true); } }, this.every);
    this.looks.unref();
    return door;
  }

  /** The code is out of sight. A phone that is in can go on, and without one there is nothing to stay open for. */
  async leave() {
    this.sight = false;
    const { up, asked } = this, door = await up?.catch(() => null);
    if (door && up === this.up && asked === this.asked && !door.state().phone) await this.close();
  }

  async close() {
    const { up } = this;
    this.up = null;
    this.seen = '';
    clearInterval(this.looks);
    await up?.then((d) => d.close(), () => undefined);
  }
}
