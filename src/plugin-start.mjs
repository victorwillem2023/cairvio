// How a plugin says what a project is made in: com.cairvio/start/start.json, with the files of a new one beside it in `files/`.
//   { "title": "LÖVE", "kind": "game", "in": ["main.lua"], "code": [".lua"], "skip": [...], "test": "...", "typecheck": "..." }
// `in` and `code` say how such a project is known and which files are its code. With "language": "python" (or typescript, go, rust) the
// checks of that language hold for it, and all but the title and kind is left out. `test` and `typecheck` run at every check of a project it
// started, so they are shown word for word before the owner says yes. `{{name}}` in a file is the name of the project.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wrongMadeWith } from './other.mjs';

const AT = 'com.cairvio/start/', FILES = `${AT}files/`;
const LANGUAGES = ['typescript', 'python', 'go', 'rust'];
const FIELDS = ['title', 'kind', 'language', 'in', 'code', 'skip', 'test', 'typecheck'];
const oneLine = v => typeof v === 'string' && v.trim() !== '' && v.length <= 300 && !/[\p{Cc}\p{Cf}]/u.test(v);

/** Files that steer Cairvio, git or an agent. A new project gets those from Cairvio, so a plugin may not bring its own. */
const NOT_ITS = f => f.split('/').some(p => p.startsWith('.') && !/^\.(?:gitignore|gitattributes|editorconfig)$/.test(p)) || /^(?:cairvio\.json|(?:.*\/)?(?:CLAUDE|AGENTS|GEMINI)(?:\.\w+)?\.md)$/i.test(f) || /(?:^|\/)node_modules\//.test(f);

function wrongStart(s) {
  if (s === null || typeof s !== 'object' || Array.isArray(s)) return 'it holds no object';
  const odd = Object.keys(s).find(k => !FIELDS.includes(k));
  if (odd) return `"${odd.slice(0, 40)}" does not belong there`;
  for (const k of ['test', 'typecheck']) if (s[k] !== undefined && !oneLine(s[k])) return `"${k}" should be one command`;
  if (s.skip !== undefined && !(Array.isArray(s.skip) && s.skip.length <= 20 && s.skip.every(g => typeof g === 'string' && /^\*\*\/[\w .-]+\/\*\*$/.test(g)))) return '"skip" should be folders, such as "**/build/**"';
  if (s.language === undefined) return wrongMadeWith({ title: s.title, code: s.code, ...(s.kind ? { kind: s.kind } : {}), ...(s.in ? { in: s.in } : {}) });
  if (!LANGUAGES.includes(s.language)) return `"language" should be ${LANGUAGES.join(', ')}, or left out`;
  // Cairvio knows the code of these and how it is checked, and a plugin may not make that less
  const own = ['in', 'code', 'skip', 'test', 'typecheck'].find(k => s[k] !== undefined);
  return own ? `"${own}" is only for something Cairvio has no language for` : wrongMadeWith({ title: s.title, code: ['.x'], ...(s.kind ? { kind: s.kind } : {}) });
}

/** What a plugin says a project can be made in, with the names of the files a new one gets. Null when it says nothing, or nothing right. */
export function startIn(root, files, problems) {
  if (!files.includes(`${AT}start.json`)) return null;
  const no = why => { problems.push(`It can't start a project: ${why}.`); return null; };
  let s;
  try { s = JSON.parse(readFileSync(join(root, AT, 'start.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { return no('com.cairvio/start/start.json cannot be read'); }
  const wrong = wrongStart(s);
  if (wrong) return no(`in com.cairvio/start/start.json, ${wrong}`);
  const its = files.filter(f => f.startsWith(FILES)).map(f => f.slice(FILES.length)), bad = its.find(NOT_ITS);
  if (bad) return no(`${bad.slice(0, 80)} is a file that only Cairvio or you put in a project`);
  return { ...s, files: its };
}

/** The same in plain lines, for the owner's yes. */
export function startReach(s) {
  if (!s) return [];
  const run = [s.test, s.typecheck].filter(Boolean).map(c => `“${c.replace(/[“”]/g, '"')}”`);
  const brought = s.files.includes('package.json') || s.files.some(f => /\.(?:[cm]?js|py|sh|ps1|bat)$/i.test(f)) ? ' Some of those are programs, which run when you play or check the project.' : '';
  return [`${s.files.length ? `Can start a new project in ${s.title}, with ${s.files.length === 1 ? 'one file' : `${s.files.length} files`} of its own.${brought}` : `Knows a project that is made in ${s.title}.`}`,
    ...(run.length ? [`Runs at each check of such a project: ${run.join(' and ')}.`] : [])];
}

/** The files of a new project, as Cairvio writes them. */
export function startFiles(root, start, name) {
  return start.files.map(path => {
    const bytes = readFileSync(join(root, FILES, path));
    // a picture or a sound goes along as it is
    const text = bytes.includes(0) ? null : bytes.toString('utf8');
    return { kind: 'write', path: path.replaceAll('{{name}}', name), owner: 'project', content: text === null || Buffer.compare(Buffer.from(text), bytes) ? bytes : text.replaceAll('{{name}}', name) };
  });
}
