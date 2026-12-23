// Isolate gate helpers that call process.exit. Never resolve a tool from project files.
import './quiet.mjs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { discover, readProject } from './project.mjs';
import { bind } from './runtime.mjs';

const [name, ...args] = process.argv.slice(2);
if (!['map', 'leaks', 'unused', 'infracheck', 'perfbudget', 'starts', 'speed', 'drift'].includes(name)) throw Error('Unknown gate helper');
if (name === 'map' ? args.length !== 1 || args[0] !== '--check' : args.length) throw Error('Unsupported gate helper arguments');
const context = discover(process.cwd());
bind(context, readProject(context.projectRoot));
const file = join(context.runtimeRoot, 'payload/workflow/tools', name + '.mjs');
process.argv.splice(1, Infinity, file, ...args);
await import(pathToFileURL(file).href);
