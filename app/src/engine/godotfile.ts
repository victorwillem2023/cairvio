import { posix } from 'node:path';
import { FileRef, plain, type Plain } from './gamevalues';

// Reads the text files of Godot: resources (.tres) and levels (.tscn).

const NUMBER = /-?(?:\d+\.?\d*(?:e[-+]?\d+)?|\.\d+)|nan|inf|-inf/iy, WORD = /[A-Za-z_]\w*/y;
/** One value as Godot writes it, from `at` on. Another file it names comes back as such. */
class GodotText {
  constructor(private readonly t: string, private readonly named: (id: string, own: boolean) => unknown, public at = 0) {}
  private skip() { while (/\s/.test(this.t[this.at] ?? '')) this.at++; }
  private take(re: RegExp) { re.lastIndex = this.at; const m = re.exec(this.t); if (m) this.at = re.lastIndex; return m?.[0]; }
  private all(end: string, one: () => void) { this.at++; for (;;) { this.skip(); if (this.t[this.at] === end) { this.at++; return; } if (this.at >= this.t.length) throw Error('open'); one(); this.skip(); if (this.t[this.at] === ',') this.at++; } }
  value(): unknown {
    this.skip();
    const ch = this.t[this.at];
    if (ch === '&' || ch === '^') { this.at++; return this.value(); }
    if (ch === '"') { const from = ++this.at; while (this.at < this.t.length && this.t[this.at] !== '"') this.at += this.t[this.at] === '\\' ? 2 : 1; return this.t.slice(from, this.at++).replace(/\\(.)/g, '$1'); }
    if (ch === '[') { const l: unknown[] = []; this.all(']', () => l.push(this.value())); return l; }
    if (ch === '{') { const o: Plain = {}; this.all('}', () => { const k = this.value(); this.skip(); if (this.t[this.at] === ':') this.at++; const v = this.value(); if (k instanceof FileRef) o[`file:${k.to}`] = v; else o[String(k)] = v; }); return o; }
    const n = this.take(NUMBER);
    if (n !== undefined) return Number(n);
    const w = this.take(WORD);
    if (!w) throw Error('unknown');
    if (this.t[this.at] === '[') this.value(); // Array[Item](…)
    if (this.t[this.at] !== '(') return w === 'true' ? true : w === 'false' ? false : null;
    const args: unknown[] = [];
    this.all(')', () => args.push(this.value()));
    return w === 'ExtResource' || w === 'SubResource' ? this.named(String(args[0]), w === 'SubResource') : args.length === 1 ? args[0] : args;
  }
}
/** One part of the file: `[node name="Wolf" parent="."]`, and what stands under it. */
export interface Section { tag: string; its: Record<string, string>; values: Plain }
/** Every part of a Godot file, in its own order. `only`: the values worth reading; the others are passed over, because a level can hold a whole drawing. */
export function sectionsOf(text: string, home: string, only: (key: string, tag: string) => boolean = () => true): Section[] {
  const at = (p: string) => posix.normalize(posix.join(home, p.replace(/^res:\/\//, ''))), files = new Map<string, string>(), subs = new Map<string, Plain>(), out: Section[] = [];
  let now: Section | null = null;
  const lines = /^(?:\[(\w+)([^\n]*)\]|([\w/]+) = )/gm;
  for (let m = lines.exec(text); m; m = lines.exec(text)) {
    if (m[1]) {
      const its = Object.fromEntries([...m[2]!.matchAll(/(\w+)=(?:"([^"]*)"|ExtResource\("?([^")]+)"?\))/g)].map((x) => [x[1]!, x[2] ?? files.get(x[3]!) ?? '']));
      now = { tag: m[1], its, values: {} };
      if (m[1] === 'ext_resource' && its.id && its.path) files.set(its.id, its.path = at(its.path));
      else { if (m[1] === 'sub_resource' && its.id) subs.set(its.id, now.values); out.push(now); }
      continue;
    }
    if (!now || !only(m[3]!, now.tag)) continue;
    const read = new GodotText(text, (id, own) => (own ? subs.get(id) : files.has(id) ? new FileRef(files.get(id)!) : null), lines.lastIndex);
    now.values[m[3]!] = read.value();
    lines.lastIndex = read.at;
  }
  return out;
}
