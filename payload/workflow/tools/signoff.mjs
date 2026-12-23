#!/usr/bin/env node
// A person signs off a change to sensitive files (`sensitive.paths` in workflow/config/security.json: money, health, legal texts,
// personal data) after checking it themselves. Writes one signed row in docs/company/SIGNOFFS.md; the gate's *signoff* check
// needs it. Why and how it holds: workflow/tools/lib/signoff.mjs and workflow/guides/SENSITIVE.md.
//   npm run signoff                    show the sensitive files this change touches, ask the checklist and the passphrase, sign
//   npm run signoff -- --init          once per person: make your key (asks a passphrase); the project's first signer is added to
//                                      docs/company/SIGNERS.md (commit it on main on its own, before the first sign-off:
//                                      node workflow/scripts/session.mjs --commit-notes "Sign-offs: the first signer"; no push needed)
//   npm run signoff -- --show-key      your public key, to send to a signer who adds you
//   npm run signoff -- --list          read only, signs nothing (an agent may run it): the entries of sensitive.paths, the sensitive
//                                      files this change touches, whether this version is signed, and an entry that covers no file
//   npm run signoff -- --add-signer "<name>" <public key>   a signer adds another person (or your own second computer's key)
//   --base <ref>                       compare with this commit instead of where the branch left main
// The private key is ~/.config/cairvio/signoff-key.pem (WORKFLOW_SIGNOFF_KEY: another path), encrypted with the passphrase. Every
// part that signs asks for it in a terminal with a person typing (no pipe, no CI), so an agent cannot sign.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import './lib/frommain.mjs'; // a session folder with an older kit than the main folder's: the main folder's copy runs instead (lib/frommain.mjs)
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { randomInt, createPublicKey } from 'node:crypto';
import { matchesAny } from './lib/glob.mjs';
import { CHECKLIST, SIGNERS, SIGNOFFS, deadPaths, fingerprint, makeKey, publicOf, parseSigners, sensitiveFiles, signerRow, signoffRow, signoffVerdict } from './lib/signoff.mjs';
import { cmd, standalone, inMode } from './lib/standalone.mjs';
import { changeBase, MAIN } from './lib/branch.mjs';
import { readConfig } from './lib/config.mjs';

const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
process.chdir(git('rev-parse', '--show-toplevel'));
const config = readConfig();
const args = process.argv.slice(2);
const today = new Date().toISOString().slice(0, 10);
const configDir = join(homedir(), '.config');
const defaultKey = join(configDir, 'cairvio', 'signoff-key.pem');
// Keep existing signing identities usable without moving private keys.
const previousKey = join(configDir, ['ai', 'workflow', 'kit'].join('-'), 'signoff-key.pem');
const keyFile = process.env.WORKFLOW_SIGNOFF_KEY || (existsSync(defaultKey) || !existsSync(previousKey) ? defaultKey : previousKey);
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : undefined);
// the public half is kept beside the key (<key>.pub): the key itself is encrypted, so reading the public half out of it needs
// the passphrase (reading it without one made OpenSSL ask for it itself and crash: "interrupted or cancelled")
const pubFile = `${keyFile}.pub`;
const myKey = () => (existsSync(keyFile) && existsSync(pubFile) ? readFileSync(pubFile, 'utf8').trim() : null);

if (args.includes('--show-key')) {
  console.log(myKey() ?? (existsSync(keyFile) ? `signoff: your key (${keyFile}) has no public half written beside it yet: ${cmd('signoff --init')} asks your passphrase once and writes it`
    : `signoff: no key yet (${keyFile}): ${cmd('signoff --init')} makes one`));
  process.exit(0);
}

/** --list: what a sign-off would cover, and whether this version has one. Reads only: no key, no passphrase, nothing written. */
function listOnly() {
  const paths = config.sensitive?.paths ?? [];
  if (!paths.length) { console.log(inMode`signoff: no sensitive.paths in workflow/config/security.json, so nothing needs a sign-off`); process.exit(0); }
  const from = args.includes('--base') ? args[args.indexOf('--base') + 1] : changeBase(git) ?? 'HEAD';
  const changed = [...(git('diff', '--name-only', from) ?? '').split('\n'), ...(git('ls-files', '--others', '--exclude-standard') ?? '').split('\n')].filter(Boolean);
  const all = [...(git('ls-files', '--cached', '--others', '--exclude-standard') ?? '').split('\n'), ...changed].filter(Boolean);
  const dead = deadPaths(paths, all, matchesAny);
  const files = sensitiveFiles(changed, paths, matchesAny);
  const onMain = [git('show', `${from}:${SIGNERS}`), git('show', `${MAIN}:${SIGNERS}`)].filter(Boolean).join('\n');
  const signed = files.length && signoffVerdict({ changed: files, paths, matches: matchesAny, read, signoffs: read(SIGNOFFS), baseSigners: onMain, signers: read(SIGNERS) }).ok;
  console.log([
    `sensitive.paths (${paths.length}): ${paths.map((p) => `${p}${dead.includes(p) ? ' (covers no file)' : ` (${sensitiveFiles(all, [p], matchesAny).length} files)`}`).join(', ')}`,
    files.length ? `This change touches ${files.length}: ${files.join(', ')}` : 'This change touches no sensitive file.',
    files.length ? (signed ? `This version is signed (${fingerprint(files, read)}).` : `This version is not signed: the owner runs ${cmd('signoff')} in their own terminal.`) : '',
  ].filter(Boolean).join('\n'));
  process.exit(0);
}
if (args.includes('--list')) listOnly();

