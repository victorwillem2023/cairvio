import type { StackFigure } from './figures';
import type { StackPick, StartIn, StartTool } from './types';

export type AdviceId = StackPick | 'game-code' | 'godot' | 'plugin';

export interface StackChoiceRow {
  part: string;
  choice: string;
  why: string;
  whyNot: string;
  whenItChanges: string;
}

export interface StackAlternative {
  name: string;
  whyNot: string;
  whenInstead: string;
}

export interface StackOption {
  id: AdviceId;
  label: string;
  summary: string;
  note: string;
  picked: boolean;
  tool?: StartTool;
}

export interface PhoneSwitch {
  to: 'web' | 'expo';
  label: string;
  why: string;
}

export interface StackAdvice {
  id: AdviceId;
  title: string;
  summary: string;
  why: string;
  madeAs: string;
  cliLang: 'typescript' | 'python' | 'godot' | null;
  agentHint: string;
  overridden: boolean;
  /** Plugin name when started with a starter plugin. */
  plugin?: string;
  /** Packages/tools agreed for this stack, so docs/STACK.md names them for Cairvio's dependency check. */
  packages: string[];
  /** Honest note whenever Cairvio's automatic checks are simpler than on TypeScript. */
  checkNote?: string;
  /** Shown for phone apps so the owner can switch between web app and Expo in one click. */
  phoneSwitch?: PhoneSwitch;
  rows: StackChoiceRow[];
  alternatives: StackAlternative[];
  left: { what: string; when: string }[];
  figure: StackFigure;
  options: StackOption[];
}

const PYTHON_CHECK_NOTE = 'Cairvio’s deepest automatic checks (security, unused code, and smart test picking) work best on TypeScript. With Python, Cairvio runs pytest, mypy, and ruff, and skips the TypeScript-only checks.';
const GODOT_CHECK_NOTE = 'Cairvio checks project rules and tests, while Godot itself checks your game code when it opens.';

function toFigure(rows: StackChoiceRow[], left: { what: string; when: string }[]): StackFigure {
  return { rows: rows.map((r) => ({ part: r.part, choice: r.choice, why: r.why, until: r.whenItChanges })), left };
}

function appOptions(active: StackAdvice['id'], starts: StartTool[], currentPlugin?: string): StackOption[] {
  const base: StackOption[] = [
    { id: 'web', label: 'Web app (TypeScript + Vite & React)', summary: 'Opens in any browser on phones and computers. Nothing to install, and full Cairvio checks.', note: 'Recommended default', picked: active === 'web' },
    { id: 'expo', label: 'Phone app (Expo / React Native)', summary: 'An installable phone app for iOS and Android, built in TypeScript so logic can be shared.', note: 'Best for App Store / Play Store', picked: active === 'expo' },
    { id: 'python', label: 'Python tool or script', summary: 'Best for data work, notebooks, AI scripts, and command-line automation, run with uv.', note: 'Simpler automatic checks than TypeScript', picked: active === 'python' },
  ];
  const plugins = starts.filter((t) => t.kind === 'app').map((t): StackOption => ({
    id: 'plugin', label: t.title, summary: `${t.use ? `${t.use}. ` : ''}${t.does}`, note: t.ours ? 'Free Cairvio plugin' : 'Your own plugin', picked: active === 'plugin' && t.name === currentPlugin, tool: t,
  }));
  return [...base, ...plugins];
}

function gameOptions(active: StackAdvice['id'], starts: StartTool[], currentPlugin?: string): StackOption[] {
  const base: StackOption[] = [
    { id: 'game-code', label: 'From code (TypeScript in a browser)', summary: 'Nothing to install, opens on any computer or phone, and gets Cairvio’s full checks.', note: 'Fastest start', picked: active === 'game-code' },
    { id: 'godot', label: 'Godot game engine', summary: 'A free 2D and 3D editor where you can drag levels, animations, and scenes by hand.', note: 'Free program', picked: active === 'godot' },
  ];
  const plugins = starts.filter((t) => t.kind === 'game').map((t): StackOption => ({
    id: 'plugin', label: t.title, summary: `${t.use ? `${t.use}. ` : ''}${t.does}`, note: t.ours ? 'Free Cairvio plugin' : 'Your own plugin', picked: active === 'plugin' && t.name === currentPlugin, tool: t,
  }));
  return [...base, ...plugins];
}

