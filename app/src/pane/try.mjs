
// Tries a working version for a card outside Cairvio: node try-piece.mjs FILE [PROJECT]. This is what the agent runs that makes one.
const { basename, dirname } = await import('node:path');
const file = resolve(process.argv[2] ?? ''), project = resolve(process.argv[3] ?? '.');
const { code, styles, files } = await makePane({ look: dirname(file), root: project, piece: basename(file) }).catch((e) => { console.error(`It can't be put together. ${whyNot(e)}`); process.exit(1); });
const more = [];
if (!files.length) more.push('It runs no code of this project, so the card says that it is only an example.');
if (/@(?:tailwind|apply)\b|@import\s*["']tailwindcss/.test(styles)) more.push('Its styles still have to be made by Tailwind. Import the built file.');
if (/@import\s*(?:url\()?["']?https?:|url\(["']?https?:/.test(styles)) more.push('Its styles ask for something on the web, and that stays away.');
console.log([`It can be put together: ${Math.round((code.length + styles.length) / 1000)} kB, with ${files.length} files of the project${files.length ? `: ${files.slice(0, 8).join(', ')}` : ''}.`, ...more, 'This does not show what it looks like or whether it works when it is used.'].join('\n'));
process.exit(0);
