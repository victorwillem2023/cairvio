// Which shell commands wait for the owner's word or touch the owner's files (stop-points.mjs). Apart from owner-words.mjs, so an
// update that keeps a project's own edited owner-words.mjs still gives stop-points.mjs every name it imports.
import { homedir } from 'node:os';
import { basename, resolve } from 'node:path';
import { bareWords, blocksOf, braced, ENV_PRE, givenText, insides, joined, shellSegments, shellTokens, standing, ticksOpened, windowsDrive, withoutHeredocs } from './shell-words.mjs';
import { LOOKS, TAKES_AWAY, WRITES } from './stop-files.mjs';

export { GUARD_PATHS, homeGuards, ownersOnly, pluginFolder } from './stop-files.mjs';

/** A search for a text, with nothing in it a shell would run: each word is plain or closed in quotes. ripgrep's --pre runs a program. */
const SEARCH = /^(?:grep|egrep|fgrep|rg|findstr|select-string|sls)(?:\.exe)?(?:[ \t]+(?!--(?:pre|hostname-bin)\b)(?:"[^"`$\n]*"|'[^'\n]*'|[^\s"'`$(){}<>;&|]+))+(?:[ \t]+2>[ \t]*(?:\/dev\/null|\$null))?$/i;
/** What only shows the lines it is given; anything else after a search's pipe may run them. */
const SHOWS = /^(?:grep|egrep|fgrep|findstr|select-string|sls|head|tail|wc|sort|uniq|less|more|cat|cut|nl|select(?:-object)?|measure(?:-object)?|sort-object|format-(?:table|list)|ft|fl|out-(?:string|host))(?:\.exe)?(?=\s|$)[^<>]*$/i;

/**
 * The command without its searches: `grep "git commit"` commits nothing. Read line by line as it stands, before a line that goes on is
 * joined: a folder's backslash at a line end would hide the next line in the search. All of it stays when the search's lines go
 * to a program that may run them, and when a block, a loop or a (...) could hand them on.
 */
function withoutSearches(command) {
  const c = String(command ?? '');
  if (/[(){}`]|\b(?:do|then|else)\b/.test(c)) return c;
  let at = 0;
  const parts = shellSegments(c).map((text) => { const from = c.indexOf(text, at); at = from + text.length; return { text, from, to: at }; });
  const piped = (i) => i + 1 < parts.length && /^\s*\|(?!\|)/.test(c.slice(parts[i].to, parts[i + 1].from));
  const shown = (i) => !piped(i) || (SHOWS.test(parts[i + 1].text) && shown(i + 1));
  let out = '', done = 0;
  parts.forEach((p, i) => { if (SEARCH.test(p.text) && shown(i)) { out += `${c.slice(done, p.from)} `; done = p.to; } });
  return out + c.slice(done);
}

/** A git command without the text of its message (-m) or of what it looks for (--grep): naming a push there pushes nothing. A text a shell would still run something in stays. */
function withoutMessages(command) {
  const s = String(command ?? '');
  // an escaped quote ends in another place in Bash than in PowerShell, so then nothing is left out
  if (/\\["']/.test(s) || !/\bgit\b/i.test(s)) return s;
  let out = '', done = 0, from = 0;
  for (const m of s.matchAll(/"[^"]*"|'[^']*'|[;&|\n]/g)) {
    if (m[0].length < 2) { from = m.index + 1; continue; }
    const before = s.slice(from, m.index);
    if (/^\s*git(?:\.exe)?\s/i.test(before) && /\s(?:-[a-z]*m|--message|--grep)[\s=]*$/.test(before) && (m[0][0] === "'" || !/[`$]/.test(m[0]))) {
      out += `${s.slice(done, m.index)}""`;
      done = m.index + m[0].length;
    }
  }
  return out + s.slice(done);
}

