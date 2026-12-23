import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import type { LetIn, LetInWhy } from '../shared/letin';
import { powershell, scripted } from './apk-family';

// A phone that is kept out by the firewall gets no answer at all, so it keeps loading and Cairvio hears nothing. That is why this asks Windows.

const PRIVATE = 2, DOMAIN = 1, PUBLIC = 4, TCP = 6, ANY = 256;

let last: number | undefined;
/** What hears of every door that opens. The doors themselves know nothing of a firewall. */
let gate: Gate | null = null;
export const guardedBy = (g: Gate) => { gate = g; };
/** For every door for a phone, when it opened. What it gives is for when it shuts. */
export const doorOpened = () => gate?.opened() ?? (() => undefined);

/** For the server of every door: another device got here. This computer itself doesn't count. */
export const knocks = (own: string) => (s: Socket) => { const from = (s.remoteAddress ?? '').replace(/^::ffff:/, ''); if (from && from !== own && !from.startsWith('127.')) last = Date.now(); };
export const knocked = () => last;

/** What Windows says. A rule is one for this program, on the way in, that is on. */
export interface Facts {
  /** "Private", "Public" or "DomainAuthenticated". Null: not known. */
  network: string | null;
  /** The firewall of the kind of network this is. */
  on: boolean; shut: boolean; opens: boolean;
  /** Set by who runs this computer, so a rule from here may not count. */
  managed: boolean;
  /** Other firewalls that are on. */
  others: string[];
  rules: { name?: string; allow: boolean; profiles: number; protocol: number; ports: string }[];
}

/** What a rule of ours is called. Behind it stands which one it is. */
const OURS = 'Cairvio: your phone ';
/** The one that stays, because the person asked for that. */
const ALWAYS = 'Cairvio: your phone, always';
/** `held`: the rule of ours that is kept now. One that is about to go, or stayed behind when the computer went out, doesn't count. */
export function whyOf(f: Facts, held?: string): Pick<LetIn, 'why' | 'name' | 'kept' | 'passing'> {
  if (f.others.length) return { why: 'other', name: f.others[0]!.slice(0, 60) };
  if (!f.network) return { why: 'unsure' };
  if (!f.on) return { why: 'open' };
  if (f.shut) return { why: f.network === 'Public' ? 'public' : 'shut' };
  const here = f.network === 'Private' ? PRIVATE : f.network === 'Public' ? PUBLIC : DOMAIN;
  // the port is another one each time, so only a rule for all of them counts
  const mine = f.rules.filter((r) => r.profiles & here && (r.protocol === TCP || r.protocol === ANY) && (!r.ports || r.ports === '*') && !(r.allow && r.name?.startsWith(OURS) && r.name !== OURS + held));
  const blocked = mine.some((r) => !r.allow); // that one wins from every rule that allows
  if (!blocked && (f.opens || mine.some((r) => r.allow))) {
    const has = (name: string) => mine.some((r) => r.allow && r.name === name);
    return { why: 'open', ...(has(ALWAYS) ? { kept: true } : has(OURS + held) ? { passing: true } : {}) };
  }
  if (f.network === 'Public') return { why: 'public' };
  if (f.managed || here === DOMAIN) return { why: 'managed' };
  return { why: blocked ? 'blocked' : 'missing' };
}

/** Only reads, and needs no permission for that. */
const LOOK = scripted(`
$ErrorActionPreference = 'Stop'
$ip = Get-NetIPAddress -IPAddress $env:CAIRVIO_ADDRESS
$net = Get-NetConnectionProfile -InterfaceIndex $ip.InterfaceIndex -ErrorAction SilentlyContinue | Select-Object -First 1
$kind = $(if ($net) { [string]$net.NetworkCategory } else { $null })
$bit = $(if ($kind -eq 'Private') { 2 } elseif ($kind -eq 'Public') { 4 } else { 1 })
$fw = New-Object -ComObject HNetCfg.FwPolicy2
$others = @(try { Get-CimInstance -Namespace root/SecurityCenter2 -ClassName FirewallProduct | Where-Object { $_.productState -band 0x1000 } | ForEach-Object { [string]$_.displayName } } catch { })
$rules = @(foreach ($r in $fw.Rules) {
  if ($r.Direction -eq 1 -and $r.Enabled -and $r.ApplicationName -and [Environment]::ExpandEnvironmentVariables($r.ApplicationName) -eq $env:CAIRVIO_PROGRAM) {
    @{ name = [string]$r.Name; allow = $r.Action -eq 1; profiles = $r.Profiles; protocol = $r.Protocol; ports = [string]$r.LocalPorts }
  }
})
@{ network = $kind; on = [bool]$fw.FirewallEnabled($bit); shut = [bool]$fw.BlockAllInboundTraffic($bit); opens = $fw.DefaultInboundAction($bit) -eq 1; managed = $fw.LocalPolicyModifyState -eq 1; others = $others; rules = $rules } | ConvertTo-Json -Depth 4 -Compress`);

