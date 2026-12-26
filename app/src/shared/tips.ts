import { CHECKS } from './checks';
import type { Check } from './types';

/** `say`: what was found. `why`: why it matters. `solve`: what to do, also what the agent is asked. */
interface Words { say: string; why: string; solve: string }
const t = (say: string, why: string, solve: string): Words => ({ say, why, solve });

/** A check that only warns, in words for somebody who doesn't read code. Stops nobody can loosen never warn, so they aren't here. */
const TIPS: Record<string, Words> = {
  layers: t('One part reaches into another', 'A change in one place can then break something far away.', 'Let each part use only what the other one offers'),
  reuse: t('Something is built twice', 'A repair in one of them doesn’t reach the other.', 'Use the one that was there already'),
  size: t('A file got too long', 'Long files are harder to change without mistakes.', 'Split the file into smaller ones'),
  functions: t('One piece of code does too much', 'The more it does, the easier a change breaks it.', 'Split it into smaller pieces that each do one thing'),
  circles: t('Some files need each other in a ring', 'You can’t change one without touching the others.', 'Break the ring, so each file can stand without the next'),
  ratchets: t('More of something you want less of', 'This project counts it down, and there is more than agreed.', 'Write it the newer way this project uses'),
  copies: t('The same code stands in two places', 'A repair in one of them doesn’t reach the other.', 'Bring it together in one place'),
  seams: t('One choice is made in many places', 'Miss one of them later, and the app contradicts itself.', 'Make the choice in one place'),
  shapes: t('One bundle of data got too big', 'Too much depends on it, so every change to it is risky.', 'Split it into smaller ones'),
  width: t('A folder has too many files', 'It gets hard to find where something belongs.', 'Group the files in smaller folders'),
  contracts: t('A part no longer does what others count on', 'What uses it can break.', 'Keep the agreement, or change all that uses it too'),
  nesting: t('Some code has choices inside choices', 'It is easy to miss a case there.', 'Make the code flatter'),
  naming: t('A name is written another way than the rest', 'Things are harder to find when names differ.', 'Rename it the way this project writes names'),
  unused: t('Some code is no longer used', 'It costs time to read and does nothing.', 'Take it out'),
  lint: t('A common mistake in the code', 'Slips like this often turn into a fault later.', 'Correct it'),
  variants: t('A try-out screen stayed behind', 'It can end up in front of your users.', 'Keep the one you chose and take out the rest'),
  untested: t('Some new code has no test', 'If it breaks later, nothing tells you.', 'Write tests for the new code'),
  errors: t('An error can pass without a word', 'Something can go wrong and nobody hears it.', 'Say what failed when it fails'),
  quality: t('The code as a whole got a bit worse', 'Every next change then takes longer.', 'Tidy up what this change made worse'),
  starts: t('The app may not open', 'Then nobody can use it.', 'Find out why it doesn’t open, and repair it'),
  waits: t('A test just waits a while', 'It can pass today and fail tomorrow.', 'Let the test wait for what it needs to see'),
  'style drift': t('A colour or size isn’t from your style', 'Screens slowly stop looking like one app.', 'Use the colours and sizes of my style'),
  'page weight': t('A page got heavier', 'It opens slower, mostly on a phone.', 'Make the page lighter again'),
  speed: t('A page got slower', 'People on a phone notice it first.', 'Make the page fast again'),
  views: t('One screen shows less than another', 'What you see on the computer can be missing on the phone.', 'Show it on every screen, or write down why one leaves it out'),
  docs: t('The notes name something that is gone', 'The next one to read them is sent the wrong way.', 'Correct the notes'),
  covers: t('The code changed, but its notes didn’t', 'The notes now tell an old story.', 'Bring the notes up to date'),
  map: t('A new file is missing from the file list', 'An agent can’t find it, and may build it again.', 'Add it to the list'),
  together: t('Half of a change is missing', 'Two things belong together, and only one changed.', 'Do the other half too'),
  scope: t('Something changed outside the plan', 'You didn’t approve that part.', 'Take out what isn’t in the plan, or tell me why it is needed'),
  spec: t('A written plan has parts missing', 'What isn’t written down gets guessed.', 'Fill in what is missing'),
  settings: t('A setting isn’t written down', 'On another computer the app may not run.', 'Add it to the list of settings'),
  versions: t('The version of a tool isn’t fixed or doesn’t agree', 'It can work here and break somewhere else.', 'Fix one version and use it everywhere'),
  held: t('Somebody else is changing the same scene, model, picture or sound', 'Two versions of it can’t be joined, so one would be lost.', 'Settle who changes it. Never throw away the other’s work'),
  decided: t('Something was decided here that the team doesn’t have yet', 'Somebody else can choose the opposite.', 'Put the decisions of this work in the project with cairvio decided --write'),
  spikes: t('Try-out code is still in the app', 'It was never meant to stay.', 'Take the try-out code out'),
  requests: t('A call isn’t on the map of your app', 'Later work can overlook it.', 'Add the call to the map'),
  surfaces: t('The list of ways into your app isn’t right', 'Cairvio reads there what has to be guarded.', 'Correct that list so it says how the app really works'),
  assets: t('A model, picture or sound is far too big', 'The game loads slowly and may not fit on a phone.', 'Make those files lighter'),
  harness: t('The agent’s stop points aren’t all in place', 'An agent could skip a moment where you decide.', 'Put the stop points back'),
  budget: t('The rules for the agent got too long', 'Agents miss half of a long list.', 'Make the rules shorter'),
  rules: t('A rule for the agent is too long or has no test', 'Agents skip long rules, and nothing guards one without a test.', 'Make the rule short and name the test that guards it, and keep what it asks'),
  audit: t('A package has a known hole', 'Somebody could use it to get in.', 'Move to a safe version'),
  infra: t('The setup of a server didn’t pass its check', 'It can be a small thing, or a server that is left open.', 'Find out what it is and repair it. Change nothing on a running server'),
};

export interface Tip { say: string; why: string; solve: string; /** The files of this change it is about. */ files: string[]; /** It names no file of this change. */ old: boolean }

/** The checks that name the files they are about. Only of these "not your change" says something: a count that went up, or a package with a hole, names no file and can come from this very change. */
const NAMES_FILES = new Set(['layers', 'size', 'functions', 'circles', 'copies', 'nesting', 'naming', 'untested', 'errors', 'waits', 'docs']);

/** What a check that only warns has to tell. The gate says whose it is in its own line: "would fail, in this change: a.ts, b.ts, ...; advise in ...". */
export function tipOf(check: Pick<Check, 'name' | 'label' | 'note'>): Tip {
  const note = check.note ?? '', named = /\bin this change: ([^;\n]+);/.exec(note)?.[1] ?? '';
  const words = Object.hasOwn(TIPS, check.name) ? TIPS[check.name]! : { say: check.label, why: CHECKS[check.name]?.catches ? `It looks for this: ${CHECKS[check.name]!.catches}.` : 'This is a rule of your own project.', solve: `Solve what the check “${check.label}” found` };
  return { ...words, files: named.split(', ').filter((f) => f && f !== '...'), old: NAMES_FILES.has(check.name) && /\bnot your change\b/.test(note) };
}

/** What the agent is asked when the person has a tip solved. */
export function solveTip(check: Check): string {
  const { solve, files } = tipOf(check);
  return `${solve}.${files.length ? ` It is about ${files.join(', ')}.` : ''} The check “${check.label}” found it, so look there first at what it says. Don’t change what the app does. Then run the checks again.`;
}
