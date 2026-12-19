// Welcome screen shown once after the first successful interactive `cairvio setup`.
const SCENE = [
  '          ☀                 ┌──────────╮',
  '    ˅  ˅                    │ Cairvio   ❯',
  '              ˅             └──────────╯',
  '                                ││',
  '                   ▄▄▄▄         ││',
  '                 ▄▄▄▄▄▄▄        ││    ✿',
  '    \\|/     · ·    ▄▄▄▄▄   ˚   ─┴┴─  \\|/',
  '          ·              ˙',
  '           · · · ·',
  '      ✿            ·       \\|/',
  '     \\|/      · · ·',
  '           ·',
  '         ·       ˚',
].join('\n');

const SUGGESTIONS = [
  ['init', 'cairvio init     Set up a project'],
  ['adopt', 'cairvio adopt    Migrate an existing kit'],
  ['help', 'cairvio help     Explore commands'],
];

/**
 * Formats the post-setup welcome screen, or '' when it must be omitted
 * (failure, CI, pipes/non-TTY, JSON, quiet mode, hooks, or updates).
 */
export function setupWelcome({
  version,
  ok = true,
  tty = false,
  ci = false,
  columns = 80,
  ascii = false,
  json = false,
  quiet = false,
  hook = false,
  update = false,
  available = ['init', 'adopt', 'help'],
} = {}) {
  if (!ok || !tty || ci || json || quiet || hook || update) return '';
  const wide = columns >= 44 && !ascii;
  const check = ascii ? '[ok]' : '✓';
  const next = SUGGESTIONS.filter(([cmd]) => available.includes(cmd)).map(([, line]) => '  ' + line);
  const body = [
    `  Cairvio v${version}`,
    `  ${check} Installation complete`,
    ...(next.length ? ['', '  Where to next?', '', ...next] : []),
  ].join('\n');
  return wide ? `${SCENE}\n\n${body}` : body;
}