type Run = (args: string[], env: NodeJS.ProcessEnv, wait: number) => Promise<{ code: number; out: string }>;
const run: Run = (args, env, wait) => new Promise((ok) => { execFile(powershell, args, { windowsHide: true, timeout: wait, encoding: 'utf8', env }, (e, out) => ok({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out })); });

export async function letIn(program: string | null, address: string | null, held?: string, ask: Run = run, windows = process.platform === 'win32'): Promise<LetIn> {
  const seen = last === undefined ? {} : { knocked: last };
  if (!windows || !program || !address) return { why: 'unsure', ...seen };
  const { out } = await ask(LOOK, { ...process.env, CAIRVIO_ADDRESS: address, CAIRVIO_PROGRAM: program }, 30_000);
  try { return { ...whyOf(JSON.parse(out) as Facts, held), ...seen }; } catch { return { why: 'unsure', ...seen }; }
}

const letters = (text: string) => `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(text, 'utf8').toString('base64')}'))`;
/**
 * What runs with the permission of the person: it makes the rule, waits, and takes it away again. It waits for as long as the file is there and
 * this Cairvio runs, so also a Cairvio that crashed leaves nothing open. From outside it gets two paths, as letters it can't read as a command,
 * and of the file it only looks whether it is there.
 */
export const helperFor = (o: { program: string; file: string; id: string; pid: number }) => `
$env:PSModulePath = "$PSHOME\\Modules" # only what Windows brings: the folder of the person comes first otherwise, and any program can write there
$ErrorActionPreference = 'Stop'
$program = ${letters(o.program)}
$file = ${letters(o.file)}
$name = 'Cairvio-Phone-${o.id}'
$owner = Get-Process -Id ${o.pid}
if ($owner.Path -ne $program -or -not (Test-Path -LiteralPath $file)) { exit 1 }
# what stayed behind when the computer went out
Get-NetFirewallRule -Name 'Cairvio-Phone-*' -ErrorAction SilentlyContinue | Where-Object { ($_ | Get-NetFirewallApplicationFilter).Program -eq $program } | Remove-NetFirewallRule -ErrorAction SilentlyContinue
try {
  New-NetFirewallRule -Name $name -DisplayName '${OURS}${o.id}' -Description 'Lets devices on your own private network reach Cairvio while its phone page is open.' -Direction Inbound -Action Allow -Program $program -Protocol TCP -Profile Private -RemoteAddress LocalSubnet | Out-Null
  $clock = [Diagnostics.Stopwatch]::StartNew()
  while ($clock.Elapsed.TotalHours -lt 12 -and (Test-Path -LiteralPath $file) -and -not $owner.WaitForExit(700)) { }
} finally {
  Remove-NetFirewallRule -Name $name -ErrorAction SilentlyContinue
}`;
/** Makes the rule that stays, or takes it away. It asks nothing of what is on the disk, and ends at once. */
export const keeperFor = (program: string, on: boolean) => `
$env:PSModulePath = "$PSHOME\\Modules" # see above
$ErrorActionPreference = 'Stop'
$program = ${letters(program)}
Get-NetFirewallRule -Name 'Cairvio-Always-*' -ErrorAction SilentlyContinue | Where-Object { ($_ | Get-NetFirewallApplicationFilter).Program -eq $program } | Remove-NetFirewallRule
${on ? `New-NetFirewallRule -Name ('Cairvio-Always-' + [guid]::NewGuid().ToString('N')) -DisplayName '${ALWAYS}' -Description 'Lets devices on your own private network reach Cairvio. Cairvio only listens while a phone page is open.' -Direction Inbound -Action Allow -Program $program -Protocol TCP -Profile Private -RemoteAddress LocalSubnet | Out-Null` : ''}`;
const REFUSED = 77;

/**
 * Lets phones in while a door for them is open, and not a moment longer than needed. Every door of any kind counts here, so the person is asked
 * once for as long as one of them stands open.
 */
