// Linked multi-repo workspace helpers (project.repos in workflow/config/project.json): resolve sibling repos,
// parse qualified card references (route#12, owner/repo#12), detect local file:/link: overrides, and summarize
// sibling status (open worktrees, unpushed commits, package version drift, kit version drift). Pure apart from injected readers.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { boardAt } from './boarduse.mjs';
import { appLines } from './release.mjs';

/** Normalized linked repos from `config.project.repos`: [{ alias, path, absPath, repo, use, pkgName }]. `use`: which board its cards are on (lib/boarduse.mjs). */
export function linkedRepos(config, root = process.cwd(), readJson = readJsonIf) {
  const raw = config?.project?.repos;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out = [];
  for (const [alias, entry] of Object.entries(raw)) {
    if (!entry) continue;
    const spec = typeof entry === 'string' ? { path: entry } : entry;
    const relPath = String(spec.path ?? '').trim();
    if (!relPath) continue;
    const absPath = resolve(root, relPath);
    const siblingPkg = readJson(join(absPath, 'package.json'));
    const siblingCairvio = readJson(join(absPath, 'cairvio.json'));
    const siblingBoard = siblingCairvio?.board
      ?? readJson(join(absPath, 'workflow', 'config', 'board.json'))?.board
      ?? readJson(join(absPath, 'workflow', 'config.json'))?.board;
    const named = String(spec.repo ?? siblingBoard?.repo ?? siblingCairvio?.repo ?? '').trim() || null;
    const chosen = boardAt(absPath, named);
    const repo = named ?? chosen?.repo ?? null;
    const pkgName = String(spec.package ?? siblingPkg?.name ?? '').trim() || null;
    out.push({ alias, path: relPath, absPath, repo, use: chosen?.use ?? 'github', ...(chosen?.unsure ? { unsure: true } : {}), pkgName });
  }
  return out;
}

function readJsonIf(file) {
  try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { return null; }
}

/**
 * Parses a card reference: "42", "#42", "route#12", or "owner/repo#12".
 * Returns { number, repo, alias, label } or null if invalid.
 */
export function parseCardRef(raw, boardRepo, repos = []) {
  const s = String(raw ?? '').trim();
  const bare = /^#?([1-9]\d*)$/.exec(s);
  if (bare) return { number: Number(bare[1]), repo: boardRepo, alias: null, label: `#${bare[1]}` };
  const qual = /^([\w.-]+(?:\/[\w.-]+)?)#([1-9]\d*)$/.exec(s);
  if (!qual) return null;
  const [, head, num] = qual;
  const n = Number(num);
  if (head.includes('/')) {
    if (boardRepo && head.toLowerCase() === boardRepo.toLowerCase()) return { number: n, repo: boardRepo, alias: null, label: `#${n}` };
    const match = repos.find((r) => r.repo && r.repo.toLowerCase() === head.toLowerCase());
    return { number: n, repo: match?.repo ?? head, alias: match?.alias ?? null, label: match ? `${match.alias}#${n}` : `${head}#${n}` };
  }
  const byAlias = repos.find((r) => r.alias.toLowerCase() === head.toLowerCase());
  if (!byAlias?.repo) return null;
  return { number: n, repo: byAlias.repo, alias: byAlias.alias, label: `${byAlias.alias}#${n}` };
}

/**
 * Resolves where a `--chat "<prompt>"` command should start: parent (`mainDir`) or linked child repo(s).
 * - With `explicitRepo` (`--repo <alias>`): routes to that child repo and strips `<alias>#` from card refs in `prompt`.
 * - Without `explicitRepo`: if `prompt` is a `/work <refs...>` command (or carries `<alias>#<n>` refs), splits by repo so
 *   parent cards launch in `mainDir` and each linked child's cards launch in its `absPath` with bare numbers.
 */
