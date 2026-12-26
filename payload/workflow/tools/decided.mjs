// cairvio decided: what was decided about this project, here and by the team (lib/decided.mjs).
//   cairvio decided                  all of it, the newest first
//   cairvio decided --write [--all]  puts the decisions of this work in the project, for the team (--all: every one whose work was saved)
//   cairvio decided --share          starts sharing them in this project
import { isShared, ownIn, SHARED, share, sharedIn, startSharing, toShare, withTeam } from './lib/decided.mjs';
import { mainOf } from './lib/sessionclaims.mjs';

const args = process.argv.slice(2), is = (...want) => args.length === want.length && want.every((w) => args.includes(w));
const count = (n) => `${n} decision${n === 1 ? '' : 's'}`;

if (is() || is('--json')) {
  const all = withTeam(ownIn('.'), sharedIn('.', mainOf('.')));
  if (is('--json')) console.log(JSON.stringify({ shared: isShared('.'), decided: all }, null, 2));
  else {
    console.log(all.length ? all.map((d) => `${d.about}: ${d.chose}${d.was ? ` (before: ${d.was})` : ''} [${new Date(d.at).toISOString().slice(0, 10)}, ${d.by ?? 'on this computer'}]`).join('\n') : 'Nothing is decided yet, as far as this computer knows.');
    if (!isShared('.')) console.log('\nOnly this computer knows what was decided here. To share it with the team: cairvio decided --share');
  }
} else if (is('--share')) {
  const had = isShared('.');
  startSharing('.');
  const n = toShare('.', true).length;
  console.log(had ? `This project shares its decisions already, in ${SHARED}/.` : `This project now shares its decisions, in ${SHARED}/. Everyone who can read the project can read them: with a public repository that is everybody. Commit the folder, and it counts for the team.`);
  if (n) console.log(`${count(n)} from before ${n === 1 ? 'is' : 'are'} only on this computer. To add ${n === 1 ? 'it' : 'them'}: cairvio decided --write --all`);
} else if (is('--write') || is('--write', '--all')) {
  if (!isShared('.')) { console.error("This project doesn't share its decisions. That is the owner's choice: cairvio decided --share"); process.exit(1); }
  const files = share('.', toShare('.', args.includes('--all')));
  console.log(files.length ? `Written for the team:\n${files.map((f) => `  ${f}`).join('\n')}\nRead them before you commit: everyone who can read the project can read them.` : 'The team has them all already.');
} else { console.error('Usage: cairvio decided [--write [--all] | --share] [--json]'); process.exit(1); }
