import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { expect, it } from 'vitest';

type Node = { type: string; start: number; [key: string]: unknown };
const HOOK = /^use([A-Z]|$)/;
const isNode = (v: unknown): v is Node => typeof (v as Node | null)?.type === 'string';
const under = (n: Node): Node[] => Object.values(n).flat().filter(isNode);
const isFunction = (n: Node) => /Function/.test(n.type) && isNode(n.body);
/** Whether `test` holds for `n` or anything in it, without going into functions inside it. */
const holds = (n: Node, test: (n: Node) => boolean): boolean => test(n) || under(n).some((c) => !isFunction(c) && holds(c, test));
const returns = (n: Node) => n.type === 'ReturnStatement';
const hook = (n: Node) => {
  const callee = n.type === 'CallExpression' ? n.callee as Node : undefined;
  // of the things on an object only React's own remember: `cairvio.settings.usePreset()` just does something
  if (callee?.type === 'MemberExpression') return (callee.object as Node).name === 'React' && HOOK.test(String((callee.property as Node).name));
  return HOOK.test(String(callee?.name ?? ''));
};

/** The lines where something is remembered below a return. React stops with an error when that return is taken after all. */
function late(name: string, text: string): string[] {
  const { program, errors } = parseSync(name, text);
  expect(errors).toEqual([]);
  const found: string[] = [];
  const visit = (n: Node) => {
    if (isFunction(n)) {
      const lines = ((n.body as Node).type === 'BlockStatement' ? (n.body as Node).body : []) as Node[];
      const first = lines.findIndex((s) => holds(s, returns));
      if (first >= 0) for (const s of lines.slice(first + 1)) if (holds(s, hook)) found.push(`${name}:${text.slice(0, s.start).split('\n').length}`);
    }
    under(n).forEach(visit);
  };
  visit(program as unknown as Node);
  return found;
}

it('sees a hook below a return, also inside a condition, and not one in a function of its own', () => {
  expect(late('a.tsx', 'function A({ x }) {\n  const [a] = useState(1);\n  if (x) { return <p />; }\n  useEffect(() => {});\n  return <b />;\n}')).toEqual(['a.tsx:4']);
  expect(late('c.tsx', 'function C({ x }) {\n  if (x) return <p />;\n  React.useState(1);\n  cairvio.useList(1);\n  return <b />;\n}')).toEqual(['c.tsx:3']);
  expect(late('b.tsx', 'function B() {\n  const go = () => { return 1; };\n  useEffect(() => { return go; });\n  return <b />;\n}')).toEqual([]);
});

it('no part of the window remembers something below a return', () => {
  const dir = join(import.meta.dirname, '../src/renderer');
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  expect(files.length).toBeGreaterThan(30);
  expect(files.flatMap((f) => late(f, readFileSync(join(dir, f), 'utf8')))).toEqual([]);
});