export class Gate {
  private doors = 0;
  private held: { id: string; file: string } | null = null;
  private shuts: ReturnType<typeof setTimeout> | undefined;
  private asking: Promise<LetIn> | null = null;
  /** How the last question ended when it brought nothing. Then the next one waits for the button. */
  private went: { at?: LetInWhy; how?: 'refused' | 'failed' } = {};
  constructor(private readonly o: { folder: string; program: string; address: () => string | null; ask?: Run; windows?: boolean; /** One door can open right after another shut. */ grace?: number; /** How long the rule may take to come. */ wait?: number }) {}
  /** A file from before leads to nothing: who waited for it saw that Cairvio stopped. Only for the one program that runs. */
  clear() { try { rmSync(this.o.folder, { recursive: true, force: true }); } catch { /* it is empty, and does no harm */ } }

  /** A door opened. What it gives is for when that shuts. */
  opened(): () => void {
    this.doors++;
    clearTimeout(this.shuts);
    let once = true;
    return () => {
      if (!once) return;
      once = false;
      if (--this.doors) return;
      this.shuts = setTimeout(() => { if (!this.asking) this.shut(); }, this.o.grace ?? 1500);
      this.shuts.unref();
    };
  }
  /** Taking the file away is the sign for the rule to go. */
  shut() { clearTimeout(this.shuts); const { held } = this; this.held = null; if (held) this.drop(held.file); }
  private drop(file: string, tries = 20) {
    // a virus scanner can hold it for a moment
    try { rmSync(file, { force: true }); } catch { if (tries) setTimeout(() => this.drop(file, tries - 1), 1000).unref(); }
  }

  async look(program: string | null = this.o.program): Promise<LetIn> {
    const now = await letIn(program, this.o.address(), this.held?.id, this.o.ask, this.o.windows);
    const { at, how } = this.went;
    return how && at === now.why && (at === 'missing' || now.kept || now.passing) ? { ...now, [how]: true } : now;
  }

  /** Lets phones in for as long as a door is open, after Windows asked the person. */
  open(): Promise<LetIn> { return this.asking ??= this.start().finally(() => { this.asking = null; if (!this.doors) this.shut(); }); }
  /** Makes a rule that stays, so Windows doesn't ask again, or takes it away. Windows asks the person for this too. */
  keep(on: boolean): Promise<LetIn> { return this.asking ??= this.change(on).finally(() => { this.asking = null; if (!this.doors) this.shut(); }); }
  private async change(on: boolean): Promise<LetIn> {
    this.went = {};
    const now = await this.look(), right = on ? now.why === 'missing' || now.passing : now.kept;
    if (!right) return now;
    const code = await this.asAdmin(keeperFor(this.o.program, on));
    if (code) {
      this.went = { at: now.why, how: code === REFUSED ? 'refused' : 'failed' };
      return this.look();
    }
    for (const till = Date.now() + (this.o.wait ?? 25_000); ;) {
      const then = await this.look();
      if (Boolean(then.kept) === on && then.why !== 'unsure') return then;
      if (Date.now() > till) { this.went = { at: then.why, how: 'failed' }; return { ...then, failed: true }; }
    }
  }
  /** Runs this after Windows asked the person. Gives a code when it didn't start. */
  private async asAdmin(script: string): Promise<number> {
    return (await (this.o.ask ?? run)(scripted(`
try { Start-Process -FilePath '${powershell.replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden -ArgumentList '${scripted(script).join(' ')}' } catch { exit ${REFUSED} }`), process.env, 5 * 60_000)).code;
  }
  private async start(): Promise<LetIn> {
    this.went = {};
    const now = await this.look();
    // only what a rule can solve: never on a public network, not against a rule that keeps out, and not for a door that shut meanwhile
    if (now.why !== 'missing' || !this.doors) return now;
    this.shut();
    const { folder, program } = this.o, id = randomBytes(6).toString('hex'), file = join(folder, id);
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, '');
    const mine = this.held = { id, file };
    const code = await this.asAdmin(helperFor({ program, file, id, pid: process.pid }));
    if (code) { if (this.held === mine) this.shut(); this.went = { at: 'missing', how: code === REFUSED ? 'refused' : 'failed' }; return this.look(); }
    // the helper says nothing itself: Windows tells when the rule is there
    for (const till = Date.now() + (this.o.wait ?? 25_000); ;) {
      const then = await this.look();
      if (this.held !== mine || !this.doors || then.why !== 'missing') return then;
      if (Date.now() > till) { this.shut(); this.went = { at: 'missing', how: 'failed' }; return { ...then, failed: true }; }
    }
  }
}
