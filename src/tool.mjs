// Isolate gate helpers that call process.exit. Never resolve a tool from project files.
import { discover, readProject } from './project.mjs';
import { bind } from './runtime.mjs';

const [name, ...args] = process.argv.slice(2);
if (!['map', 'leaks', 'unused', 'infracheck', 'perfbudget'].includes(name)) throw Error('Unknown gate helper');
if (name === 'map' ? args.length !== 1 || args[0] !== '--check' : args.length) throw Error('Unsupported gate helper arguments');
const context = discover(process.cwd());
bind(context, readProject(context.projectRoot));
process.argv.splice(2, Infinity, ...args);
await import('../payload/workflow/tools/' + name + '.mjs');
