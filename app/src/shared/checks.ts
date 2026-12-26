/** The checks of the gate in everyday words: what each one guards, and what it catches. A check that is not in here keeps its own name. */
export type Group = 'shape' | 'proof' | 'people' | 'tidy';
export const GROUPS: Record<Group, string> = { shape: 'Shape of the code', proof: 'Proof that it works', people: 'What people notice', tidy: 'Docs and housekeeping' };

/** `key`: shown right away; the others stand behind "more". */
interface Words { label: string; catches: string; group: Group; key?: true }
const w = (group: Group, label: string, catches: string, key?: true): Words => ({ label, catches, group, ...(key ? { key } : {}) });

export const CHECKS: Record<string, Words> = {
  layers: w('shape', 'Parts keep to their side', 'Code that reaches into a part it should leave alone', true),
  reuse: w('shape', 'Uses what is there', 'A second version of something you already have', true),
  size: w('shape', 'Files stay small', 'Files that grow too long to follow', true),
  functions: w('shape', 'Functions stay short', 'One piece of code that does too much', true),
  circles: w('shape', 'No parts in a circle', 'Files that need each other in a ring', true),
  ratchets: w('shape', 'Old habits don’t grow', 'More of something you are getting rid of', true),
  copies: w('shape', 'No copied code', 'The same code in two places'),
  seams: w('shape', 'Differences in one place', 'A choice that is made again all over the code'),
  shapes: w('shape', 'Shared shapes stay small', 'A big bag of data that everything depends on'),
  width: w('shape', 'Folders stay small', 'Folders with too many files'),
  contracts: w('shape', 'Agreements hold', 'A part that breaks what others count on'),
  nesting: w('shape', 'Code stays flat', 'Choices inside choices inside choices'),
  naming: w('shape', 'Clear names', 'Names written another way than the rest'),
  modules: w('shape', 'Everything in its place', 'Code outside the map of your app'),
  unused: w('shape', 'No dead code', 'Code nothing uses anymore'),
  lint: w('shape', 'Common mistakes', 'Slips a machine can spot'),
  variants: w('shape', 'Screen variants', 'Try-out screens that stay behind'),

  untested: w('proof', 'New code has tests', 'New code that no test runs', true),
  errors: w('proof', 'Errors say what failed', 'Failures nobody hears about', true),
  quality: w('proof', 'Quality score', 'The whole project getting worse', true),
  starts: w('proof', 'The app starts', 'An app that no longer opens', true),
  waits: w('proof', 'No waiting in tests', 'Tests that pass one day and fail the next'),
  tests: w('proof', 'Tests', 'Something that worked and broke'),
  typecheck: w('proof', 'Types fit together', 'Pieces that don’t fit'),

  'style drift': w('people', 'Keeps to your style', 'Colours and sizes outside your style', true),
  'page weight': w('people', 'Pages stay light', 'Pages that get heavier', true),
  speed: w('people', 'Pages stay fast', 'Pages that get slower on a phone', true),
  views: w('people', 'Screens', 'Something one screen shows and another forgets'),

  docs: w('tidy', 'Docs point to real things', 'Pages that name what is gone', true),
  covers: w('tidy', 'Docs follow the code', 'Code that changed while its page didn’t', true),
  map: w('tidy', 'File map is current', 'New files missing from the map'),
  together: w('tidy', 'Changes that belong together', 'Half of a change that needs two'),
  scope: w('tidy', 'Stays with the plan', 'Work outside what you approved'),
  spec: w('tidy', 'Plans are complete', 'A written plan with parts missing'),
  settings: w('tidy', 'Settings are listed', 'A setting nobody wrote down'),
  versions: w('tidy', 'Versions agree', 'Two versions of one tool'),
  held: w('tidy', 'One at a time on a scene or model', 'Two people changing one scene, model, picture or sound'),
  decided: w('tidy', 'The team knows what was decided', 'A decision only one computer knows'),
  spikes: w('tidy', 'Try-outs are thrown away', 'Try-out code left in the app'),
  requests: w('tidy', 'Requests are written down', 'A call the app map doesn’t know'),
  surfaces: w('tidy', 'Outside doors are known', 'A list of ways into the app that isn’t right'),
  assets: w('tidy', 'No file is far too big', 'A model, picture or sound far too big for a game'),
  harness: w('tidy', 'Agent hooks are in place', 'An agent that could skip your stop points'),
  budget: w('tidy', 'Agent rules stay short', 'Rules so long that agents miss half'),
  rules: w('tidy', 'Rules stay short', 'Rules that are too long or have no test'),
  audit: w('tidy', 'Safe packages', 'Packages with a known hole'),
  infra: w('tidy', 'Servers are set up safely', 'A server left open'),
  packages: w('tidy', 'Packages match', 'Packages that don’t match the list'),
  secrets: w('tidy', 'No secrets in the code', 'A password in the text'),
  signoff: w('tidy', 'Your sign-off', 'A sensitive change you didn’t sign'),
  prefs: w('tidy', 'Your settings', 'A setting that isn’t valid'),
};

/** The safety stops nobody can loosen, in the order they are shown. */
export const ALWAYS: Record<string, string> = {
  secrets: 'Secrets', leaks: 'Leaked passwords', tests: 'Tests', typecheck: 'Types fit together', migrations: 'Database changes', signoff: 'Your sign-off',
  held: 'One at a time on a scene or model', loosened: 'Rules made looser', licences: 'Licences', packages: 'Packages match', network: 'Outside connections', ai: 'AI calls in one place', image: 'What goes online',
};
