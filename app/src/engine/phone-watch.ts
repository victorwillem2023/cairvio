/** Where the page's script and its reports go. Nothing under this address ever reaches the app. */
export const OWN = '/__cairvio/';

/** Runs in the page on the phone, before the page's own code. It stands on itself: it is turned into text, so it can use nothing from outside. */
function watch(events: string): void {
  const once = Symbol.for('cairvio.watch');
  const all = window as unknown as Record<symbol, boolean>;
  if (all[once]) return;
  all[once] = true;

  // The page can replace these later on, so keep the real ones.
  const later = window.setTimeout.bind(window), every = window.setInterval.bind(window);
  const get = window.fetch ? window.fetch.bind(window) : null;
  const beacon = navigator.sendBeacon ? navigator.sendBeacon.bind(navigator) : null;
  const json = JSON.stringify;
  let top = true;
  try { top = window.top === window; } catch { top = false; }

  type Line = { k: string; at: number; l?: string; t?: string; p?: string; ms?: number };
  let list: Line[] = [], waiting = false, left = 0, room = 200, busy = false, sent = 0;
  const here = () => (location.pathname + location.search + location.hash).slice(0, 2000);

  function flush() {
    waiting = false;
    if (left) { list.push({ k: 'log', at: Date.now(), l: 'warn', t: `${left} more lines were left out: too many at once.` }); left = 0; }
    while (list.length) {
      const part: string[] = [];
      let size = 0;
      while (list.length && part.length < 40 && size < 14000) {
        const { at, ...line } = list.shift()!;
        const one = json({ ...line, ago: Date.now() - at });
        part.push(one);
        size += one.length;
      }
      const body = `{"list":[${part.join(',')}]}`;
      sent = Date.now();
      try {
        // fetch says where it comes from even on a page that hides that; a beacon doesn't there, and the door would refuse it
        if (get) get(events, { method: 'POST', body, keepalive: true, credentials: 'same-origin' }).catch(() => { try { beacon?.(events, body); } catch { /* gone */ } });
        else beacon?.(events, body);
      } catch { /* the page matters more than the report */ }
    }
  }
  function add(line: Line) {
    if (line.k === 'log') { if (room <= 0) { left++; return; } room--; }
    list.push(line);
    if (!waiting) { waiting = true; later(flush, 250); }
  }

  const cut = (s: string, most: number) => s.length > most ? `${s.slice(0, most)}…` : s;
  /** A value as short text. It counts what it wrote, so a huge or circular value ends early. */
  function show(v: unknown, depth: number, above: unknown[], budget: { n: number }): string {
    if (budget.n <= 0) return '"…"';
    let out = '';
    try {
      if (typeof v === 'string') out = json(cut(v, 300));
      else if (typeof v === 'function') out = `"function ${v.name}"`;
      else if (typeof v === 'bigint') out = `${v}n`;
      else if (typeof v !== 'object' || v === null) out = String(v);
      else if (above.indexOf(v) >= 0) out = '"(itself)"';
      else if (v instanceof Error) out = json(cut(`${v.name}: ${v.message}`, 500));
      else if (v instanceof Date) out = json(String(v));
      else if (typeof (v as Node).nodeType === 'number' && typeof (v as Node).nodeName === 'string') out = `"<${(v as Node).nodeName.toLowerCase()}>"`;
      else if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) out = `"${v.constructor.name} of ${v.byteLength} bytes"`;
      else if (depth <= 0) out = Array.isArray(v) ? '["…"]' : '{"…":"…"}';
      else {
        const inside = above.concat([v]), parts: string[] = [];
        const one = (name: string, read: () => unknown) => {
          let said;
          try { said = show(read(), depth - 1, inside, budget); } catch { said = '"(could not be read)"'; }
          parts.push(name + said);
        };
        if (Array.isArray(v)) {
          for (let i = 0; i < v.length && i < 30 && budget.n > 0; i++) one('', () => v[i]);
          if (v.length > parts.length) parts.push(`"… ${v.length} in all"`);
          return `[${parts.join(',')}]`;
        }
        if (v instanceof Map) v.forEach((x, k) => { if (parts.length < 30 && budget.n > 0) one(`${typeof k === 'string' ? json(cut(k, 80)) : show(k, 0, inside, budget)}:`, () => x); });
        else if (v instanceof Set) v.forEach((x) => { if (parts.length < 30 && budget.n > 0) one('', () => x); });
        else for (const k in v) {
          if (parts.length >= 30 || budget.n <= 0) { parts.push('"…":"…"'); break; }
          if (Object.prototype.hasOwnProperty.call(v, k)) one(`${json(cut(k, 80))}:`, () => (v as Record<string, unknown>)[k]);
        }
        return `{${parts.join(',')}}`;
      }
    } catch { out = '"(could not be read)"'; }
    budget.n -= out.length;
    return out;
  }
  function error(e: Error): string {
    const says = `${e.name}: ${e.message}`, stack = typeof e.stack === 'string' ? e.stack.split('\n').slice(0, 6).join('\n') : '';
    return !stack ? says : stack.indexOf(e.message) >= 0 ? stack : `${says}\n${stack}`;
  }
  const text = (v: unknown) => typeof v === 'string' ? v : v instanceof Error ? error(v) : show(v, 3, [], { n: 1200 });
  /** What the console would show, with "%s" filled in. */
  function said(args: unknown[]): string {
    const rest = args.slice(0, 20);
    let head = '';
    if (typeof rest[0] === 'string' && rest.length > 1) {
      head = cut(rest.shift() as string, 2000).replace(/%([sdifoOc%])/g, (m, c: string) => {
        if (c === '%') return '%';
        if (!rest.length) return m;
        const v = rest.shift();
        return c === 'c' ? '' : cut(text(v), 1000);
      });
    }
    return cut((head ? [head] : []).concat(rest.map((v) => cut(text(v), 1500))).join(' '), 2000);
  }
  function log(level: string, make: () => string) {
    // reading a value can run the page's own code, which can log again
    if (busy) return;
    busy = true;
    try { add({ k: 'log', at: Date.now(), l: level, t: make(), p: here() }); } catch { /* never the page's problem */ }
    busy = false;
  }

  const real = window.console as unknown as Record<string, (...a: unknown[]) => void>;
  [['log', 'info'], ['info', 'info'], ['warn', 'warn'], ['error', 'error']].forEach(([name, level]) => {
    const own = real[name!];
    if (typeof own !== 'function') return;
    try {
      real[name!] = function (this: unknown, ...args: unknown[]) {
        log(level!, () => said(args));
        return own.apply(this === undefined ? real : this, args);
      };
    } catch { /* a frozen console stays as it is */ }
  });
  window.addEventListener('error', (e) => {
    const from = e.target as (HTMLElement & { src?: string; href?: string }) | null;
    if (from && from !== (window as unknown) && from.nodeName) {
      // What comes from the app is a request already. Only what came from elsewhere is news.
      const url = String(from.src || from.href || '');
      if (/^https?:/.test(url) && url.indexOf(`${location.origin}/`) !== 0) log('error', () => `Could not load ${url}`);
      return;
    }
    log('error', () => e.error instanceof Error ? error(e.error) : `${e.message}${e.filename ? ` (${e.filename}:${e.lineno})` : ''}`);
  }, true);
  window.addEventListener('unhandledrejection', (e) => log('error', () => `Unhandled rejection: ${text(e.reason)}`));

  every(() => { room = 200; }, 10000);

  // ---- the location that Cairvio plays. As long as it plays none, the phone's own answers.

  const ownPlace = navigator.geolocation as Geolocation | undefined;
  type Got = { lat: number; lon: number; accuracy: number; heading: number | null; speed: number; at: number; lost?: undefined } | { lost: true };
  let sign: HTMLElement | null = null;
  const where = (): Promise<Got | null> => get!(events.replace(/events$/, 'place'), { credentials: 'same-origin', cache: 'no-store' })
    .then((r) => (r.status === 200 ? r.json() as Promise<Got> : null)).catch(() => null)
    .then((g) => { showSign(!!g); return g; });
  /** The phone says it too, so nobody takes it for where they are. */
  function showSign(on: boolean) {
    try {
      if (!on || !top) { if (sign) sign.remove(); sign = null; return; }
      if (sign && sign.isConnected) return;
      const first = !sign;
      sign = document.createElement('div');
      sign.textContent = 'Played location';
      sign.style.cssText = 'all:initial;position:fixed;z-index:2147483647;top:calc(env(safe-area-inset-top, 0px) + 6px);left:50%;transform:translateX(-50%);padding:4px 10px;border-radius:12px;background:#18181bdd;color:#fff;font:600 12px system-ui;pointer-events:none';
      document.documentElement.appendChild(sign);
      if (first) later(function look() { if (sign) where().then(() => later(look, 3000)); }, 3000);
    } catch { /* never the page's problem */ }
  }
  const position = (g: Exclude<Got, { lost: true }>) => {
    const coords = { latitude: g.lat, longitude: g.lon, accuracy: g.accuracy, altitude: null, altitudeAccuracy: null, heading: g.heading, speed: g.speed };
    return { coords: { ...coords, toJSON: () => coords }, timestamp: g.at, toJSON: () => ({ coords, timestamp: g.at }) } as GeolocationPosition;
  };
  const lost = () => ({ code: 2, message: 'No signal (played by Cairvio)', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }) as GeolocationPositionError;
  // on a turn of its own, so a mistake in the page's function counts as the page's
  const give = (g: Got, ok: PositionCallback, no?: PositionErrorCallback | null) => { later(() => { if (g.lost) { if (no) no(lost()); } else ok(position(g)); }, 0); };
  if (get) {
    const own = ownPlace && { now: ownPlace.getCurrentPosition.bind(ownPlace), watch: ownPlace.watchPosition.bind(ownPlace), clear: ownPlace.clearWatch.bind(ownPlace) };
    const watches: Record<number, () => void> = {};
    let next = 1000000;
    const played = {
      getCurrentPosition(ok: PositionCallback, no?: PositionErrorCallback | null, o?: PositionOptions) {
        where().then((g) => { if (g) give(g, ok, no); else if (own) own.now(ok, no, o); else if (no) give({ lost: true }, ok, no); });
      },
      watchPosition(ok: PositionCallback, no?: PositionErrorCallback | null, o?: PositionOptions) {
        const id = next++;
        let on = true, phone: number | null = null, before = '';
        const leave = () => { if (phone !== null && own) own.clear(phone); phone = null; };
        const look = () => { where().then((g) => {
          if (!on) return;
          if (g) {
            leave();
            // who stands still gets no news
            const now = g.lost ? 'lost' : [g.lat, g.lon, g.speed].join();
            if (now !== before) { before = now; give(g, (p) => { if (on) ok(p); }, (e) => { if (on && no) no(e); }); }
          } else { before = ''; if (phone === null && own) phone = own.watch(ok, no, o); }
          later(look, 1000);
        }); };
        watches[id] = () => { on = false; leave(); };
        look();
        return id;
      },
      clearWatch(id: number) { const end = watches[id]; if (end) { delete watches[id]; end(); } else if (own) own.clear(id); },
    };
    try {
      if (ownPlace) Object.keys(played).forEach((name) => { Object.defineProperty(ownPlace, name, { configurable: true, writable: true, value: played[name as keyof typeof played] }); });
      else Object.defineProperty(navigator, 'geolocation', { configurable: true, value: played });
      const may = navigator.permissions, query = may && may.query.bind(may);
      if (query) Object.defineProperty(may, 'query', { configurable: true, writable: true, value: (what: PermissionDescriptor) => !what || what.name !== 'geolocation' ? query(what)
        : where().then((g) => (g ? { name: 'geolocation', state: 'granted', onchange: null, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true } as unknown as PermissionStatus : query(what))) });
    } catch { /* stays the phone's own */ }
  }
  if (!top) return;

  let last = '';
  function opened(ms?: number) {
    try {
      const path = here();
      if (path === last && ms === undefined) return;
      last = path;
      add(ms === undefined ? { k: 'open', at: Date.now(), p: path } : { k: 'open', at: Date.now(), p: path, ms });
    } catch { /* never the page's problem */ }
  }
  const h = window.history as unknown as Record<string, (...a: unknown[]) => unknown>;
  ['pushState', 'replaceState'].forEach((name) => {
    const own = h[name];
    if (typeof own !== 'function') return;
    try { h[name] = function (this: unknown, ...args: unknown[]) { const r = own.apply(this, args); opened(); return r; }; } catch { /* stays as it is */ }
  });
  window.addEventListener('popstate', () => opened());
  window.addEventListener('hashchange', () => opened());
  // "load" is over only after its listeners ran
  window.addEventListener('load', () => { later(() => {
    let ms = 0;
    try { ms = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).loadEventEnd || performance.now(); } catch { /* an older phone */ }
    last = '';
    opened(Math.round(ms));
  }, 0); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) { last = ''; opened(); } });
  window.addEventListener('pagehide', () => { if (!last) opened(); flush(); });

  const alive = () => { if (document.visibilityState !== 'hidden' && Date.now() - sent > 4000) { list.push({ k: 'hi', at: Date.now() }); flush(); } };
  every(alive, 5000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); else alive(); });
}

/** The script as the phone gets it. */
export const watchScript = () => `(${watch.toString()})(${JSON.stringify(`${OWN}events`)});`;
