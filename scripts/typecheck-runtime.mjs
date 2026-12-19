#!/usr/bin/env node
// Repository type coverage for Cairvio runtime JS and .d.mts declarations.
// Checks that every .d.mts declaration matches the actual exported names of its sibling .mjs file
// and runs TypeScript over the declarations and runtime entry points (bin/, src/).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';

function walkFiles(dir, match, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, match, out);
    else if (match(p)) out.push(p);
  }
  return out;
}

/** Checks that every exported value name in a .d.mts declaration actually exists on its sibling .mjs module. */
export async function checkDeclarationExports(root = kitRoot) {
  const decls = [
    ...walkFiles(join(root, 'payload/workflow/tools/lib'), p => p.endsWith('.d.mts')),
    ...walkFiles(join(root, 'payload/workflow/scripts'), p => p.endsWith('.d.mts')),
  ];
  const problems = [];
  for (const dts of decls) {
    const mjs = dts.replace(/\.d\.mts$/, '.mjs');
    if (!existsSync(mjs)) { problems.push(`${relative(root, dts)}: missing sibling ${relative(root, mjs)}`); continue; }
    const text = readFileSync(dts, 'utf8');
    // Match top-level `export declare function|const|let|var|class <name>` (skip `export type` / `export interface`)
    const declared = [...text.matchAll(/^export\s+(?:declare\s+)?(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
    if (!declared.length) continue;
    let mod;
    try { mod = await import(pathToFileURL(mjs).href); }
    catch (e) { problems.push(`${relative(root, mjs)}: failed to import (${e.message})`); continue; }
    for (const name of declared) {
      if (!(name in mod)) problems.push(`${relative(root, dts)}: declares export "${name}" which is missing from ${relative(root, mjs)}`);
    }
  }
  return { count: decls.length, problems };
}

/** Runs tsc --noEmit on runtime JS (bin/, src/) and .d.mts declarations using a supplied node_modules cache. */
export function runRuntimeTsc({ root = kitRoot, nodeModulesDir } = {}) {
  const nm = nodeModulesDir ? resolve(nodeModulesDir) : undefined;
  const tscJs = nm ? join(nm, 'typescript', 'bin', 'tsc') : null;
  const tmp = mkdtempSync(join(tmpdir(), 'kit-runtime-tsc-'));
  try {
    if (nm) symlinkSync(nm, join(tmp, 'node_modules'), win ? 'junction' : 'dir');
    const files = [
      ...walkFiles(join(root, 'bin'), p => p.endsWith('.mjs')),
      ...walkFiles(join(root, 'src'), p => p.endsWith('.mjs')),
      ...walkFiles(join(root, 'payload/workflow/tools/lib'), p => p.endsWith('.d.mts')),
      ...walkFiles(join(root, 'payload/workflow/scripts'), p => p.endsWith('.d.mts')),
    ];
    const cfg = {
      compilerOptions: {
        target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler',
        allowJs: true, checkJs: false, noEmit: true, skipLibCheck: true, strict: true,
        types: ['node'],
      },
      files,
    };
    const cfgPath = join(tmp, 'tsconfig.json');
    writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
    const r = tscJs && existsSync(tscJs)
      ? spawnSync(process.execPath, [tscJs, '-p', cfgPath], { cwd: tmp, encoding: 'utf8', windowsHide: true })
      : spawnSync(win ? 'tsc.cmd' : 'tsc', ['-p', win ? JSON.stringify(cfgPath) : cfgPath], {
          cwd: tmp, encoding: 'utf8', shell: win, windowsHide: true,
        });
    return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(), count: files.length };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const exp = await checkDeclarationExports(kitRoot);
  if (exp.problems.length) {
    console.error('typecheck-runtime: declaration export mismatch:\n' + exp.problems.join('\n'));
    process.exit(1);
  }
  const nm = process.argv.includes('--node-modules') ? process.argv[process.argv.indexOf('--node-modules') + 1] : undefined;
  const tsc = runRuntimeTsc({ root: kitRoot, nodeModulesDir: nm });
  if (!tsc.ok) {
    console.error(tsc.out + '\ntypecheck-runtime: FAILED');
    process.exit(1);
  }
  console.log(`typecheck-runtime: clean (${exp.count} declarations verified, ${tsc.count} runtime files checked)`);
}