if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI) {
  console.log('signoff: refused. A sign-off is a person checking the change, so it runs only in a terminal with someone typing (not from an agent, a pipe or CI).');
  process.exit(1);
}
const rl = createInterface({ input: process.stdin, output: process.stdout });
const stop = (why) => { rl.close(); console.log(`signoff: not signed (${why}).`); process.exit(1); };
/** A question whose answer is not shown while it is typed. */
async function secret(q) {
  const write = rl._writeToOutput;
  rl._writeToOutput = (s) => { if (s.startsWith(q)) write.call(rl, s); };
  try { return await rl.question(q); } finally { rl._writeToOutput = write; process.stdout.write('\n'); }
}
const signersText = () => read(SIGNERS) ?? `# Signers\n\nWho may sign off a change to the sensitive files (\`sensitive.paths\`): each person's public key, written by \`${cmd('signoff --init')}\` or \`--add-signer\`, never by hand. A signer added after the first is endorsed by an existing one; the gate trusts only the signers on main. Read ${standalone ? 'cairvio skill guide SENSITIVE' : 'workflow/guides/SENSITIVE.md'}.\n\n| Who | Public key | Added | Endorsed by |\n|---|---|---|---|\n`;

/** A key made before the public half was kept beside it (or copied from another computer without it): ask the passphrase once. */
async function recordPublicKey() {
  if (!existsSync(keyFile) || existsSync(pubFile)) return;
  const pass = await secret('Your passphrase (once, to write the public half of your key beside it): ');
  try { writeFileSync(pubFile, `${publicOf(readFileSync(keyFile, 'utf8'), pass)}\n`); } catch { stop('the passphrase is wrong'); }
}

if (args.includes('--init')) {
  await recordPublicKey();
  if (!existsSync(keyFile)) {
    const pass = await secret('A passphrase for your signing key (at least 12 characters; only you know it): ');
    if (pass.length < 12) stop('the passphrase is shorter than 12 characters');
    if ((await secret('The same again: ')) !== pass) stop('the two did not match');
    const { privateKey, publicKey } = makeKey(pass);
    mkdirSync(dirname(keyFile), { recursive: true });
    writeFileSync(keyFile, privateKey, { mode: 0o600 });
    writeFileSync(pubFile, `${publicKey}\n`);
    console.log(`signoff: your key is ${keyFile} (encrypted with your passphrase; to sign on another computer, copy it there or have it added with --add-signer)`);
  }
  const key = myKey();
  if (parseSigners(read(SIGNERS)).some((s) => s.key === key)) { rl.close(); console.log(`signoff: you are in ${SIGNERS} already`); process.exit(0); }
  if (parseSigners(read(SIGNERS)).length) {
    rl.close();
    console.log(`signoff: ${SIGNERS} has signers already, so one of them adds you:\n  ${cmd(`signoff --add-signer "<your name>" ${key}`)}`);
    process.exit(0);
  }
  const who = (await rl.question(`Your name [${git('config', 'user.name') ?? ''}]: `)).trim() || git('config', 'user.name') || '';
  if (!who) stop('no name');
  rl.close();
  writeFileSync(SIGNERS, `${signersText().replace(/\n*$/, '\n')}${signerRow({ who, key, date: today })}\n`);
  console.log(`signoff: you are the first signer in ${SIGNERS}. Commit it on main on its own (the gate trusts the signers on main; no push needed): ${standalone ? 'cairvio session' : 'node workflow/scripts/session.mjs'} --commit-notes "Sign-offs: the first signer". Then sign off changes.`);
  process.exit(0);
}

const privateKey = existsSync(keyFile) ? readFileSync(keyFile, 'utf8') : null;
if (!privateKey) stop(`you have no key yet: ${cmd('signoff --init')}`);
await recordPublicKey();
// who may sign is read where the gate reads it (lib/policy.mjs): the list on main (where the branch left it, and the local main
// itself), and this folder's own copy. A session folder made before the signer went onto main has an older copy, and going by
// that one alone refused a signer the gate would trust.
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : changeBase(git) ?? 'HEAD'; // where the gate starts too
const onMain = [git('show', `${base}:${SIGNERS}`), git('show', `${MAIN}:${SIGNERS}`)].filter(Boolean).join('\n');
const isSigner = (key) => [onMain, read(SIGNERS)].some((text) => parseSigners(text).some((s) => s.key === key));
if (!isSigner(myKey())) stop(`your key is not in ${SIGNERS}, here or on ${MAIN}: a signer adds you with --add-signer (${cmd('signoff --show-key')} prints it)`);

