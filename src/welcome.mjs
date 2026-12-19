// Welcome screen shown once after the first successful interactive `cairvio setup`.
// Teal, slate and gold facets, from the sunlit edges to the undersides.
const LIGHT = ['67;197;183', '112;144;151', '204;173;116'];
const FACE = ['58;152;152', '78;100;118', '180;137;84'];
const SHADE = ['47;110;120', '61;78;94', '126;100;72'];
const CAIRN = [
  [LIGHT, '      ▗▄', '██', '▙'],
  [SHADE, '      ▝', '▀▀▀', '▘'],
  [LIGHT, '    ▗▄█', '██▓▓', '▙▄'],
  [SHADE, '    ▝▀', '▀▀▀▀▀', '▀▘'],
  [LIGHT, '   ▗▄▄', '▄▄▄▄▄', '▄▖'],
  [FACE,  '  ▟██', '███▓▓▓▓▓', '▓▙'],
  [SHADE, '   ▝▀', '▀▀▀▀▀▀▀', '▀▘'],
  [LIGHT, '  ▄▄▄▄▄', '▄▄▄▄▄▄', '▄▄'],
  [FACE,  '▗██', '████▓▓▓▓▓▓▓▓', '▓▖'],
  [SHADE, ' ▝▀▀', '▀▀▀▀▀▀▀▀▀', '▀▀▘'],
];

const WORDMARK = [
  ' ▄█████▄    ▄██▄    ██  ██████▄  ██▖    ▗██ ██   ▄█████▄',
  '██▀   ▀▀   ▟█▘▝█▙   ██  ██   ██  ▝█▙    ▟█▘ ██  ██▀   ▀██',
  '██        ▗██▄▄██▖  ██  ██████▀   ▝█▙  ▟█▘  ██  ██     ██',
  '██▄   ▄▄  ▟█▀▀▀▀█▙  ██  ██  ▀█▄    ▝█▙▟█▘   ██  ██▄   ▄██',
  ' ▀█████▀ ▗█▛    ▜█▖ ██  ██   ▀█▄    ▝██▘    ██   ▀█████▀',
];
const TAGLINE = ['Scripts check.', 'The AI judges.', 'You decide.'];
const TEXT_COLUMN = 22;

function logo(columns, color) {
  const paint = (text, rgb) => color ? `\x1b[38;2;${rgb}m${text}\x1b[39m` : text;
  const tagline = text => paint(text, '148;166;182');
  const full = WORDMARK.every(line => TEXT_COLUMN + line.length <= columns);
  const lines = full
    ? ['', '', ...WORDMARK, '', tagline(TAGLINE.join(' '))]
    : ['', '', 'CAIRVIO', '', ...TAGLINE.map(tagline)];
  return CAIRN.map(([palette, ...parts], i) => {
    const stone = parts.map((part, j) => paint(part, palette[j])).join('');
    const gap = TEXT_COLUMN - 2 - parts.join('').length;
    return '  ' + stone + (lines[i] ? ' '.repeat(gap) + lines[i] : '');
  }).join('\n');
}

const SUGGESTIONS = [
  ['init', 'cairvio init     Set up a project'],
  ['new', 'cairvio new      Scaffold a new project'],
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
  color = false,
  json = false,
  quiet = false,
  hook = false,
  update = false,
  available = ['init', 'new', 'help'],
} = {}) {
  if (!ok || !tty || ci || json || quiet || hook || update) return '';
  const showLogo = columns >= 44 && !ascii;
  const check = ascii ? '[ok]' : '✓';
  const next = SUGGESTIONS.filter(([cmd]) => available.includes(cmd)).map(([, line]) => '  ' + line);
  const body = [
    `  Cairvio v${version}`,
    `  ${check} Installation complete`,
    ...(next.length ? ['', '  Where to next?', '', ...next] : []),
  ].join('\n');
  return showLogo ? `${logo(columns, color)}\n\n${body}` : body;
}