export function resolveChatTargets(prompt, mainDir, repos = [], explicitRepo = '') {
  const text = String(prompt ?? '').trim();
  const findAlias = (name) => repos.find((r) => r.alias.toLowerCase() === String(name ?? '').toLowerCase());
  const findByHead = (head) => {
    const h = String(head ?? '').toLowerCase();
    return repos.find((r) => r.alias.toLowerCase() === h || (r.repo && r.repo.toLowerCase() === h)) ?? null;
  };
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripEntry = (s, entry) => {
    const heads = [entry.alias, ...(entry.repo ? [entry.repo] : [])].map(escapeRe).join('|');
    return s.replace(new RegExp(`(?<![\\w./-])(?:${heads})#(\\d+)`, 'gi'), '$1');
  };
  if (explicitRepo) {
    const entry = findByHead(explicitRepo);
    if (!entry) throw new Error(`Unknown linked repo "${explicitRepo}"${repos.length ? ` (project.repos has: ${repos.map((r) => r.alias).join(', ')})` : ''}.`);
    return [{ dir: entry.absPath, alias: entry.alias, prompt: stripEntry(text, entry) }];
  }
  const work = /^(\/work)\s+(.+)$/i.exec(text);
  if (work && repos.length) {
    const tokens = work[2].trim().split(/\s+/);
    const groups = new Map(); // '' (parent) or alias -> tokens[]
    let allCardRefs = true;
    for (const tok of tokens) {
      const qual = /^([\w.-]+(?:\/[\w.-]+)?)#([1-9]\d*)$/.exec(tok);
      const bare = /^#?([1-9]\d*)$/.exec(tok);
      if (qual) {
        const entry = findByHead(qual[1]);
        if (!entry) { allCardRefs = false; break; }
        groups.set(entry.alias, [...(groups.get(entry.alias) ?? []), qual[2]]);
      } else if (bare) {
        groups.set('', [...(groups.get('') ?? []), bare[1]]);
      } else {
        allCardRefs = false;
        break;
      }
    }
    if (allCardRefs && groups.size > 0) {
      const out = [];
      for (const [key, nums] of groups) {
        if (!key) out.push({ dir: mainDir, alias: null, prompt: `${work[1]} ${nums.join(' ')}` });
        else {
          const entry = findAlias(key);
          out.push({ dir: entry.absPath, alias: entry.alias, prompt: `${work[1]} ${nums.join(' ')}` });
        }
      }
      return out;
    }
  }
  // Other commands or prompts containing qualified card refs (e.g. "/build route#12", "/spec owner/repo#7"):
  // route to the child repo when all qualified refs belong to a single linked repo and no bare parent card ref is mixed in.
  if (repos.length) {
    const hasBareCard = /^\/[a-z]+\s+/i.test(text) && text.split(/\s+/).slice(1).some((tok) => /^#?[1-9]\d*$/.test(tok));
    const matched = new Set();
    for (const m of text.matchAll(/(?<![\w./-])([\w.-]+(?:\/[\w.-]+)?)#([1-9]\d*)\b/g)) {
      const entry = findByHead(m[1]);
      if (entry) matched.add(entry.alias);
    }
    if (matched.size === 1 && !hasBareCard) {
      const entry = findAlias([...matched][0]);
      return [{ dir: entry.absPath, alias: entry.alias, prompt: stripEntry(text, entry) }];
    }
  }
  return [{ dir: mainDir, alias: null, prompt: text }];
}

/** Local file: or link: dependencies in a package.json (forbidden when shipping to main). */
export function localLinkDeps(pkg) {
  const out = [];
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [dep, spec] of Object.entries(pkg?.[field] ?? {})) {
      const s = String(spec ?? '').trim();
      if (/^(?:file|link):/i.test(s)) out.push({ field, dep, spec: s });
    }
  }
  return out;
}

/** Local link entries in a package-lock.json (`"link": true` or `file:`/`link:` resolved/spec). */
export function localLinkLock(lock) {
  const out = [];
  const pkgs = lock?.packages;
  if (!pkgs || typeof pkgs !== 'object') return out;
  for (const [key, entry] of Object.entries(pkgs)) {
    if (!key || !entry || typeof entry !== 'object') continue;
    if (entry.link === true) out.push({ dep: key, spec: String(entry.resolved ?? 'link:true') });
    else if (typeof entry.resolved === 'string' && /^(?:file|link):/i.test(entry.resolved)) out.push({ dep: key, spec: entry.resolved });
  }
  return out;
}

/** Compares how `appPkg` pins a sibling package against `siblingPkg.version`. */
export function packageDrift(appPkg, siblingPkg, { repo = null, pkgName = null } = {}) {
  const name = pkgName ?? siblingPkg?.name;
  const version = siblingPkg?.version;
  if (!appPkg || !name) return null;
  const lines = appLines(appPkg, { name, repo, to: version ?? '' });
  if (!lines.length) return null;
  const { dep, from, to } = lines[0];
  const localLink = /^(?:file|link):/i.test(from);
  const behind = Boolean(version && !localLink && to && to !== from);
  return { dep, pinned: from, siblingVersion: version ?? null, behind, localLink, next: to };
}

