// Checksummed local export and verified restore for Cairvio plan history (Milestone 4).
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { assertSafePlanText } from './history-plan.mjs';
import { HISTORY_SCHEMA_VERSION, openHistoryStore } from './history-store.mjs';

const BUNDLE_FORMAT = 'cairvio-history-export';
const BUNDLE_VERSION = 1;
const REQUIRED_DATA_KEYS = [
  'events', 'planRevisions', 'approvals', 'sessions', 'sessionCards',
  'checkEvidence', 'deliveries', 'decisions', 'decisionLinks',
];

export class HistoryTransferError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HistoryTransferError';
  }
}

function assertNotSymlinkFile(filePath, label) {
  if (typeof filePath !== 'string' || !filePath.trim() || filePath.includes('\0')) {
    throw new HistoryTransferError(`Invalid ${label} path.`);
  }
  const abs = resolve(filePath);
  try {
    const st = lstatSync(abs);
    if (st.isSymbolicLink()) throw new HistoryTransferError(`Refused symlink for ${label}: ${abs}`);
    if (st.isDirectory()) throw new HistoryTransferError(`${label} cannot be a directory: ${abs}`);
  } catch (err) {
    if (err instanceof HistoryTransferError) throw err;
    if (err?.code !== 'ENOENT') throw new HistoryTransferError(`Cannot inspect ${label}: ${err.message}`);
  }
  return abs;
}

function checksumOf(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

/**
 * Exports local project history to a checksummed, versioned JSON file (strictly read-only on the DB).
 */
export function exportHistoryBundle(projectRoot, { home, outFile }) {
  const targetPath = assertNotSymlinkFile(outFile, 'export file');
  const store = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    if (store.dbPath && relative(resolve(store.dbPath), targetPath) === '') {
      throw new HistoryTransferError('Export destination cannot overwrite the active history.sqlite database.');
    }
    const data = store.exportAllRecords();
    for (const r of data.planRevisions ?? []) assertSafePlanText(r.text);
    for (const d of data.decisions ?? []) {
      assertSafePlanText(d.statement);
      if (d.reason) assertSafePlanText(d.reason);
    }
    const bundle = {
      format: BUNDLE_FORMAT,
      formatVersion: BUNDLE_VERSION,
      schemaVersion: HISTORY_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      checksum: checksumOf(data),
      data,
    };
    mkdirSync(dirname(targetPath), { recursive: true });
    const tmp = `${targetPath}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
    writeFileSync(tmp, JSON.stringify(bundle, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(tmp, targetPath);
    return {
      exported: true,
      outFile: targetPath,
      checksum: bundle.checksum,
      counts: {
        events: data.events.length,
        planRevisions: data.planRevisions.length,
        approvals: data.approvals.length,
        sessions: data.sessions.length,
        decisions: data.decisions.length,
        decisionLinks: data.decisionLinks.length,
      },
    };
  } finally {
    store.close();
  }
}

/**
 * Verifies checksum & safety and restores a local history export bundle into the project's SQLite store.
 * Refuses to overwrite an existing non-empty database unless `force: true`.
 */
export function restoreHistoryBundle(projectRoot, { home, inFile, force = false }) {
  const sourcePath = assertNotSymlinkFile(inFile, 'import file');
  if (!existsSync(sourcePath)) {
    throw new HistoryTransferError(`Export bundle does not exist: ${sourcePath}`);
  }
  let bundle;
  try {
    bundle = JSON.parse(readFileSync(sourcePath, 'utf8'));
  } catch (err) {
    throw new HistoryTransferError(`Export bundle is not valid JSON: ${err.message}`);
  }
  if (!bundle || bundle.format !== BUNDLE_FORMAT || bundle.formatVersion !== BUNDLE_VERSION || !bundle.data || typeof bundle.data !== 'object' || typeof bundle.checksum !== 'string') {
    throw new HistoryTransferError('Unsupported or malformed Cairvio history export bundle.');
  }
  for (const key of REQUIRED_DATA_KEYS) {
    if (!Array.isArray(bundle.data[key])) {
      throw new HistoryTransferError(`Export bundle is missing required "${key}" array.`);
    }
  }
  const actualChecksum = checksumOf(bundle.data);
  if (actualChecksum !== bundle.checksum) {
    throw new HistoryTransferError('Export bundle checksum mismatch. File may be tampered or corrupted.');
  }

  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    const counts = store.importAllRecords(bundle.data, { force });
    return { restored: true, inFile: sourcePath, checksum: actualChecksum, counts };
  } catch (err) {
    throw new HistoryTransferError(err.message);
  } finally {
    store.close();
  }
}
