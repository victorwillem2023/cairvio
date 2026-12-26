// Project-owned test network guard (zero Cairvio or workflow/ dependencies).
// Preload with: node --import ./tests/block-network.mjs --test "tests/**/*.test.ts"
import net from 'node:net';

const mainPort = Number(process.env.TEST_MAIN_PORT ?? 8787);
const firstPort = Number(process.env.TEST_FIRST_PORT ?? 8788);
const isDevPort = (port) => port === mainPort || (port >= firstPort && port <= firstPort + 211);
const isLoopback = (host) =>
  /^(localhost|127\.\d+\.\d+\.\d+|::1|\[::1\]|0\.0\.0\.0|::ffff:127\.\d+\.\d+\.\d+)$/i.test(String(host ?? 'localhost'));
const allowed = new Set(
  String(process.env.TEST_NETWORK_ALLOW ?? process.env.WORKFLOW_TEST_NETWORK ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);
const own = new Set();

function refusal(host, port) {
  const h = String(host ?? 'localhost');
  const p = Number(port);
  if (allowed.has(`${h}:${p}`)) return null;
  if (!isLoopback(h)) return `${h}:${p} (external network: use a fake in tests)`;
  if (isDevPort(p) && !own.has(p)) return `${h}:${p} (local dev server port: bind your own test server on port 0)`;
  return null;
}

function target(args) {
  let a = args[0];
  if (Array.isArray(a)) a = a[0];
  if (a && typeof a === 'object') return a.path ? null : { host: a.host ?? 'localhost', port: a.port };
  if (typeof a === 'string' && !/^\d+$/.test(a)) return null;
  return { host: typeof args[1] === 'string' ? args[1] : 'localhost', port: a };
}

const reached = [];
if (!globalThis.__projectTestNetGuard) {
  globalThis.__projectTestNetGuard = true;
  const listen = net.Server.prototype.listen;
  net.Server.prototype.listen = function (...args) {
    this.once('listening', () => {
      const at = this.address();
      if (at && typeof at === 'object') own.add(at.port);
    });
    return listen.apply(this, args);
  };
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const t = target(args);
    const why = t && refusal(t.host, t.port);
    if (!why) return connect.apply(this, args);
    reached.push(why);
    const err = Object.assign(new Error(`refused: a test reached ${why}`), { code: 'ECONNREFUSED' });
    process.nextTick(() => this.destroy(err));
    return this;
  };
  process.on('exit', () => {
    if (!reached.length) return;
    process.stderr.write(`\nA test reached the network:\n${[...new Set(reached)].map((r) => `  ${r}`).join('\n')}\n`);
    process.exitCode = 1;
  });
}
