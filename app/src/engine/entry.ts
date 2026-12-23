import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';
import { OWN } from './phone-watch';

export const CODES = `${OWN}in/`;
const MOST_TRIES = 10;

/** An address of a network at home or at work, never one of the internet. */
export const isPrivate = (ip: string) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);
export const page = (words: string, more = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Cairvio</title><body style="font:18px system-ui;margin:3em 1.5em">${words}${more}</body></html>`;
const PAGE = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const deviceOf = (agent: string) => /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android phone' : 'Phone';

export interface Came { device: string; seen: number }

/** Who may come in through a door: a code that works once, then a cookie. Every door for a phone has this one lock. */
export function lock({ landing, button, refused, came }: { /** Where a phone lands once it is in. */ landing: string; /** The words on the button of a phone without scripts. */ button: string; refused: string; came: () => void }) {
  let code = '';
  const newCode = () => { code = randomBytes(32).toString('base64url'); };
  newCode();
  /** The phones that came in, by their cookie, the last one last. */
  const phones = new Map<string, Came>();
  const tries = new Map<string, { n: number; until: number }>();
  const answer = (res: ServerResponse, status: number, body: string, headers: OutgoingHttpHeaders = {}) => {
    res.writeHead(status, { ...PAGE, ...(status >= 400 ? { connection: 'close' } : {}), ...headers });
    res.end(body);
  };
  const self = {
    phones,
    /** A cookie is shared by all ports of an address, so each door has a name of its own. */
    cookie: '',
    code: () => code,
    answer,
    who(req: IncomingMessage): Came | null {
      for (const part of String(req.headers.cookie ?? '').split(';')) {
        const at = part.indexOf('=');
        const p = part.slice(0, at).trim() === self.cookie ? phones.get(part.slice(at + 1).trim()) : undefined;
        if (p) return p;
      }
      return null;
    },
    comeIn(req: IncomingMessage, res: ServerResponse, given: string) {
      req.resume();
      const from = req.socket.remoteAddress ?? '', now = Date.now();
      const known = tries.get(from), t = known && known.until > now ? known : { n: 0, until: now + 60_000 };
      if (t.n >= MOST_TRIES) return answer(res, 429, page('<p>Too many tries. Wait a minute, then scan the code again.</p>'));
      if (!same(given, code)) {
        if (self.who(req)) return answer(res, 303, '', { location: landing });
        if (tries.size > 1000) tries.clear();
        tries.set(from, { ...t, n: t.n + 1 });
        return answer(res, 403, page('<p>This code was used already.</p><p>Scan the one that is in Cairvio now.</p>'));
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        // An app that shows a preview of a link only gets this far, so the code is still good for the phone.
        // No form-action: a browser holds it against every redirect that follows, and the app may send who isn't signed in elsewhere.
        const nonce = randomBytes(16).toString('base64');
        return answer(res, 200, page(`<form method="post"><button style="font:inherit">${button}</button></form>`, `<script nonce="${nonce}">document.forms[0].submit()</script>`),
          { 'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'` });
      }
      if (req.method !== 'POST') return answer(res, 405, refused);
      newCode();
      const mine = randomBytes(32).toString('base64url');
      phones.set(mine, { device: deviceOf(String(req.headers['user-agent'] ?? '')), seen: now });
      if (phones.size > 50) phones.delete(phones.keys().next().value!);
      came();
      answer(res, 303, '', { location: landing, 'set-cookie': `${self.cookie}=${mine}; HttpOnly; SameSite=Lax; Path=/` });
    },
  };
  return self;
}