const WORD = `(?!-)(?:"[^"]*"|'[^']*'|[^\\s"'])+`;
// git with any options before its subcommand (git -C <dir> -c x=y commit), the subcommand in quotes too, and what Start-Process
// hands to it (-ArgumentList "push")
const GIT_TO = `git(?:\\.exe)?["']?(?:\\s+(?:-(?:[Cc]|WorkingDirectory|WindowStyle|Verb|RedirectStandard\\w+)\\s+${WORD}|--(?:git-dir|work-tree|namespace)\\s+${WORD}|--?[\\w-]+(?:=${WORD})?))*(?:\\s+|\\s+-\\w+:\\s*)[@("']*`;
// where a command starts: also in a PowerShell block ({git push}), by its full path, and after Start-Process or cmd /c
const START = `(?:^|[;&|({\\n])\\s*(?:(?:start-process|saps|start)\\s+(?:-FilePath\\s+)?|cmd(?:\\.exe)?\\s+/c\\s+)?(?:"[^"\\n]*[\\\\/]|'[^'\\n]*[\\\\/]|["']|[^\\s"';&|({]*[\\\\/])?`;

const API_ARG = /^(?:-[XfFHqtRp]|--(?:method|field|raw-field|input|form|header|jq|template|repo|hostname|cache|preview))$/i;
/** Normalizes shell quotes, backslash escapes, %2F/%20 and double slashes in a gh/glab api call. */
const apiNorm = (s) => s.replace(/["']+/g, '').replace(/\\([^\s])/g, '$1').replace(/%2f/gi, '/').replace(/%20/gi, ' ').replace(/(?<!:)\/{2,}/g, '/');
/** Each `gh api` / `glab api` call in a command with its normalized endpoint, raw slice and whether the target ends in a shell variable. */
function apiCalls(c, tool) {
  const re = new RegExp(`(?:^|[;&|({\\s])(?:[^\\s"']*[/\\\\])?${tool}(?:\\.exe)?["']?(?:\\s+(?:-R|--repo|--hostname)[\\s=]+\\S+)*\\s+["']?api\\b([^\\n]*)`, 'gi');
  return [...c.matchAll(re)].map((m) => {
    const raw = m[1].replace(/[;&|].*$/, ''), toks = raw.match(/(?:"[^"]*"|'[^']*'|\\.|[^\s"'<>|;&()])+/g) ?? [], pos = [];
    for (let i = 0; i < toks.length; i++) { if (toks[i].startsWith('-')) { if (API_ARG.test(toks[i])) i++; continue; } pos.push(apiNorm(toks[i])); }
    const ep = pos[0] ?? '', tail = ep.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').at(-1) ?? '';
    return { raw, norm: apiNorm(raw), ep, unclear: !ep || /[$`]/.test(tail) };
  });
}
const API_LIST = '(?:\\/(?![\\w$])|(?!\\/[\\w$]|[\\w-]))';
const API_SENDS = /\s(?:-f|-F|--field|--raw-field|--input|--form)\b|(?:-X|--method)[\s=]*["']?(?:POST|PUT|DELETE|PATCH)\b/i;

/** The same for a merge request through glab, GitLab's command line. */
function labWord(c) {
  const glab = (rest) => new RegExp(`(?:\\b|${START})glab(?:\\.exe)?["']?(?:\\s+(?:-R|--repo|--hostname)[\\s=]+\\S+)*\\s+["']?${rest}`, 'i').test(c);
  const mr = (verbs) => glab(`mr["']?(?:\\s+(?:-R|--repo)[\\s=]+\\S+)*\\s+["']?(?:${verbs})(?![\\w-])`);
  const calls = apiCalls(c, 'glab');
  if (mr('merge|accept') || calls.some(({ raw, norm, ep }) => (/(?:^|\/)merge_requests\/[^/]+\/merge(?![\w-])/i.test(ep) && API_SENDS.test(raw)) || /\bmergeRequestAccept\b/.test(norm))) return 'merge';
  if (mr('create|new|for|reopen|rebase') || (mr('update') && /\s(?:--ready|-r)\b/.test(c))
    || calls.some(({ raw, norm, ep, unclear }) => (API_SENDS.test(raw) && (unclear || new RegExp(`(?:^|\\/)(?:merge_requests|repository\\/(?:commits|branches|files\\/[^\\s?#]+))${API_LIST}`, 'i').test(ep))) || /\bmergeRequestCreate\b/.test(norm))) return 'push';
  return null;
}

/** Opening, readying or landing a pull request through gh, also by its API. The whole line is read: a word too many waits for the owner, one too few doesn't. */
function pullWord(c) {
  // in capitals only where a command starts, like git: a message may say "GH PR merge"
  const gh = (rest) => { const at = `gh(?:\\.exe)?["']?(?:\\s+(?:-R|--repo|--hostname)[\\s=]+\\S+)*\\s+["']?${rest}`; return new RegExp(`\\b${at}`).test(c) || new RegExp(`${START}${at}`, 'i').test(c); };
  const lab = labWord(c);
  if (lab) return lab;
  const pr = (verbs) => gh(`pr["']?(?:\\s+(?:-R|--repo)[\\s=]+\\S+)*\\s+["']?(?:${verbs})(?![\\w-])`);
  const calls = apiCalls(c, 'gh');
  const get = (raw) => /(?:-X|--method)[\s=]*["']?GET\b/i.test(raw);
  const put = (raw) => /(?:-X|--method)[\s=]*["']?PUT\b/i.test(raw);
  const sends = (raw) => !get(raw) && (/\s(?:-f|-F|--field|--raw-field|--input)\b|(?:-X|--method)[\s=]*["']?(?:POST|PATCH)\b/i.test(raw));
  if (pr('merge') || calls.some(({ raw, norm, ep, unclear }) => (put(raw) && (unclear || /(?:^|\/)pulls\/[^/]+\/merge(?![\w-])/i.test(ep))) || (sends(raw) && new RegExp(`(?:^|\\/)repos\\/[^\\s]+\\/merges${API_LIST}`, 'i').test(ep)) || /\b(?:merge|enqueue)PullRequest\b|\benablePullRequestAutoMerge\b/.test(norm))) return 'merge';
  // a branch moved straight on GitHub is a push
  if (calls.some(({ raw, ep }) => /(?:^|\/)git\/refs\/heads\//i.test(ep) && (sends(raw) || /(?:-X|--method)[\s=]*["']?(?:PUT|DELETE)\b/i.test(raw)))) return 'push';
  if (pr('create|new|ready|reopen|revert') || calls.some(({ raw, norm, ep, unclear }) => (sends(raw) && (unclear || new RegExp(`(?:^|\\/)repos\\/[^\\s]+\\/pulls${API_LIST}`, 'i').test(ep))) || /\b(?:createPullRequest|markPullRequestReadyForReview)\b/.test(norm))) return 'push';
  return null;
}

/** The command as far as something in it runs. */
export const asRun = (command) => joined(ticksOpened(withoutMessages(withoutHeredocs(withoutSearches(command)))));

/** Whether a command finishes a session. In a project that works with pull requests that also puts the work on GitHub. */
export const finishes = (command) => /\bsession(?:\.mjs)?\b[^|;&\n]*--finish\b/.test(asRun(command));

/** What a shell command would do that waits for the owner: 'merge' (a pull request onto main), 'push', 'commit' or null. */
export const needsWord = (command) => needsWords(command)[0] ?? null;

/** Every word it waits for: a merge is no yes to the commit or the push in the same line. */
export function needsWords(command) {
  const read = asRun(command);
  // Start-Process git -ArgumentList @("-C","C:\app","push"): the list as plain words
  const lists = shellSegments(read).filter((s) => /\b(?:start-process|saps)\b/i.test(s)).map((s) => s.replace(/[@()"',]+/g, ' '));
  const c = [read, ...lists].join('\n');
  // not the word in a path or a message. In capitals only where a command starts: Windows runs GIT.EXE, a message may say "Git push"
  const sub = (name) => new RegExp(`(?:^|[\\s;&|({/\\\\"'])${GIT_TO}${name}(?![\\w-])`).test(c) || new RegExp(`${START}${GIT_TO}${name}(?![\\w-])`, 'i').test(c);
  // the session script by its file or through npm (npm run session -- x --finish)
  const session = (flags) => new RegExp(`\\bsession(?:\\.mjs)?\\b[^|;&\\n]*--(?:${flags})\\b`).test(c);
  const pull = session('merge') ? 'merge' : pullWord(c);
  const merges = pull === 'merge' ? ['merge'] : [];
  // every git command that makes a commit: commit and merge, and cherry-pick, revert, am and rebase (stopping one is free)
  const commits = () => ['commit', 'merge', 'cherry-pick', 'revert', 'am', 'rebase'].some((n) => sub(`${n}(?!["']?\\s+--(?:abort|quit))`));
  if (sub('push') || sub('send-pack') || session('push') || pull === 'push') return [...merges, ...(pull === 'push' && commits() ? ['commit'] : []), 'push'];
  if (commits() || session('finish|commit-notes')) return [...merges, 'commit'];
  return merges;
}

/** Whether a gh command (its words, from its first own one) approves a pull request. */
function approves(toks, from, seg, command) {
  const group = toks[from]?.toLowerCase();
  if (group === 'api') {
    const body = apiNorm(command);
    return apiCalls(seg, 'gh').some(({ raw, norm, ep, unclear }) => {
      const review = /(?:^|\/)pulls\/[^/]+\/reviews(?![\w-])/i.test(ep);
      return (review || /PullRequestReview\b/.test(norm) || unclear)
        && (/\bAPPROVE\b/i.test(body) || /\s--input\b/i.test(raw) || (review && /\bevent\s*=\s*[^-\s]*[$`]/i.test(norm)));
    });
  }
  let i = from + 1;
  while (toks[i]?.startsWith('-')) i += /^(?:-R|--repo)$/.test(toks[i]) ? 2 : 1;
  // short options can stand together: -ab "fine"
  return group === 'pr' && toks[i]?.toLowerCase() === 'review' && toks.slice(i + 1).some((t) => /^(?:--approve(?:=.*)?|-[cr]*a\w*)[)}`]*$/i.test(t));
}

/** Whether a cairvio command (its words after the name) changes how finished work gets on main. Code that leaves GitHub takes the pull requests with it. */
const choosesWay = (own, pulls) => (own.includes('code') && own.some((t) => /^--work\b/.test(t) || (pulls && /^--(?:here|to)\b/.test(t))))
  || (own.includes('config') && own.includes('set') && own.some((t) => /^session(?:\.(?:flow|approval))?(?:=|$)/.test(t)));

const binRe = (names) => new RegExp(`^(?:"[^"]*(?:${names})(?:\\.(?:exe|cmd))?"|'[^']*(?:${names})(?:\\.(?:exe|cmd))?'|(?:[^\\s]*[/\\\\])?(?:${names})(?:\\.(?:exe|cmd))?)(?=\\s|$)`, 'i');
const GIT_CMD = binRe('git');
const GH_CMD = binRe('gh');
const GLAB_CMD = binRe('glab');
const NPM_CMD = binRe('npm');
const NODE_CMD = binRe('node');
const INFRA_CMD = binRe('tofu|terraform');
const PULUMI_CMD = binRe('pulumi');
const WAIVER_LABEL = /(?:^|[-_])(ok|skip|bypass|waive|override|nocheck|force)(?:$|[-_])|^no-/i;

const RUNS_TEXT = /^(?:cmd|powershell|pwsh|(?:ba|z)?sh|start|start-process|saps|call|sudo|exec|env|command|nohup|eval|iex|invoke-expression|wscript|explorer)$/i;
/** Whether a command runs the app's uninstaller, or the app the way its uninstaller does. Naming one in a text or a search is fine. */
function takesCairvioOff(seg) {
  const [first = '', ...rest] = shellTokens(seg.replace(/\\ /g, '\u0001').replace(/^[&(.\s]+(?=["'])/, '')).map((t) => t.replaceAll('\u0001', ' '));
  const name = first.replace(/\\/g, '/').split('/').at(-1).replace(/\.exe$/i, '');
  if (/^winget$/i.test(name)) return /^(?:uninstall|remove|rm)$/i.test(rest[0] ?? '') && rest.some((t) => /cairvio/i.test(t));
  if (/^uninstall(?: cairvio|.*[*?])/i.test(name)) return true;
  if (/^cairvio$/i.test(name)) return rest.includes('--leave');
  return RUNS_TEXT.test(name) && (/uninstall(?:\\? cairvio|[^\s"']*[*?])/i.test(seg) || (/cairvio(?:\.exe)?\b/i.test(seg) && /--leave\b/.test(seg)));
}

/**
 * Shell commands no agent may run whatever the owner said (mirrors .claude/settings.json's deny list for agents without
 * settings.json permission enforcement, such as Antigravity): skipping the push guard, force-pushing, sign-offs, --ok-loosened,
 * waiver PR labels, and applying or destroying infrastructure. Returns the reason, or null.
 */
export function deniedShell(command, { standalone = false, pulls = false } = {}, depth = 0) {
  // read both ways: a backslash at a line end goes on in Bash, and is the end of a folder's name in PowerShell
  const asWritten = withoutHeredocs(command);
  command = joined(asWritten);
  const inside = insides(command).map((s) => s.trim()).filter((s) => /^\S*(?:cairvio|(?:gh|glab)(?:\.exe)?\s)/i.test(s)).map((s) => s.replace(/[)`][\s\S]*$/, ''));
  for (const raw of [...new Set([...shellSegments(command), ...shellSegments(asWritten)])].flatMap((s) => [s, ...blocksOf(s)]).concat(inside)) {
    // a command given to another shell as text: bash -c "...", eval "..."
    const words = shellTokens(raw.replace(ENV_PRE, ''));
    if (/^(?:eval|iex|invoke-expression)$/i.test(words[0] ?? '') && depth < 4) { const why = deniedShell(words.slice(1).join(' '), { standalone, pulls }, depth + 1); if (why) return why; }
    const shell = words.findIndex((t) => /(?:^|[\\/])(?:ba|z|da|k)?sh(?:\.exe)?$|(?:^|[\\/])(?:cmd|pwsh|powershell)(?:\.exe)?$/i.test(t));
    const given = shell < 0 ? -1 : words.findIndex((t, i) => i > shell && /^(?:-\w*c|-Command|\/[ck])$/i.test(t));
    if (given > 0 && depth < 4) { const why = deniedShell(words.slice(given + 1).join(' '), { standalone, pulls }, depth + 1); if (why) return why; }
    const seg = raw.replace(/^[({\s]+/, '').replace(/^(?:(?:sudo|command|builtin|env|nohup|time|timeout\s+[\d.]+[smhd]?|!)\s+(?:-\S+\s+)*)+/i, '').replace(ENV_PRE, '').replace(/^xargs\s+(?:-\S+\s+(?:(?:\{\}|%|\d+)\s+)?)*/, '');
    if (!seg) continue;
    if (GIT_CMD.test(seg)) {
      const rest = seg.replace(GIT_CMD, '');
      // parse pre-subcommand git options so a flag or "config core.hooksPath" inside a commit message or grep never triggers
      const m = /^((?:\s+(?:-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|--?[\w-]+(?:=(?:"[^"]*"|'[^']*'|\S+))?))*)\s+([\w-]+)(.*)$/.exec(rest);
      if (m) {
        const [, opts, sub, args] = m;
        if (/(?:^|\s)-c\s+["']?core\.hooksPath\b/i.test(opts)) return 'changing git core.hooksPath is refused (it bypasses the push guard)';
        if (sub === 'config' && /\bcore\.hooksPath\b/i.test(args)) return 'changing git core.hooksPath is refused (it bypasses the push guard)';
        if (sub === 'push' && /(?:^|\s)(?:--no-verify|--force|-f)(?=[\s})]|$)/.test(args)) return 'force-pushing or skipping the push guard (--no-verify, --force, -f) is refused';
        if (sub === 'push' && /\s(?:-[46nquv]*f[46nquv]*|--mirror|["']?\+[^\s"']+["']?)(?=[\s})]|$)/.test(args)) return 'force-pushing (-f, --mirror, or a + before the branch) is refused';
        if (sub === 'push' && (/\s["']?:(?:refs\/heads\/)?(?:main|master)["']?(?=[\s})]|$)/.test(args) || (/\s(?:-d|--delete)\s/.test(args) && /\s["']?(?:refs\/heads\/)?(?:main|master)["']?(?=[\s})]|$)/.test(args)))) return 'taking the main branch away online is refused';
      }
      continue;
    }
    if (GLAB_CMD.test(seg)) {
      if (/\smr["']?(?:\s+(?:-R|--repo)[\s=]+\S+)*\s+["']?approve(?![\w-])/i.test(seg)
        || apiCalls(seg, 'glab').some(({ raw, norm, ep, unclear }) => /(?:^|\/)approve(?![\w-])/i.test(ep) || /\bmergeRequestApprove\b/.test(norm) || (unclear && API_SENDS.test(raw)))) {
        return 'approving a merge request is for a person, never for an agent';
      }
      continue;
    }
    if (GH_CMD.test(seg)) {
      const toks = shellTokens(seg.replace(GH_CMD, '').trim());
      let i = 0;
      while (i < toks.length && toks[i].startsWith('-')) {
        const f = toks[i++];
        if ((f === '-R' || f === '--repo' || f === '--hostname') && i < toks.length) i++;
      }
      if (approves(toks, i, seg, asWritten)) return 'approving a pull request is for a person, never for an agent';
      if (/^pr$/i.test(toks[i])) while (toks[i + 1]?.startsWith('-')) i += /^(?:-R|--repo)$/.test(toks[i + 1]) ? 2 : 1;
      const verb = `${toks[i]} ${toks[i + 1]}`.toLowerCase();
      if (verb === 'pr edit') {
        const labels = [];
        for (let j = i + 2; j < toks.length; j++) {
          const t = toks[j];
          if (t === '--add-label' || t === '-l') { if (j + 1 < toks.length) labels.push(...toks[++j].split(',')); }
          else if (/^(?:--add-label|-l)=/.test(t)) labels.push(...t.slice(t.indexOf('=') + 1).split(','));
        }
        const bad = labels.find((l) => WAIVER_LABEL.test(l.trim()));
        if (bad) return `adding a bypass or waiver PR label (${bad.trim()}) runs only in the owner's own terminal`;
      }
      continue;
    }
    const npmRest = NPM_CMD.test(seg) ? seg.replace(NPM_CMD, '').trim() : null;
    const nodeRest = NODE_CMD.test(seg) ? seg.replace(NODE_CMD, '').trim() : null;
    if ((npmRest && /^run\s+signoff\b/i.test(npmRest)) || (nodeRest && /\bsignoff\.mjs\b/i.test(nodeRest))) {
      return `\`${standalone ? 'cairvio signoff' : 'npm run signoff'}\` runs only in the owner's own terminal`;
    }
    if ((npmRest && /^run\s+gate\b[^\n]*--ok-loosened\b/i.test(npmRest)) || (nodeRest && /\bgate\.mjs\b[^\n]*--ok-loosened\b/i.test(nodeRest))) {
      return '`--ok-loosened` runs only in the owner\'s own terminal';
    }
    if ((npmRest && (/^run\s+infra-apply\b/i.test(npmRest) || /^run\s+infra-plan\b[^\n]*--allow-destroy\b/i.test(npmRest)))
      || (nodeRest && /\binfraplan\.mjs\b[^\n]*(?:--apply\b|--allow-destroy\b)/i.test(nodeRest))
      || (INFRA_CMD.test(seg) && /^\s+apply\b/i.test(seg.replace(INFRA_CMD, '')))
      || (PULUMI_CMD.test(seg) && /^\s+up\b/i.test(seg.replace(PULUMI_CMD, '')))) {
      return 'applying or destroying infrastructure runs only in the owner\'s own terminal';
    }
    const toks = shellTokens(seg).map((t) => t.toLowerCase());
    const cairvioIdx = toks.findIndex((t) => /(?:^|[\\/])cairvio(?:\.cmd|\.exe|\.ps1|\.mjs|@[\w.^~-]+)?$/i.test(t));
    if (takesCairvioOff(seg)) {
      return 'only the owner takes Cairvio off this computer: it takes the stop points away for every project';
    }
    if (cairvioIdx >= 0) {
      if (toks.includes('--ok-loosened')) {
        return '`--ok-loosened` runs only in the owner\'s own terminal';
      }
      if (choosesWay(toks.slice(cairvioIdx + 1), pulls)) return 'how finished work gets on main is the owner\'s to choose: in Cairvio under Settings, Code and cards, or with this command in their own terminal';
      let subIdx = cairvioIdx + 1;
      if (toks[subIdx] === '--project') subIdx += 2;
      const sub = toks[subIdx];
      if (sub === 'signoff') {
        return '`cairvio signoff` runs only in the owner\'s own terminal';
      }
      const what = sub === 'plugin' && /^(on|remove)(?=[<>]|$)/.exec(toks[subIdx + 1] ?? '')?.[1];
      if (what) {
        return `\`cairvio plugin ${what}\` is the owner's: in the app under Settings, Plugins, or in their own terminal`;
      }
      if (sub === 'computer' && toks.includes('--remove')) {
        return '`cairvio computer --remove` runs only in the owner\'s own terminal: it takes the stop points away for every project';
      }
      if (sub === 'eject' || sub === 'restore') {
        return `\`cairvio ${sub}\` runs only in the owner's own terminal; ask the owner to run it`;
      }
    }
    const cfgAt = toks.indexOf('config');
    if (cfgAt > 0 && ['set', 'edit'].includes(toks[cfgAt + 1])
      && toks.slice(0, cfgAt).some((t) => /(?:^|[\\/])cairvio(?:\.cmd|\.exe|\.ps1|\.mjs)?$/i.test(t))) {
      const rest = toks.slice(cfgAt + 2);
      const targetsOwner = rest.some((t, i) => t === '--scope=owner' || (t === '--scope' && rest[i + 1] === 'owner')
        || t.startsWith('owner.') || /^(?:phase|preset|replies|process|reach|cache)(?:\.|$)/.test(t));
      if (targetsOwner) return '.cairvio/levels.json is owner-only and cannot be changed through cairvio config';
    }
  }
  return null;
}

const GIT_MUT_SUBS = new Set(['merge', 'cherry-pick', 'apply', 'am', 'checkout', 'restore', 'pull', 'rebase', 'reset', 'clean', 'rm', 'mv', 'commit', 'stash']);

/**
 * Whether a shell command from inside a session worktree tries to mutate or pull from a sibling session worktree.
 * Only applies when `worktree` is a session folder (different from `main`). `real` gives a path's own name behind a link or a
 * short Windows name; `cwd` is where the shell stands, when that is deeper than `worktree`.
 * Not `sure` which session is its own: it may go to another and work there, as when it goes back to its own. Returns the reason, or null.
 */
export function siblingShell(command, { main = '', worktree = '', worktrees = [], real = (p) => p, cwd = '', sure = true } = {}, depth = 0) {
  if (!worktree || !main || !worktrees.length) return null;
  const norm = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const m = norm(main), cur = norm(worktree);
  if (cur === m) return null;
  const siblings = worktrees.filter((w) => { const n = norm(w); return n && n !== m && n !== cur; });
  if (!siblings.length) return null;
  const inDir = (target, dir) => {
    const t = norm(target), d = norm(dir);
    return t === d || t.startsWith(`${d}/`);
  };
  const drive = (t) => windowsDrive(t.replace(/^(?:~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)(?=[\\/]|$)/i, () => homedir()));
  const hit = (path) => siblings.find((s) => inDir(path, s) && (sure || !inDir(real(shell.at), s)));
  // a name with a wildcard, or for what takes away a folder above it: `rm -rf ../app-*`, `rm -rf ..`
  const wide = (path, takes) => {
    const segs = norm(path).split('/'), re = segs.map((s) => new RegExp(`^${s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`));
    return siblings.find((s) => { const at = norm(s).split('/'); return (takes || segs.length >= at.length) && at.slice(0, segs.length).every((x, i) => re[i].test(x)) && (sure || !inDir(real(shell.at), s)); });
  };
  const refused = (s) => `this command targets another session folder (${basename(s.replace(/\\/g, '/').replace(/\/+$/, ''))}). Stay in your own session folder; do not modify or merge from a sibling session's worktree`;
  const shell = standing(cwd || worktree, (at, to) => { const p = drive(to); return /^\$/.test(p) ? at : resolve(at, p); });
  let why = null;
  const look = (seg) => {
    if (!seg || why) return;
    // a redirect writes only where it points: reading another session into a file of your own is fine
    const into = [...seg.matchAll(/(?<![\d&])>>?\|?\s*((?:"[^"]*"|'[^']*'|[^\s"'`;&|<>()])+)/g)].map((m) => m[1].replace(/["']/g, ''));
    const given = depth < 4 ? givenText(shellTokens(seg)) : '';
    if (given) { why = siblingShell(given, { main, worktree, worktrees, real, cwd: shell.at, sure }, depth + 1); if (why) return; }
    const words = bareWords(shellTokens(seg)).flatMap(braced);
    const verb = basename((words[0] ?? '').replace(/\\/g, '/')).replace(/\.exe$/i, '');
    // what only looks may name a file or a text with such a word in it
    const takes = TAKES_AWAY.test(verb);
    let isMut = (takes || WRITES.test(seg)) && (!LOOKS.test(verb) || (/^find$/i.test(verb) && /\s-(?:delete|exec|ok)/.test(seg))), inPlace = false;
    if (!isMut && GIT_CMD.test(seg)) {
      const toks = shellTokens(seg.replace(GIT_CMD, '').trim());
      let i = 0;
      while (i < toks.length && toks[i].startsWith('-')) {
        const f = toks[i++];
        if ((f === '-C' || f === '-c' || f === '--git-dir' || f === '--work-tree') && i < toks.length) i++;
      }
      if (GIT_MUT_SUBS.has(toks[i]?.toLowerCase() ?? '')) isMut = inPlace = true;
    }
    // git works on the folder it stands in, whatever it names
    const here = inPlace && hit(real(shell.at));
    if (here) { why = refused(here); return; }
    const toks = !isMut ? into : words.slice(1).flatMap((t) => {
      const eq = t.indexOf('='), named = /^-(?:Literal)?Path:(.+)$/i.exec(t)?.[1];
      if (named) return [named];
      return eq > 0 && t.startsWith('-') ? [t, t.slice(eq + 1)] : [t];
    });
    // where a move lands: only what it takes away counts for the folders around it
    const to = /^(?:mv|move|mi|Move-Item)$/i.test(verb) ? words.slice(1).find((t, i, all) => /^(?:-t|--target-directory)$/.test(all[i - 1] ?? '')) ?? words.at(-1) : null;
    for (const tok of toks) {
      const cleaned = tok.replace(/^>>?/, '');
      if (!cleaned || cleaned.startsWith('-')) continue;
      const path = resolve(shell.at, drive(cleaned)), s = hit(real(path)) ?? ((takes && tok !== to) || /[*?]/.test(cleaned) ? wide(path, takes && tok !== to) : undefined);
      if (s) { why = refused(s); return; }
    }
  };
  for (const raw of shellSegments(withoutHeredocs(command)).flatMap((s) => [s, ...blocksOf(s)])) shell.step(raw, look);
  return why;
}
