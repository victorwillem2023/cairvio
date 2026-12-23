import { createServer } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Gate, helperFor, keeperFor, knocked, knocks, letIn, whyOf, type Facts } from '../src/engine/letin';

const HOME: Facts = { network: 'Private', on: true, shut: false, opens: false, managed: false, others: [], rules: [] };
const rule = (allow: boolean, profiles = 2, protocol = 6, ports = '*') => ({ allow, profiles, protocol, ports });
const why = (f: Partial<Facts>) => whyOf({ ...HOME, ...f }).why;
const script = (args: string[]) => Buffer.from(args.at(-1)!, 'base64').toString('utf16le');

describe('what the firewall does with a phone', () => {
  it('knows a missing rule from one that lets in', () => {
    expect(why({})).toBe('missing');
    expect(why({ rules: [rule(true)] })).toBe('open');
    expect(why({ rules: [rule(true, 0x7fffffff, 256)] })).toBe('open');
    expect(why({ on: false })).toBe('open');
    expect(why({ opens: true })).toBe('open');
  });
  it('counts no rule for another network, other traffic or one port', () => {
    for (const r of [rule(true, 4), rule(true, 2, 17), rule(true, 2, 6, '8080')]) expect(why({ rules: [r] })).toBe('missing');
  });
  it('lets a rule that keeps out win', () => {
    expect(why({ rules: [rule(true), rule(false)] })).toBe('blocked');
    expect(why({ rules: [rule(false)], opens: true })).toBe('blocked');
    expect(why({ rules: [rule(true), rule(false, 4)] })).toBe('open');
  });
  it('says what no rule can solve', () => {
    expect(why({ network: 'Public' })).toBe('public');
    expect(why({ network: 'Public', rules: [rule(true)] })).toBe('public');
    expect(why({ shut: true, rules: [rule(true)] })).toBe('shut');
    expect(why({ managed: true })).toBe('managed');
    expect(why({ network: 'DomainAuthenticated' })).toBe('managed');
    expect(why({ network: null })).toBe('unsure');
    expect(whyOf({ ...HOME, others: ['Example Guard'] })).toEqual({ why: 'other', name: 'Example Guard' });
  });
  it('is unsure when Windows gives no answer, and asks nothing elsewhere', async () => {
    const ask = vi.fn(() => Promise.resolve({ code: 1, out: '' }));
    expect(await letIn('C:\\x.exe', '192.168.1.2', undefined, ask, true)).toMatchObject({ why: 'unsure' });
    expect(await letIn('/x', '192.168.1.2', undefined, ask, false)).toMatchObject({ why: 'unsure' });
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('letting the phone in', () => {
  /** A Windows where the rule stands for as long as the file is there. */
  function start(facts: Partial<Facts> = {}, code = 0, comes = true) {
    const folder = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'letin'), asked: string[] = [];
    const held = () => (existsSync(folder) ? readdirSync(folder) : []);
    const ask = vi.fn((args: string[]) => {
      const text = script(args);
      if (text.includes('RunAs')) { asked.push(args.join(' ')); return Promise.resolve({ code, out: '' }); }
      const ours = asked.length && !code && comes ? held().map((id) => ({ ...rule(true), name: `Cairvio: your phone ${id}` })) : [];
      return Promise.resolve({ code: 0, out: JSON.stringify({ ...HOME, ...facts, rules: [...(facts.rules ?? []), ...ours] }) });
    });
    const gate = new Gate({ folder, program: 'C:\\x.exe', address: () => '192.168.1.2', ask, windows: true, grace: 30, wait: 20 });
    return { gate, asked, held };
  }
  it('asks Windows once for as long as a door is open, and closes after the last one', async () => {
    const { gate, asked, held } = start(), one = gate.opened(), two = gate.opened();
    expect(await Promise.all([gate.open(), gate.open()])).toMatchObject([{ why: 'open', passing: true }, { why: 'open' }]);
    expect(await gate.open()).toMatchObject({ why: 'open' });
    expect(asked).toHaveLength(1);
    one(); one();
    await new Promise((r) => setTimeout(r, 60));
    expect(held()).toHaveLength(1);
    two();
    const three = gate.opened(); // right after it
    await new Promise((r) => setTimeout(r, 60));
    expect(held()).toHaveLength(1);
    three();
    await vi.waitFor(() => expect(held()).toEqual([]));
  });
  it('keeps a rule when the person wants that, and asks no more until they take it back', async () => {
    let kept = false, code = 0;
    const asked: boolean[] = [], folder = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'letin');
    const ask = vi.fn((args: string[]) => {
      const text = script(args);
      if (!text.includes('RunAs')) return Promise.resolve({ code: 0, out: JSON.stringify({ ...HOME, rules: kept ? [{ ...rule(true), name: 'Cairvio: your phone, always' }] : [] }) });
      const inner = Buffer.from(/-EncodedCommand (\S+?)'/.exec(text)![1]!, 'base64').toString('utf16le');
      asked.push(inner.includes('New-NetFirewallRule'));
      if (!code) kept = asked.at(-1)!;
      return Promise.resolve({ code, out: '' });
    });
    const gate = new Gate({ folder, program: 'C:\\x.exe', address: () => '192.168.1.2', ask, windows: true, wait: 20 });
    gate.opened();
    code = 77;
    expect(await gate.keep(true)).toMatchObject({ why: 'missing', refused: true });
    code = 0;
    expect(await gate.keep(true)).toMatchObject({ why: 'open', kept: true });
    expect(await gate.keep(true)).toMatchObject({ kept: true });
    expect(await gate.open()).toMatchObject({ kept: true });
    expect(asked).toEqual([true, true]);
    code = 77;
    expect(await gate.keep(false)).toMatchObject({ kept: true, refused: true });
    expect(await gate.look()).toMatchObject({ kept: true, refused: true });
    code = 0;
    // a no to that is no reason to stay silent at the next code
    expect(await gate.keep(false)).toEqual({ why: 'missing' });
    expect(asked).toEqual([true, true, false, false]);
  });
  it('makes the rule that stays as narrow as the other one', () => {
    const at = "C:\\O'Neil & $(calc)\\Cairvio.exe", on = keeperFor(at, true), off = keeperFor(at, false);
    expect(on).not.toContain('calc');
    expect(on).toMatch(/New-NetFirewallRule .*-Program \$program .*-Profile Private -RemoteAddress LocalSubnet/);
    expect(off).not.toContain('New-NetFirewallRule');
    expect(off).toContain('Remove-NetFirewallRule');
  });
  it('closes at once when Cairvio stops', async () => {
    const { gate, held } = start();
    gate.opened();
    await gate.open();
    gate.shut();
    expect(held()).toEqual([]);
  });
  it('leaves nothing when the person said no, or when no rule comes', async () => {
    for (const [s, refused] of [[start({}, 77), true], [start({}, 0, false), undefined]] as const) {
      s.gate.opened();
      const now = await s.gate.open();
      expect(now.why).toBe('missing');
      expect(now.refused).toBe(refused);
      expect(s.held()).toEqual([]);
      // it is remembered, so the next code doesn't ask by itself
      expect(await s.gate.look()).toMatchObject(refused ? { refused: true } : { failed: true });
    }
  });
  it('keeps a yes that comes when the code was closed and opened again', async () => {
    const { gate, held } = start(), shut = gate.opened(), asks = gate.open();
    shut(); gate.opened();
    expect(await asks).toMatchObject({ why: 'open' });
    await new Promise((r) => setTimeout(r, 60));
    expect(held()).toHaveLength(1);
  });
  it('closes again after a yes that came too late', async () => {
    const { gate, held } = start(), shut = gate.opened(), asks = gate.open();
    shut();
    await asks;
    expect(held()).toEqual([]);
  });
  it('never asks on a public network, when it is open already, or without a door', async () => {
    for (const f of [{ network: 'Public' }, { rules: [rule(true)] }, { shut: true }, { rules: [rule(false)] }]) {
      const { gate, asked } = start(f);
      gate.opened();
      await gate.open();
      expect(asked).toEqual([]);
    }
    const { gate, asked } = start();
    await gate.open();
    expect(asked).toEqual([]);
  });
  it('doesn’t count a rule of its own that stayed behind, and does count one of the person', () => {
    const named = (name: string) => ({ ...HOME, rules: [{ ...rule(true), name }] });
    expect(whyOf(named('Cairvio: your phone abc')).why).toBe('missing');
    expect(whyOf(named('Cairvio: your phone abc'), 'def').why).toBe('missing');
    expect(whyOf(named('Cairvio: your phone abc'), 'abc').why).toBe('open');
    expect(whyOf(named('Cairvio phone link')).why).toBe('open');
  });
  it('makes a rule for this program, on private networks only, and reads its paths as letters', () => {
    const at = "C:\\Users\\O'Neil & $(calc)\\Cairvio.exe", text = helperFor({ program: at, file: `${at}x`, id: 'ab12', pid: 7 });
    expect(text).not.toContain('calc');
    expect(text).toContain(Buffer.from(at).toString('base64'));
    expect(text).toMatch(/New-NetFirewallRule .*-Program \$program .*-Profile Private -RemoteAddress LocalSubnet/);
    expect(text).not.toMatch(/-Profile (?:Any|Public|Domain)/);
    expect(text).toMatch(/finally \{\s+Remove-NetFirewallRule -Name \$name/);
  });
  it('fits in what Windows takes as one command', async () => {
    const { gate, asked } = start();
    gate.opened();
    await gate.open();
    expect(asked[0]!.length + 2000).toBeLessThan(32_000);
  });
});

it('hears another device at the door, and not this computer', async () => {
  const lan = Object.values(networkInterfaces()).flat().find((n) => n!.family === 'IPv4' && !n!.internal)?.address;
  const server = createServer((_q, a) => a.end());
  const visit = async (own: string, to: string) => {
    server.removeAllListeners('connection').on('connection', knocks(own));
    await new Promise<void>((ok) => { const s = connect((server.address() as AddressInfo).port, to, () => { setTimeout(() => { s.destroy(); ok(); }, 50); }); });
  };
  await new Promise<void>((ok) => { server.listen(0, '0.0.0.0', ok); });
  await visit('192.168.1.2', '127.0.0.1');
  expect(knocked()).toBeUndefined();
  if (lan) { await visit(lan, lan); expect(knocked()).toBeUndefined(); await visit('192.168.1.2', lan); expect(knocked()).toBeGreaterThan(0); }
  server.close();
});
