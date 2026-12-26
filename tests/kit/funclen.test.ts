// The function-length check (workflow/tools/lib/funclen.mjs): long functions found from the text, by name.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deepFunctions, functionsIn, longFunctions } from '../../payload/workflow/tools/lib/funclen.mjs';
import { analyzeFile } from '../../payload/workflow/tools/lib/gatecache.mjs';
import { badCsharpNames } from '../../payload/workflow/tools/lib/naming.mjs';

const body = (n: number) => Array.from({ length: n }, (_, i) => `  const v${i} = { a: ${i} };`).join('\n');
const files = (o: Record<string, string>) => new Map(Object.entries(o));

describe('function length', () => {
  it('a function of the limit or more is listed with its file, name and length', () => {
    const f = files({ 'src/a.ts': `export function long(x: number) {\n${body(8)}\n}\nfunction short() {\n  return 1;\n}\n` });
    assert.deepEqual(longFunctions(f, 10), { 'src/a.ts:long': 10 });
  });
  it('an arrow function and a method count, a one-line arrow and a declaration do not', () => {
    const f = files({ 'src/a.ts': `const one = (a: number) => a + 1;\nexport const big = async (a: number) => {\n${body(5)}\n};\nclass K {\n  run(a: string): void {\n${body(5)}\n  }\n}\ndeclare function later(a: string): void;\n` });
    assert.deepEqual(Object.keys(longFunctions(f, 7)).sort(), ['src/a.ts:big', 'src/a.ts:run']);
  });
  it('a Rust fn is read too, and braces inside a string or after // are not counted', () => {
    const f = files({ 'src/lib.rs': `pub async fn fetch(url: &str) -> String {\n    let s = "}{";\n    // }\n${body(4)}\n    s.to_string()\n}\n` });
    assert.deepEqual(longFunctions(f, 8), { 'src/lib.rs:fetch': 9 });
  });
  it('two long functions of one name in a file get different keys', () => {
    const f = files({ 'src/a.ts': `function go() {\n${body(4)}\n}\nfunction go() {\n${body(4)}\n}\n` });
    assert.deepEqual(Object.keys(longFunctions(f, 6)), ['src/a.ts:go', 'src/a.ts:go#2']);
  });
  it('C# foreach loops count toward nesting depth', () => {
    const cs = `public class Grid
{
    public void Scan(int[][][][][] data)
    {
        foreach (var a in data)
        {
            foreach (var b in a)
            {
                foreach (var c in b)
                {
                    foreach (var d in c)
                    {
                        foreach (var e in d)
                        {
                            Process(e);
                        }
                    }
                }
            }
        }
    }
}
`;
    assert.equal(analyzeFile('Assets/Grid.cs', cs).funcs.find((f) => f.name === 'Scan')?.depth, 5);
    assert.equal(deepFunctions(files({ 'Assets/Grid.cs': cs }), 4)['Assets/Grid.cs:Scan'], 5);
  });
  it('C# block comments and casts before lambdas are not matched as methods, while tuple returns still are', () => {
    const cs = `public class Player
{
    /*
       calls update() before rendering the frame
    */
    public void Render()
    {
        (Target) dispatch(() =>
        {
            Draw();
        });
    }
    public (int, string) GetPair()
    {
        return (1, "a");
    }
}
`;
    assert.deepEqual(functionsIn('Assets/Player.cs', cs).map((f) => f.name), ['Render', 'GetPair']);
    assert.deepEqual(badCsharpNames('Assets/Player.cs', cs), []);
  });
  it('C# ref-returning methods are detected for length and naming checks', () => {
    const cs = `public class Pool
{
    public ref int badName(ref int x)
    {
${Array.from({ length: 65 }, (_, i) => `        x += ${i};`).join('\n')}
        return ref x;
    }
    public ref readonly int GoodRef(ref int x)
    {
        return ref x;
    }
}
`;
    assert.deepEqual(functionsIn('Assets/Pool.cs', cs).map((f) => f.name), ['badName', 'GoodRef']);
    assert.ok('Assets/Pool.cs:badName' in longFunctions(files({ 'Assets/Pool.cs': cs }), 60));
    assert.equal(badCsharpNames('Assets/Pool.cs', cs).length, 1);
  });
  it('JS/TS multi-line destructured params, parenthesized arrow objects, and regexes with /* or ( are still tracked', () => {
    const js = `export function one(t) { return t.replace(/[/*]/g, ''); }
export const hasOpen = (t) => /\\(/.test(t);
export function multiParam({
  a,
  b,
  c,
  d,
  e,
  f,
  g,
  h,
  i,
}) {
  return a + b;
}
/** doc */
export const makeObj = (x) => ({
  a: x,
  b: 2,
});
`;
    assert.deepEqual(functionsIn('src/app.ts', js).map((f) => f.name), ['one', 'multiParam', 'makeObj']);
  });
  it('C# verbatim strings ending in backslash do not swallow the next string into a fake block comment', () => {
    const cs = `public class Paths
{
    string a = @"C:\\";
    string b = "/*";
    public void badAfterVerbatim()
    {
        var c = "ok";
    }
}
`;
    assert.deepEqual(functionsIn('Assets/Paths.cs', cs).map((f) => f.name), ['badAfterVerbatim']);
    assert.equal(badCsharpNames('Assets/Paths.cs', cs).length, 1);
  });
});
