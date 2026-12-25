/** A redirect into a file: `cat > a.ts <<'END'`. Not one that throws words away, or that joins two streams. */
const INTO = /(?:^|[^\d&>=-])\d?>>?\s*(?!&|\/dev\/|\$null|nul\b)["']?([^\s"'|;&<>()]+)/gi;
/** Words with which a shell or a small script writes a file. */
const WRITES = /\btee\s|\bsed\s+(?:-\w*i|--in-place)|\bperl\s+-\w*i|\bgit\s+apply\b|\bpatch\s+-|\b(?:write|append)File(?:Sync)?\b|\.write_(?:text|bytes)\s*\(|\bopen\s*\([^)]*['"][wa]b?\+?['"]|\b(?:(?:Set|Add)-Content|Out-File)\b|\bWriteAll(?:Text|Lines|Bytes)\b/i;
/** A small script it wrote outside the project, to change the code with. */
const OWN_SCRIPT = /\b(?:python3?|py|node|pwsh|powershell|bash|sh)(?:\.exe)?\s+(?:-\w+\s+)*["']?((?:\/|~|[A-Za-z]:[\\/]|\$)[^\s"']+\.(?:py|m?js|ps1|sh))\b/gi;
const PAPER = /\.(?:md|mdx|txt|log)$/i;

/**
 * Whether a shell command changes files of the work, as far as its words say: an agent can also build with a small script instead of its
 * edit tools. `mine`: whether a path is part of the work.
 */
export function writesWork(command: string, mine: (path: string) => boolean): boolean {
  const into = [...command.matchAll(INTO)].map((m) => m[1]!);
  if (into.some((p) => mine(p) && !PAPER.test(p))) return true;
  if ([...command.matchAll(OWN_SCRIPT)].some((m) => !mine(m[1]!))) return true;
  if (!WRITES.test(command)) return false;
  // the only files it names stand outside the work, or hold no code
  const named = [...command.matchAll(/["'\s(=]((?:[A-Za-z]:|~)?[\w./\\-]*[/\\\w-]\.[A-Za-z]\w{0,5})(?=["'\s),;]|$)/g)].map((m) => m[1]!);
  return !named.length || named.some((p) => mine(p) && !PAPER.test(p));
}