/** --add-signer "<name>" <public key>: a signer endorses another person's key with their own. */
async function addSigner() {
  const at = args.indexOf('--add-signer');
  const [who, key] = [args[at + 1], args[at + 2]];
  if (!who || !key || who.startsWith('--')) stop('say who and their key: --add-signer "<name>" <public key>');
  try { createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }); } catch { stop(`that is not a public key (${cmd('signoff --show-key')} prints one)`); }
  const passphrase = await secret('Your passphrase (to endorse them): ');
  rl.close();
  let row;
  try { row = signerRow({ who, key, date: today, endorser: { privateKey, passphrase } }); } catch { stop('the passphrase is wrong'); }
  writeFileSync(SIGNERS, `${signersText().replace(/\n*$/, '\n')}${row}\n`);
  console.log(`signoff: ${who} added to ${SIGNERS}, endorsed by you. Their sign-offs count once this is on main.`);
  process.exit(0);
}
if (args.includes('--add-signer')) await addSigner();

const paths = config.sensitive?.paths ?? [];
if (!paths.length) { rl.close(); console.log(inMode`signoff: no sensitive.paths in workflow/config/security.json, so nothing needs a sign-off`); process.exit(0); }
const changed = [...(git('diff', '--name-only', base) ?? '').split('\n'), ...(git('ls-files', '--others', '--exclude-standard') ?? '').split('\n')].filter(Boolean);
const files = sensitiveFiles(changed, paths, matchesAny);
// an entry that covers no file guards nothing: said before anything is signed, so a mistyped folder is seen here
const dead = deadPaths(paths, [...(git('ls-files', '--cached', '--others', '--exclude-standard') ?? '').split('\n'), ...changed].filter(Boolean), matchesAny);
if (dead.length) console.log(inMode`signoff: sensitive.paths names ${dead.join(', ')}, which cover${dead.length === 1 ? 's' : ''} no file: nothing there is guarded (a folder is written as src/accounts/). Fix it in workflow/config/security.json.`);
if (!files.length) { rl.close(); console.log('signoff: this change touches no sensitive file'); process.exit(0); }
const print = fingerprint(files, read);
const verdict = signoffVerdict({ changed: files, paths, matches: matchesAny, read, signoffs: read(SIGNOFFS), baseSigners: onMain, signers: read(SIGNERS) });
if (verdict.ok) { rl.close(); console.log(`signoff: this version is already signed (${print})`); process.exit(0); }

console.log(`These sensitive files changed since ${base.slice(0, 12)}:\n${files.map((f) => `  ${f}`).join('\n')}\n`);
console.log(git('diff', '--stat', base, '--', ...files) || '(new files: read them in full)');
console.log(`\nRead the change itself first: git diff ${base.slice(0, 12)} -- ${files.join(' ')}\nThen answer each line with "yes" (anything else stops).\n`);
for (const q of config.sensitive?.checklist ?? CHECKLIST) if ((await rl.question(`- ${q}\n  yes? `)).trim().toLowerCase() !== 'yes') stop('a "no"');
const who = (await rl.question(`Your name [${git('config', 'user.name') ?? ''}]: `)).trim() || git('config', 'user.name') || '';
if (!who) stop('no name');
const code = String(randomInt(1000, 9999));
if ((await rl.question(`Type ${code} to sign: `)).trim() !== code) stop('the code did not match');
const passphrase = await secret('Your passphrase: ');
rl.close();
let row;
try { row = signoffRow({ date: today, who, print, files, privateKey, passphrase }); } catch { stop('the passphrase is wrong'); }

if (!existsSync(SIGNOFFS)) writeFileSync(SIGNOFFS, `# Sign-offs\n\nOne row per checked version of the sensitive files (\`sensitive.paths\`), written by \`${cmd('signoff')}\`, never by hand or by an agent: each row is signed with a signer's key (docs/company/SIGNERS.md). Read ${standalone ? 'cairvio skill guide SENSITIVE' : 'workflow/guides/SENSITIVE.md'} for what is checked.\n\n| Date | Who | Fingerprint | Files | Signature |\n|---|---|---|---|---|\n`);
appendFileSync(SIGNOFFS, `${row}\n`);
console.log(`signoff: signed ${files.length} file${files.length === 1 ? '' : 's'} (${print}) in ${SIGNOFFS}; it goes in the same commit as the change`);
if (!verdict.line?.includes('no signer yet') && !parseSigners(onMain).some((s) => s.key === myKey())) console.log(`  (your key is not on main yet: the gate counts this once ${SIGNERS} with you in it is there)`);
