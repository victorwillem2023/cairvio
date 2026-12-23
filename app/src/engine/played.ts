import { along, farNow, isSpot, MOST_SPOTS, spotAt, thin, type Fix, type Play, type Played, type Spot } from '../shared/played';

/** Plays a location. It keeps no clock of its own: where someone is follows from when they left, so nothing runs while nobody asks. */
export class Player {
  private line: Spot[] = [];
  private far: number[] = [];
  private p: Played | null = null;

  constructor(private readonly changed: () => void, private readonly now: () => number = Date.now) {}

  state(): Played | null { return this.p; }

  play(what: Exclude<Play, { do: 'file' }>) {
    if (what.do === 'point' || what.do === 'route') {
      const line = what.do === 'point' ? [what.spot] : what.line;
      if (!Array.isArray(line) || line.length > MOST_SPOTS || !line.every(isSpot) || line.length < (what.do === 'point' ? 1 : 2)) throw new Error('That is no place or route.');
      const far = along(line), length = far.at(-1)!;
      if (what.do === 'route' && length < 1) throw new Error('That route goes nowhere.');
      this.line = line;
      this.far = far;
      this.p = { kind: what.do, name: what.do === 'route' ? String(what.name).slice(0, 80) : line[0]!.map((n) => n.toFixed(5)).join(', '), line: thin(line, 400), length, at: 0, since: this.now(), kmh: this.p?.kmh ?? 20, playing: what.do === 'route', signal: true };
    } else if (what.do === 'off') {
      this.p = null;
    } else if (this.p) {
      // from here on it goes another way: hold on to where it is now
      const p = { ...this.p, at: farNow(this.p, this.now()), since: this.now() };
      if (what.do === 'speed' && what.kmh > 0 && what.kmh <= 300) p.kmh = what.kmh;
      if (what.do === 'jump' && Number.isFinite(what.to)) p.at = Math.min(p.length, Math.max(0, what.to));
      if (what.do === 'signal') p.signal = what.on === true;
      if (what.do === 'pause') p.playing = false;
      // at the end it starts over
      if (what.do === 'go' && p.kind === 'route') { p.playing = true; if (p.at >= p.length) p.at = 0; }
      this.p = p;
    }
    this.changed();
  }

  /** Where the phone is now. Null: no location is played. */
  fix(): Fix | null {
    const { p } = this;
    if (!p) return null;
    if (!p.signal) return { lost: true };
    const time = this.now(), at = farNow(p, time), { spot, heading } = spotAt(this.line, this.far, at);
    const moves = p.playing && at < p.length;
    return { lat: spot[0], lon: spot[1], accuracy: 5, heading: moves ? heading : null, speed: moves ? p.kmh / 3.6 : 0, at: time };
  }
}
