// File ownership comes exclusively from the approved spec, never from model output.
import { specFiles, specSection, touchedPaths } from './claims.mjs';

const glob = /[*?{}\[\]]/;
function bulletPath(line) {
  if (/^\s/.test(line)) return null;
  const m = /^[-*+]\s+(.+)$/.exec(line);
  if (!m) return null;
  const rest = m[1].trim();
  if (rest.startsWith('`')) {
    const end = rest.indexOf('`', 1);
    return end > 1 ? rest.slice(1, end) : null;
  }
  const first = rest.split(/\s+/)[0].replace(/^["'(]+|[)"',.;:]+$/g, '');
  return /[/.]/.test(first) || /^(?:Dockerfile|Makefile|LICENSE|LICENCE|Procfile)$/i.test(first) ? first : null;
}

/** Top-level file paths listed under "Files that change" (backticked or plain), in plan order. */
export function sectionFilePaths(text) {
  const section = specSection(text, 'Files that change', Infinity);
  if (!section) return [];
  return section.split(/\r?\n/).map(bulletPath).filter(Boolean);
}

export function taskPaths(scope) {
  const sources = [...new Set([scope.spec, ...(scope.plans ?? [])].filter(Boolean))];
  const listed = sources.flatMap(source => {
    const section = specSection(source, 'Files that change', Infinity);
    if (section) return sectionFilePaths(source);
    if (scope.allowedPaths.length) return [];
    const touches = /^[ \t]*(?:\*\*)?Touches:(?:\*\*)?[ \t]*(.*)$/im.exec(source)?.[1];
    if (touches && glob.test(touches)) throw Error('Decomposition requires concrete file names');
    if (!touches) return touchedPaths(source);
    return touches.split(/[,\s]+/).filter(Boolean).map(p => p.replace(/^`|`$/g, ''));
  });
  const paths = [...listed, ...scope.allowedPaths];
  if (listed.some(p => glob.test(p)) || !paths.length || paths.some(p => !p || glob.test(p) || /(^\/|\/$|\/\/|\\|:|(^|\/)\.\.?(\/|$))/.test(p)))
    throw Error('Decomposition needs explicit files under "Files that change" or "Touches" in the approved plan.');
  return [...new Set(paths)];
}

export function splitTasks(scope, settings) {
  if (!settings?.enabled) return null;
  const files = taskPaths(scope);
  const tasks = [];
  for (let i = 0; i < files.length; i += settings.filesPerTask) tasks.push(files.slice(i, i + settings.filesPerTask));
  if (tasks.length > settings.maxTasks) throw Error('Approved scope exceeds decomposition.maxTasks. Narrow the card or increase the limit.');
  return tasks;
}

// Keep shared requirements intact. Drop only other file bullets in the scope section.
export function taskBrief(scope, files) {
  const sources = [...new Set([scope.spec, ...scope.plans].filter(Boolean))];
  if (!files) return sources.join('\n\n');
  return sources.map(source => {
    let inFiles = false, skip = false, indent = Infinity;
    return source.split(/\r?\n/).filter(line => {
      if (/^\s*(?:\*\*)?Touches:/i.test(line)) return false;
      if (/^##\s/.test(line)) {
        inFiles = /^##\s+Files that change\b/.test(line);
        skip = false;
        indent = Infinity;
      } else if (inFiles && /^\s*[-*+]\s/.test(line)) {
        const depth = line.search(/\S/);
        if (depth > indent) return !skip;
        indent = depth;
        const plainPaths = line.replace(/^[\s*-+]+/, '').split(/[\s,]+/).map(tok => tok.replace(/^[`"'(]+|[`"'),.;:]+$/g, '')).filter(tok => /^(?:[A-Za-z0-9_.-]+\/)+[A-Za-z_][A-Za-z0-9_.-]*\.[A-Za-z][A-Za-z0-9]{0,5}$/.test(tok) || /^(?:Dockerfile|Makefile|LICENSE|LICENCE|Procfile)$/i.test(tok));
        const paths = [...new Set([bulletPath(line), ...specFiles('## Files that change\n' + line), ...plainPaths].filter(Boolean))];
        skip = paths.length > 0 && !paths.some(path => files.includes(path));
      } else if (/^\S/.test(line)) skip = false;
      return !skip;
    }).join('\n');
  }).join('\n\n');
}

export function taskPrompt(card, scope, tasks, index) {
  const files = tasks[index];
  return [
    'Approved card #' + card + ', task ' + (index + 1) + ' of ' + tasks.length + '.',
    'Only edit these files: ' + files.join(', '),
    'Earlier tasks are already on disk. Read only the relevant excerpts. Preserve prior changes.',
    'Implement only your part of the shared requirements. Follow repository rules. Do not commit, push, delegate or run a build loop.',
    'Never silently change an approved rule; if a material departure is required, stop and emit a ```cairvio-decision-report``` fenced JSON block: {"proposals":[{"statement":"...","reason":"...","location":"file:line","kind":"departure"}]}.',
    'The runner checks the combined result. Stop when this task is complete.',
    taskBrief(scope, files),
  ].join('\n');
}
