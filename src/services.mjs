// The services a project can be plugged into, each described by one file: templates/services/<id>.json.
//   name     what a person calls it
//   hosts    where its git addresses point, so a project's own remote says that it is used
//   newPage  the page where a person makes an empty project there; without it the service is not offered by name (src/places.mjs)
//   order    its place in that list
//   address  what an address there looks like
//   cards    true when Cairvio can keep the cards there (lib/board.mjs)
//   checks   the checks after a push: { path, template, folder }, the file to add, the text it gets, and where such files live
// The questions at setup (src/uses.mjs) and the files Cairvio keeps (src/glue.mjs) both read these. A service whose file leaves
// `cards` or `checks` out is recognised, and those answers are not offered for it.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const FOLDER = resolve(import.meta.dirname, '../templates/services');
const text = file => readFileSync(join(FOLDER, file), 'utf8').replace(/\r\n/g, '\n');

export const SERVICES = new Map(readdirSync(FOLDER).filter(f => f.endsWith('.json')).sort().map(f => {
  const s = JSON.parse(text(f));
  return [f.slice(0, -'.json'.length), { ...s, ...(s.checks ? { checks: { ...s.checks, content: text(s.checks.template) } } : {}) }];
}));

/** { host, repo } of a git address (https, ssh or git@host:owner/name), or null for a folder on this computer. */
export function readRemote(url) {
  const u = String(url ?? '').trim();
  const m = /^(?:https?|ssh|git):\/\/(?:[^/\s]+@)?([^@:/\s]+)(?::\d*)?\/(.+)$/i.exec(u) ?? /^(?:[^@/\s]+@)?([^@:/\\\s]{2,}):(?!\/\/)(.+)$/.exec(u);
  // an @ further on: a mistyped address, whose password would be shown as part of the name
  if (!m || m[2].includes('@')) return null;
  const repo = m[2].replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
  return { host: m[1].toLowerCase(), repo };
}

/** The id of the service at a host, or null for one Cairvio has no file for. A studio's own GitLab nearly always has that in its name, or in git config cairvio.gitlab. */
export const serviceAt = (host, ownGitlab = '') => {
  const h = String(host ?? '').toLowerCase().replace(/:\d+$/, '');
  if (/(?:^|[.-])gitlab\./.test(h) || (ownGitlab && h === ownGitlab.trim().toLowerCase())) return 'gitlab';
  return [...SERVICES].find(([, s]) => s.hosts.some(x => h === x || h === `ssh.${x}` || h === `www.${x}`))?.[0] ?? null;
};
