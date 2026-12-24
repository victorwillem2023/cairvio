import { parse } from '@babel/parser';
import type { Off } from '../shared/types';

/**
 * Breaks one whole piece of code in a fixed way. The reader only points at the piece and picks the way; what comes in its place is always
 * written here. The code is read as code, not as text: half a string or half a statement could turn words into something that runs.
 */
interface Node { type: string; start: number; end: number; [key: string]: unknown }

/** Where a value or a condition stands by itself, so that another one can take its place: by what holds it, and as what. */
const PLACE: Record<string, string[]> = {
  IfStatement: ['test'], ConditionalExpression: ['test', 'consequent', 'alternate'], LogicalExpression: ['left', 'right'], ReturnStatement: ['argument'], VariableDeclarator: ['init'], AssignmentExpression: ['right'],
  CallExpression: ['arguments'], OptionalCallExpression: ['arguments'], NewExpression: ['arguments'], ArrowFunctionExpression: ['body'], ObjectProperty: ['value'], ArrayExpression: ['elements'], AssignmentPattern: ['right'],
  WhileStatement: ['test'], ForStatement: ['test'], TemplateLiteral: ['expressions'], JSXExpressionContainer: ['expression'], ClassProperty: ['value'],
};
/** A call that stands by itself, like saving something: nothing in its place means that it doesn't happen. */
const CALLS = /^(?:Optional)?CallExpression$|^AwaitExpression$/;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string' && typeof (v as Node).start === 'number';

function read(code: string, file: string): Node | null {
  const types = /\.[cm]?tsx?$/.test(file), tags = /x$|\.[cm]?js$/.test(file);
  try { return parse(code, { sourceType: 'unambiguous', allowReturnOutsideFunction: true, plugins: [...(types ? ['typescript' as const] : []), ...(tags ? ['jsx' as const] : []), 'decorators-legacy'] }).program as unknown as Node; } catch { return null; }
}
/** The value in a line that gives it a name or gives it back: a value that stands in more places can be pointed at that way. */
function valueOf(n: Node): Node {
  const one = n.type === 'VariableDeclaration' ? (n.declarations as Node[]).length === 1 && (n.declarations as Node[])[0]! : n.type === 'ExpressionStatement' ? (n.expression as Node).type === 'AssignmentExpression' && n.expression as Node : n;
  const v = one && (one.type === 'VariableDeclarator' ? one.init : one.type === 'AssignmentExpression' ? one.right : one.type === 'ReturnStatement' ? one.argument : null);
  return isNode(v) ? v : n;
}
/** Parts that only say what something is: nothing of them runs. */
const TYPES = /^TS(?!AsExpression$|SatisfiesExpression$|NonNullExpression$|TypeAssertion$|InstantiationExpression$|Enum|ExportAssignment$|ImportEqualsDeclaration$|ExternalModuleReference$|Module|ParameterProperty$)/;
const onlyTypes = (n: Node) => TYPES.test(n.type) || n.declare === true || n.importKind === 'type' || n.exportKind === 'type';

function each(node: Node, seen: (n: Node, up: Node | null, as: string) => void, up: Node | null = null, as = ''): void {
  seen(node, up, as);
  for (const [key, v] of Object.entries(node)) {
    if (key === 'loc' || key === 'extra' || /Comments$/.test(key)) continue;
    for (const x of Array.isArray(v) ? v : [v]) if (isNode(x)) each(x, seen, node, key);
  }
}
/** All that stands outside the cut, with its places as they were before it. */
function around(tree: Node, from: number, to: number, grew: number): string {
  const all: string[] = [], was = (at: number) => (at >= to + grew ? at - grew : at);
  each(tree, (n) => { if (n.start < from || n.end > to + grew) all.push(`${n.type} ${was(n.start)} ${was(n.end)}`); });
  return all.join('\n');
}

/** The code with that piece broken. Null when what was pointed at isn't one whole piece of that kind, or nothing would change. */
export function breakIn(code: string, off: Off): string | null {
  // very deep code can't be walked through
  try { return cutIn(code, off); } catch { return null; }
}
function cutIn(code: string, { file, find, how, number }: Off): string | null {
  // a comment in some files, and code in others
  if (/<!--|-->/.test(code)) return null;
  const tree = read(code, file), first = code.indexOf(find);
  if (!tree || first < 0) return null;
  const from = first + (find.length - find.trimStart().length), to = first + find.trimEnd().length;
  const found: { at: [from: number, to: number]; put: string }[] = [];
  const typed = new Set<Node>(), names = new Set<unknown>();
  let whole: Node | null = null;
  each(tree, (n, up, as) => {
    if (onlyTypes(n) || (up && typed.has(up))) { typed.add(n); return; }
    if (n.type === 'ObjectPattern') for (const p of n.properties as Node[]) names.add(p);
    if (how === 'number') { if (n.type === 'NumericLiteral' && n.start >= from && n.end <= to) found.push({ at: [n.start, n.end], put: n.value === number ? '' : String(number) }); return; }
    if (how === 'out') {
      const body = (n.type === 'BlockStatement' || n.type === 'Program') && Array.isArray(n.body) ? n.body as Node[] : n.type === 'SwitchCase' ? n.consequent as Node[] : [];
      const a = body.findIndex((s) => s.start === from), b = body.findIndex((s) => s.end === to);
      if (a >= 0 && b >= a && !body.slice(a, b + 1).every(onlyTypes)) found.push({ at: [from, to], put: ';' });
      return;
    }
    if (n.start === from && n.end === to && !whole) whole = valueOf(n);
    if (!whole || n.start !== whole.start || n.end !== whole.end || !up || names.has(up) || !(PLACE[up.type]?.includes(as) || (how === 'nothing' && up.type === 'ExpressionStatement' && CALLS.test(n.type))) || /Pattern$|^SpreadElement$|^ArgumentPlaceholder$|^JSXEmptyExpression$/.test(n.type)) return;
    if ((n.type === 'BooleanLiteral' && n.value === (how === 'always')) || (how === 'nothing' && n.type === 'Identifier' && n.name === 'undefined')) return;
    const text = code.slice(n.start, n.end);
    found.push({ at: [n.start, n.end], put: how === 'never' ? `(false && (${text}))` : how === 'always' ? `(true || (${text}))` : 'undefined' });
  });
  const [cut] = found;
  if (!cut?.put || found.length !== 1 || (how === 'number' && !(Number.isFinite(number) && number! >= 0))) return null;
  const { at: [a, b] } = cut, put = /\w$/.test(code.slice(0, a)) ? ` ${cut.put}` : cut.put, next = code.slice(0, a) + put + code.slice(b), after = read(next, file), grew = put.length - (b - a);
  // the rest has to stay what it was: without a ";" a next line can grow onto what came in its place
  return after && around(tree, a, b, 0) === around(after, a, b, grew) ? next : null;
}