export interface WebContext {
  phone: boolean;
  where: string | undefined;
  server: 'public' | 'shared' | 'sync' | false;
  offline: boolean;
  keeps: boolean;
  overridden: boolean;
}

function webRows({ phone, server, offline, keeps }: WebContext, whereWhy: string, offlineNote: string): StackChoiceRow[] {
  const serverRow: StackChoiceRow | null = server ? {
    part: 'Server and data',
    choice: server === 'public' ? 'Node server (Hono) with SQLite, ready for Postgres' : 'Small local Node server (Hono) with SQLite',
    why: server === 'public' ? 'Anyone can sign up, so accounts and shared data need a server rather than only browser storage.' : server === 'shared' ? 'Everyone at home needs to see the same data, without paying for a cloud service on day one.' : 'You use it on both phone and computer, so a small server keeps them in sync.',
    whyNot: 'A hosted cloud database adds accounts and monthly bills before you even know if you need them.',
    whenItChanges: server === 'public' ? 'Move from SQLite to Postgres when many people use it at the same time.' : 'Move it to an online host when someone needs it away from home.',
  } : null;
  return [
    {
      part: 'What people open',
      choice: phone ? 'Installable web app (Vite + React)' : 'Web app (Vite + React)',
      why: `${whereWhy}${offlineNote}`,
      whyNot: phone ? 'A native phone app needs store accounts and slower review cycles before you can share a change.' : 'A desktop-only program needs separate installers for Windows and Mac.',
      whenItChanges: phone ? 'Switch to an installable phone app (Expo) if you need App Store / Play Store publishing, push notifications, or deep phone hardware.' : 'Switch to Next.js or Astro later if search engines must index hundreds of public pages.',
    },
    {
      part: 'Language',
      choice: 'TypeScript (with Node and Vitest)',
      why: 'TypeScript catches mistakes before you even open the app, and Cairvio’s deepest automatic checks are built for it.',
      whyNot: 'Plain JavaScript skips type safety, and Python or Rust have simpler automatic checks in Cairvio.',
      whenItChanges: 'Pick Python instead if this turns into a data-science notebook or heavy Python AI pipeline.',
    },
    ...(serverRow ? [serverRow] : keeps ? [{
      part: 'Where things are kept',
      choice: offline ? 'On your device with offline cache' : 'In your browser (local storage)',
      why: 'Only you use it here, so keeping data locally means zero accounts, zero servers, and zero monthly bills.',
      whyNot: 'Adding a server now would add moving parts you do not need yet.',
      whenItChanges: 'Add a small server when other people need to share the same data.',
    }] : []),
  ];
}