/** Parses `git worktree list --porcelain` into non-main worktrees [{ dir, branch }]. */
export function parseWorktrees(porcelain, mainDir) {
  const norm = (p) => { try { return realpathSync(p).toLowerCase(); } catch { return resolve(p).toLowerCase(); } };
  const mainNorm = norm(mainDir);
  const blocks = String(porcelain ?? '').split(/\r?\n\r?\n/).filter((b) => b.trim());
  // Git always lists the main worktree first (block 0); also check normalized realpath for safety.
  return blocks.slice(1).map((block) => {
    const dir = /^worktree (.+)$/m.exec(block)?.[1]?.trim();
    const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1]?.trim() ?? null;
    return dir && norm(dir) !== mainNorm ? { dir, branch } : null;
  }).filter(Boolean);
}

/** Local-only status of one sibling repo (no network). */
export function siblingStatus(entry, { appPkg = null, appKitVersion = null, runGit }) {
  const exists = existsSync(entry.absPath);
  if (!exists) return { ...entry, missing: true, sessions: [], unpushed: 0, drift: null, kitVersion: null, kitBehind: false };
  const siblingPkg = readJsonIf(join(entry.absPath, 'package.json'));
  const drift = packageDrift(appPkg, siblingPkg, { repo: entry.repo, pkgName: entry.pkgName });
  const siblingCairvio = readJsonIf(join(entry.absPath, 'cairvio.json'));
  const recordPath = join(entry.absPath, 'workflow', 'record');
  const kitVersion = (typeof siblingCairvio?.version === 'string' && siblingCairvio.version)
    || (existsSync(recordPath) ? (/^version=(\S+)/m.exec(readFileSync(recordPath, 'utf8'))?.[1] ?? null) : null);
  const kitBehind = Boolean(appKitVersion && kitVersion && kitVersion !== appKitVersion);
  const wtRaw = runGit(entry.absPath, 'worktree', 'list', '--porcelain') ?? '';
  const sessions = parseWorktrees(wtRaw, entry.absPath).map((w) => {
    const cards = w.branch ? (runGit(entry.absPath, 'config', '--get', `branch.${w.branch}.card`) ?? '').trim() : '';
    return { branch: w.branch ?? basename(w.dir), cards: cards ? cards.split(',').filter(Boolean) : [] };
  });
  const unpushedRaw = runGit(entry.absPath, 'rev-list', '--count', '@{u}..HEAD')
    ?? runGit(entry.absPath, 'rev-list', '--count', 'origin/main..main')
    ?? runGit(entry.absPath, 'rev-list', '--count', 'origin/master..master')
    ?? '0';
  const unpushed = Number.parseInt(unpushedRaw, 10) || 0;
  return { ...entry, missing: false, sessions, unpushed, drift, kitVersion, kitBehind };
}

/** Plain-English lines summarizing linked repos for `status.mjs` and `/next`. */
export function formatWorkspaceLines(statuses) {
  if (!statuses.length) return [];
  const lines = ['Linked repos'];
  for (const s of statuses) {
    if (s.missing) { lines.push(`  ${s.alias}: missing at ${s.path}`); continue; }
    const bits = [];
    if (s.sessions.length) {
      bits.push(`${s.sessions.length} session${s.sessions.length === 1 ? '' : 's'} (${s.sessions.map((x) => x.branch + (x.cards.length ? ` #${x.cards.join(',#')}` : '')).join(', ')})`);
    }
    if (s.unpushed > 0) bits.push(`${s.unpushed} unpushed`);
    if (s.drift?.localLink) bits.push(`LOCAL LINK (${s.drift.dep}: ${s.drift.pinned})`);
    else if (s.drift?.behind) bits.push(`version drift (${s.drift.dep}: ${s.drift.pinned} -> ${s.drift.siblingVersion})`);
    if (s.kitBehind) bits.push(`kit ${s.kitVersion}`);
    lines.push(`  ${s.alias}: ${bits.length ? bits.join(' · ') : 'clean and in step'}`);
  }
  return lines;
}
