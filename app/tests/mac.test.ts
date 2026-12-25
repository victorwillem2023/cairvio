import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { goneLine, hasGit, keepInTerminals, nodeInstaller, terminalPath, widerPath } from '../src/engine/mac';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-mac-'));
const shellThat = (does: string) => { const file = join(temp(), 'shell'); writeFileSync(file, `#!/bin/sh\n${does}\n`, { mode: 0o755 }); return file; };

describe.skipIf(process.platform === 'win32')('an app on a Mac', () => {
  it('takes the path of the person’s terminal, whatever their shell greets with', () => {
    const shell = shellThat('echo "PATH=/not/this"; PATH="/mine/bin:$PATH"; export PATH; eval "$2"');
    expect(terminalPath(process.env, shell)).toBe(`/mine/bin:${process.env.PATH}`);
    expect(terminalPath(process.env, shellThat('exit 1'))).toBeNull();
    expect(terminalPath(process.env, '/no/such/shell')).toBeNull();
  });
  it('starts also when a shell never answers', () => {
    const from = Date.now();
    expect(terminalPath(process.env, shellThat('trap "" TERM; exec sleep 60'))).toBeNull();
    expect(Date.now() - from).toBeLessThan(15_000);
  }, 20_000);
  it('doesn’t wait for a program that the shell leaves running', () => {
    const from = Date.now();
    expect(terminalPath(process.env, shellThat('sleep 8 & eval "$2"'))).toBe(process.env.PATH);
    expect(Date.now() - from).toBeLessThan(4000);
  });
  it('looks in the usual places too, and names each folder once', () => {
    expect(widerPath('/a:/usr/bin', '/usr/bin:/bin', '/me')).toBe('/a:/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin:/me/.local/bin');
    expect(widerPath(null, '/usr/bin', '/me').startsWith('/usr/bin:/opt')).toBe(true);
  });
  it('puts its command in the path of the terminals once, and takes out only its own lines', () => {
    const home = temp(), env = join(home, '.zshenv'), folder = join(home, "it's mine", 'bin');
    writeFileSync(env, 'export A=1'); writeFileSync(join(home, '.profile'), 'export B=2\n');
    keepInTerminals(folder, true, home, '/bin/zsh');
    const once = readFileSync(env, 'utf8');
    keepInTerminals(folder, true, home, '/bin/zsh');
    expect(readFileSync(env, 'utf8')).toBe(once);
    const said = (file: string) => execFileSync('/bin/sh', ['-c', `. "${file}"; echo "$PATH|$A$B"`], { encoding: 'utf8', env: { PATH: '/usr/bin' } }).trim();
    expect(said(env)).toBe(`${folder}:/usr/bin|1`);
    expect(said(join(home, '.profile'))).toBe(`${folder}:/usr/bin|2`);
    // another place for the folder doesn't leave the old one behind
    keepInTerminals('/other', true, home, '/bin/zsh');
    expect(said(env)).toBe('/other:/usr/bin|1');
    keepInTerminals('/other', false, home, '/bin/zsh');
    expect(readFileSync(env, 'utf8').trimEnd()).toBe('export A=1');
    expect(readFileSync(join(home, '.profile'), 'utf8')).toBe('export B=2\n');
    expect(existsSync(join(home, '.bash_profile'))).toBe(false);
  });
  it('leaves every other line and byte of the person as it was', () => {
    const home = temp(), env = join(home, '.zshenv');
    keepInTerminals('/a', true, home, '/bin/zsh');
    const block = readFileSync(env, 'latin1'), mine = `# caf\xe9\nexport X=1\n${block}export Y=2\n`;
    writeFileSync(env, mine, 'latin1');
    keepInTerminals('/b', true, home, '/bin/zsh'); keepInTerminals('/b', false, home, '/bin/zsh');
    expect(readFileSync(env, 'latin1')).toBe('# caf\xe9\nexport X=1\nexport Y=2\n');
    // its last line is gone, so what follows is the person's
    writeFileSync(env, `${block.split('\n').slice(0, 2).join('\n')}\nexport MINE=1\n`);
    keepInTerminals('/b', true, home, '/bin/zsh'); keepInTerminals('/b', false, home, '/bin/zsh');
    expect(readFileSync(env, 'utf8')).toContain('export MINE=1\n');
  });
  it('is found in fish too, and says so when a start file can’t be changed', () => {
    const home = temp(), fish = join(home, '.config/fish/conf.d/cairvio.fish');
    expect(keepInTerminals("/it's", true, home, '/opt/homebrew/bin/fish')).toBe(true);
    expect(readFileSync(fish, 'utf8')).toContain("set -gx PATH '/it\\'s' $PATH\n");
    const other = temp(); mkdirSync(join(other, '.zshenv')); writeFileSync(join(other, '.profile'), '');
    expect(keepInTerminals('/a', true, other, '/bin/zsh')).toBe(false);
    expect(readFileSync(join(other, '.profile'), 'utf8')).toContain('/a');
  });
  it('lets agents go on when the app was thrown away, and holds them when it wasn’t', () => {
    const at = join(temp(), "Cairvio's", 'cairvio.mjs'), quoted = `'${at.replaceAll("'", "'\\''")}'`;
    const run = (line: string, ...args: string[]) => spawnSync('/bin/sh', ['-c', `${line}\nexit 7`, 'cairvio', ...args], { encoding: 'utf8' });
    expect(run(goneLine(quoted), 'stop-points', '--everywhere', '--tool')).toMatchObject({ status: 0, stdout: '' });
    expect(JSON.parse(run(goneLine(quoted), 'stop-points', '--everywhere', '--agy-tool').stdout)).toEqual({ decision: 'allow' });
    expect(JSON.parse(run(goneLine(quoted), 'stop-points', '--agy-prompt').stdout)).toEqual({});
    expect(run(goneLine(`'${import.meta.filename}'`), 'stop-points', '--tool').status).toBe(7);
    // any other command didn't do what it was asked
    expect(run(goneLine(quoted), 'check').status).toBe(127);
  });
  it('knows a real Git from the one that only asks', () => {
    expect([hasGit(null), hasGit('/opt/homebrew/bin/git')]).toEqual([false, true]);
    expect([hasGit('/usr/bin/git', '/usr/bin/false'), hasGit('/usr/bin/git', '/usr/bin/true')]).toEqual([false, true]);
  });
  it('gets the installer of Node.js only when it came whole', async () => {
    const good = createHash('sha256').update('the installer').digest('hex');
    const from = (body: string) => (url: string) => Promise.resolve(new Response(url.endsWith('.txt') ? `${'0'.repeat(64)}  node-v26.1.0-darwin-arm64.tar.gz\n${good}  node-v26.1.0.pkg\n` : url.endsWith('/node-v26.1.0.pkg') ? body : 'no such page'));
    const file = await nodeInstaller(temp(), from('the installer'));
    expect(file && readFileSync(file, 'utf8')).toBe('the installer');
    expect(await nodeInstaller(temp(), from('half of it'))).toBeNull();
    expect(await nodeInstaller(temp(), () => Promise.reject(Error('no internet')))).toBeNull();
  });
});