export function buildWebAdvice(ctx: WebContext, starts: StartTool[]): StackAdvice {
  const { phone, where, server, offline, overridden } = ctx;
  const title = phone ? 'Web app you can pin to your phone' : server === 'public' ? 'Web app with a server' : server ? 'Web app with shared storage' : 'Web app (TypeScript + Vite & React)';
  const whereWhy = phone ? 'You want to use it on a phone, so a fast web app you can pin to your home screen starts right away with no app store wait.'
    : where === 'computer' ? 'You use it at a computer, so a browser app with Vite and React gives you a fast, clean workspace with nothing to install.'
      : 'It works on both phones and computers from one codebase, with nothing to install.';
  const offlineNote = offline ? ' It can cache its screens and save locally so it keeps working without internet and catches up later.' : '';
  const rows = webRows(ctx, whereWhy, offlineNote);
  const alternatives: StackAlternative[] = [
    { name: 'Phone app (Expo / React Native)', whyNot: 'Takes more setup and app store reviews when a browser link already works on phones.', whenInstead: 'You want it in the App Store or Play Store, or need push notifications or phone sensors.' },
    { name: 'Python tool', whyNot: 'Better for scripts and data pipelines than interactive screens, and gets simpler checks in Cairvio.', whenInstead: 'The main job is data processing, notebooks, or Python AI libraries.' },
  ];
  const left = [
    ...(server ? [] : [{ what: 'A separate backend server', when: 'When more than one person needs to share the same data.' }]),
    { what: 'Paid cloud hosting', when: 'When people outside your home need it online all day.' },
    ...(phone ? [{ what: 'App Store / Play Store packaging', when: 'When pinning the web app to your home screen is no longer enough.' }] : []),
  ];
  return {
    id: 'web',
    title,
    summary: server ? 'TypeScript with Vite & React for screens, plus a small Node server (Hono) and SQLite.' : 'TypeScript with Vite & React — opens in any browser with nothing to install.',
    why: `${whereWhy}${offlineNote}`,
    madeAs: server ? 'a web app with a server (TypeScript, Vite, React, and Hono)' : phone ? 'a phone-friendly web app (TypeScript, Vite, and React)' : 'a web app in TypeScript with Vite and React',
    cliLang: 'typescript',
    agentHint: server ? 'Build it as a TypeScript web app with Vite and React, plus a small Node server (Hono) and SQLite for shared data.'
      : phone ? 'Build it as a mobile-first TypeScript web app with Vite and React that can be pinned to a phone home screen.'
        : 'Build it as a TypeScript web app with Vite and React (keep data locally; no separate hosted backend needed yet).',
    overridden,
    packages: server ? ['vite', 'react', 'react-dom', 'vitest', 'hono'] : ['vite', 'react', 'react-dom', 'vitest'],
    ...(phone ? { phoneSwitch: { to: 'expo', label: 'Switch to phone app (Expo)', why: 'Pick an installable phone app (Expo) instead if you want it in the App Store or Play Store, or need push notifications or phone hardware.' } } : {}),
    rows, alternatives, left, figure: toFigure(rows, left), options: appOptions('web', starts),
  };
}

export function buildExpoAdvice(server: WebContext['server'], offline: boolean, overridden: boolean, starts: StartTool[]): StackAdvice {
  const rows: StackChoiceRow[] = [
    {
      part: 'Phone app', choice: 'Expo (React Native)',
      why: `${overridden ? 'You picked an installable phone app.' : 'Your idea calls for a real phone app.'} Expo builds for Android and iPhone from one codebase, and Cairvio can preview it in Expo Go and build Android APKs.${offline ? ' Data stays on the phone so it works offline.' : ''}`,
      whyNot: 'A pinned web app is quicker to share by link, but cannot live in the app stores or reach all phone features.',
      whenItChanges: 'Switch back to a web app if you only want to share a link without app store packaging.',
    },
    {
      part: 'Language', choice: 'TypeScript (with shared core rules)',
      why: 'Same language as web apps, so your core rules stay cleanly testable and get Cairvio’s full automatic checks.',
      whyNot: 'Separate Swift and Kotlin apps would mean writing and testing everything twice.',
      whenItChanges: 'Add native phone modules only when a specific hardware feature needs them.',
    },
    ...(server ? [{ part: 'Shared data', choice: 'Small Node API (Hono) with SQLite', why: 'Multiple people or devices need a shared place to sync with the phone app.', whyNot: 'Keeping data only on one phone would not sync with others.', whenItChanges: 'Move to Postgres when many people use it at once.' }] : []),
  ];
  const alternatives: StackAlternative[] = [
    { name: 'Web app you can pin to your phone', whyNot: 'Cannot be listed in the App Store or Play Store and has more limited access to phone hardware.', whenInstead: 'You want instant updates over a link with zero app store review.' },
    { name: 'Python tool', whyNot: 'Python is not made for native phone apps.', whenInstead: 'You only need a computer script or data pipeline.' },
  ];
  const left = [
    { what: 'Separate iOS and Android codebases', when: 'Only if you outgrow React Native for heavy graphics or platform-only features.' },
    ...(server ? [] : [{ what: 'An online server', when: 'When people need to share data across different phones.' }]),
  ];
  return {
    id: 'expo',
    title: 'Phone app (Expo / React Native)',
    summary: 'An installable phone app for iOS and Android in TypeScript, ready for Expo Go and Android builds.',
    why: overridden ? 'You chose an installable phone app so it feels native on a phone and can use phone features.' : 'Fits a real phone app that can be installed, tested in Expo Go, and packaged for app stores.',
    madeAs: server ? 'a phone app with Expo (React Native) and a small Node API, in TypeScript' : 'a phone app with Expo (React Native), in TypeScript',
    cliLang: 'typescript',
    agentHint: 'Build it as a TypeScript phone app with Expo (React Native), keeping the app logic cleanly separated so it can be unit-tested.',
    overridden,
    packages: server ? ['expo', 'react', 'react-native', 'hono'] : ['expo', 'react', 'react-native'],
    phoneSwitch: { to: 'web', label: 'Switch to web app for phones', why: 'Pick a web app you can pin to your phone instead if you want to skip app store reviews and share updates instantly with a link.' },
    rows, alternatives, left, figure: toFigure(rows, left), options: appOptions('expo', starts),
  };
}

