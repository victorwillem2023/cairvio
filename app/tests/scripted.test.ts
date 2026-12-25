import { expect, test } from 'vitest';
import { writesWork } from '../src/engine/scripted';

const mine = (p: string) => !/^(?:\/tmp|~|[A-Za-z]:|\$)/.test(p);

test('a command that builds with a small script counts as a change of the work', () => {
  for (const c of [
    "python3 - <<'EOF'\np='src/a.ts'\ns=open(p).read()\nopen(p,'w').write(s.replace('a','b'))\nEOF", "cat > src/a.ts <<'END'\nx\nEND", 'cd app && sed -i s/a/b/ src/a.ts', "python -c \"import pathlib; pathlib.Path('src/a.ts').write_text('x')\"",
    'node -e "require(\'fs\').writeFileSync(\'src/a.js\', 1)"', "Set-Content -Path src/a.ts -Value 'x'", 'python /tmp/fix.py', 'python C:/Users/me/AppData/Local/Temp/fix.py', 'git apply /tmp/x.patch src/a.ts', 'echo x >> src/a.css',
  ]) expect([c, writesWork(c, mine)]).toEqual([c, true]);
});

test('a command that only looks, checks or keeps notes does not', () => {
  for (const c of [
    'cat src/a.ts', 'npm test 2>&1 | tail -5', 'npm run build > /dev/null', 'npm test > /tmp/out.txt', 'npm test > test.log', 'git status', 'grep -rn "a => b" src', 'node scripts/check.mjs', 'python tools/gen.py --check', 'cat > docs/a.md <<END\nx\nEND', 'ls 2>/dev/null', 'dir 2>$null', 'npm run gate',
    'python3 -c "open(\'/tmp/a.json\',\'w\').write(\'x\')"', 'git log --format=%h | head', '[ $a -gt 3 ] && echo yes',
  ]) expect([c, writesWork(c, mine)]).toEqual([c, false]);
});
