// Starter docs/STACK.md written by `cairvio new` so gate.mjs (dependency check) and health.mjs (price check) work right away.

const INFO = {
  typescript: {
    title: 'TypeScript (Node)',
    why: 'Default Cairvio language with full automatic checks, strict types, and tests ready from the first commit.',
    change: 'Switch to Python for data/AI pipelines or add a framework (Vite + React, Next.js, Expo, Hono) in docs/STACK.md.',
    packages: ['typescript', '@biomejs/biome', 'knip'],
    note: '',
  },
  python: {
    title: 'Python (uv + pytest)',
    why: 'Chosen for Python scripts, data work, notebooks, or AI tooling.',
    change: 'Add a TypeScript web frontend beside it if it grows into an interactive app for browsers or phones.',
    packages: ['pytest', 'mypy', 'ruff', 'deptry', 'vulture', 'pip-audit'],
    note: 'Cairvio’s deepest automatic checks work best on TypeScript; for Python, Cairvio runs pytest, mypy, and ruff and skips TypeScript-only checks.',
  },
  godot: {
    title: 'Godot game engine (GDScript)',
    why: 'Chosen for a 2D or 3D game built with Godot scenes and nodes.',
    change: 'Use browser code for tiny web-only games, or Unreal/Unity before building much if aiming for AAA 3D.',
    packages: [],
    note: 'Cairvio checks project rules and tests; Godot checks GDScript types when opened.',
  },
};

/** Returns the scaffold operation for docs/STACK.md in `cairvio new`. */
export function starterStackOp(name, language, start = null, date = new Date().toISOString().slice(0, 10)) {
  const info = start
    ? {
        title: `${start.title} (plugin)`,
        why: `Started with the ${start.title} plugin.`,
        change: 'Start from code or another plugin if this setup stops fitting the project.',
        packages: [],
        note: `Automatic checks depend on the ${start.title} plugin; Cairvio’s deepest checks are built for TypeScript.`,
      }
    : (INFO[language] ?? INFO.typescript);
  const packagesLine = info.packages.length ? `\n## Included packages\nAgreed at start: ${info.packages.join(', ')}.\n` : '';
  const noteLine = info.note ? `\n## Automatic checks note\n${info.note}\n` : '';
  const content = `# ${name}: stack

What this project is built with, and why. Every new package added later belongs on this page with the owner's decision.

## Choices
| Part | Choice | Why | When this would change |
|---|---|---|---|
| Stack | ${info.title} | ${info.why} | ${info.change} |
${noteLine}${packagesLine}
## Cost to start
Prices checked: ${date} — runs locally on this computer (no paid host, database, or AI service chosen yet).
`;
  return { kind: 'write', path: 'docs/STACK.md', owner: 'project', content };
}

/** Appends a starter docs/STACK.md operation unless the scaffold (e.g. a starter plugin) already provides one. */
export function withStarterStack(ops, name, language, start = null, date = new Date().toISOString().slice(0, 10)) {
  if (ops.some((o) => o.path === 'docs/STACK.md')) return ops;
  return [...ops, starterStackOp(name, language, start, date)];
}