export function buildPythonAdvice(overridden: boolean, starts: StartTool[]): StackAdvice {
  const rows: StackChoiceRow[] = [
    {
      part: 'Language and tools', choice: 'Python (managed with uv)',
      why: overridden ? 'You picked Python, which is strong for data work, automation, and AI scripts.' : 'Your idea fits data work, automation, or AI scripts, where Python has the best ready-made libraries.',
      whyNot: 'TypeScript has Cairvio’s deepest automatic checks and is better when the main job is interactive screens.',
      whenItChanges: 'Switch to a TypeScript web app if this grows into an interactive app for phones or browsers.',
    },
    {
      part: 'Checks and tests', choice: 'pytest, mypy, and ruff',
      why: 'Keeps Python tests, type checking, and linting automatic on every change.',
      whyNot: 'TypeScript-only checks (like unused exports and hostile-input scans) do not run on Python yet.',
      whenItChanges: 'Keep TypeScript for any web screen you add beside it so those screens get full checks.',
    },
  ];
  const alternatives: StackAlternative[] = [
    { name: 'Web app (TypeScript + Vite & React)', whyNot: 'Less natural for data notebooks or Python-only AI libraries.', whenInstead: 'You want an interactive app in a browser or on a phone, with Cairvio’s deepest checks.' },
    { name: 'Phone app (Expo)', whyNot: 'Built for phone screens, not scripts or data pipelines.', whenInstead: 'People should install and use it on their phone.' },
  ];
  const left = [
    { what: 'A web interface', when: 'When other people need buttons and screens instead of running a script.' },
    { what: 'A hosted cloud server', when: 'When it has to run on a schedule while your computer is off.' },
  ];
  return {
    id: 'python', title: 'Python tool (uv + pytest)',
    summary: 'Python managed with uv — ideal for data, automation, and AI scripts.',
    why: overridden ? 'You chose Python for this project.' : 'Your idea points to data processing, automation, or AI tooling where Python shines.',
    madeAs: 'a Python tool (with uv and pytest)', cliLang: 'python',
    agentHint: 'Build it in Python (using pyproject.toml, uv, pytest, and mypy). Keep commands simple to run from the terminal.',
    overridden, packages: ['pytest', 'mypy', 'ruff', 'deptry', 'vulture', 'pip-audit'],
    checkNote: PYTHON_CHECK_NOTE, rows, alternatives, left, figure: toFigure(rows, left), options: appOptions('python', starts),
  };
}

export function buildGameAdvice(id: 'game-code' | 'godot', overridden: boolean, starts: StartTool[]): StackAdvice {
  const godot = id === 'godot';
  const rows: StackChoiceRow[] = godot ? [
    { part: 'Game engine', choice: 'Godot (2D / 3D)', why: 'Gives you a real visual editor for levels, scenes, animation, and sound, and exports for Windows, Mac, Linux, and phones.', whyNot: 'Starting from browser code is lighter for tiny games and needs nothing installed.', whenItChanges: 'Look at Unreal or Unity before building much if you aim for realistic AAA 3D visuals.' },
    { part: 'Language', choice: 'GDScript', why: 'Godot’s own language — simple to read and wired straight into Godot’s scenes and editor.', whyNot: 'TypeScript works for browser games, not inside Godot’s native scene tree.', whenItChanges: 'Keep GDScript unless a specific performance hotspot needs another language.' },
  ] : [
    { part: 'How it runs', choice: 'Browser game from code (TypeScript)', why: 'Nothing to install, opens right away on computers and phones, and lets you try the game feel quickly before committing to an engine.', whyNot: 'A game engine like Godot takes a small install and heavier browser exports, which pays off once a game has multiple levels.', whenItChanges: 'Switch to Godot when you want to drag levels, lights, and animations by hand or ship a desktop game.' },
    { part: 'Language', choice: 'TypeScript', why: 'Gets Cairvio’s full automatic checks while keeping your game rules easy to test and tune.', whyNot: 'Other languages need extra setup to play directly in the browser.', whenItChanges: 'You can compare a version in Godot side by side at any time.' },
  ];
  const alternatives: StackAlternative[] = godot
    ? [{ name: 'Browser game from code', whyNot: 'No visual level or animation editor once the game grows.', whenInstead: 'You want a small browser game with nothing to install.' }]
    : [{ name: 'Godot game engine', whyNot: 'Requires installing Godot and exports larger browser builds for a tiny first draft.', whenInstead: 'Your game has multiple areas or you want to place things by hand in an editor.' }];
  const left = godot
    ? [{ what: 'Online multiplayer servers', when: 'When players need to play together over the internet.' }]
    : [{ what: 'A full game engine', when: 'When the game grows to several areas and editing levels by hand pays off.' }];
  return {
    id, title: godot ? 'Godot game engine' : 'Browser game from code (TypeScript)',
    summary: godot ? 'Free 2D and 3D game engine with a visual editor for levels, scenes, and sound.' : 'Plays in any browser with nothing to install, and can be compared with Godot later.',
    why: godot ? 'Best when you want real scenes you can open and move by hand in Godot.' : 'Fastest way to try how the game feels, with full Cairvio checks and zero installs.',
    madeAs: godot ? 'a game in Godot' : 'a game that plays in a browser, in TypeScript', cliLang: godot ? 'godot' : 'typescript',
    agentHint: godot ? 'Build it as a Godot game in the `game` folder with real scenes and nodes.' : 'Build it as a TypeScript game that plays directly in the browser.',
    overridden, packages: godot ? [] : ['vite', 'vitest'], ...(godot ? { checkNote: GODOT_CHECK_NOTE } : {}),
    rows, alternatives, left, figure: toFigure(rows, left), options: gameOptions(id, starts),
  };
}

export function buildPluginAdvice(start: StartIn, starts: StartTool[]): StackAdvice {
  const kind = start.kind === 'game' ? 'game' : 'app';
  const rows: StackChoiceRow[] = [{
    part: start.kind === 'game' ? 'Game engine' : 'Platform', choice: start.title,
    why: `Started with the ${start.title} plugin${start.shown ? ', and it previews right inside Cairvio.' : '. It opens in its own window.'}`,
    whyNot: 'Cairvio’s built-in TypeScript starter would not give you this plugin’s tools and workflow.',
    whenItChanges: 'Start from code or another plugin if this engine stops fitting what you want to build.',
  }];
  const alternatives: StackAlternative[] = [{ name: 'Built-in TypeScript starter', whyNot: `Does not include ${start.title}.`, whenInstead: 'You want Cairvio’s deepest TypeScript checks with no external program.' }];
  return {
    id: 'plugin', plugin: start.plugin, title: `${start.title} (plugin)`, summary: `Starts with the ${start.title} starter plugin.`, why: `Uses the ${start.title} plugin you picked.`,
    madeAs: `${kind === 'game' ? 'a game' : 'an app'} in ${start.title}`, cliLang: null,
    agentHint: `Build it as ${kind === 'game' ? 'a game' : 'an app'} in ${start.title} using the ${start.plugin} plugin setup.`,
    overridden: true, packages: [], checkNote: `Automatic checks depend on what the ${start.title} plugin provides; Cairvio’s deepest checks are built for TypeScript.`,
    rows, alternatives, left: [], figure: toFigure(rows, []),
    options: start.kind === 'game' ? gameOptions('plugin', starts, start.plugin) : appOptions('plugin', starts, start.plugin),
  };
}
