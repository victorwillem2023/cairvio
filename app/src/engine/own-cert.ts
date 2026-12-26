import { X509Certificate } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { generate } from 'selfsigned';

export interface Cert { key: string; cert: string }
const DAY = 86_400_000;
/** An iPhone takes none that is good for longer than 825 days. */
const DAYS = 390;

const stillGood = ({ cert }: Cert, address: string) => { const c = new X509Certificate(cert); return Boolean(c.checkIP(address)) && Date.parse(c.validTo) - Date.now() > 7 * DAY; };

/**
 * A certificate this computer makes for itself, for its address at home. No authority can vouch for such an address, so the phone warns
 * once. It is kept, so the phone sees the same one next time.
 */
export async function ownCert(file: string, address: string): Promise<Cert> {
  try { const was = JSON.parse(await readFile(file, 'utf8')) as Cert; if (stillGood(was, address)) return was; } catch { /* none yet, or one that can't be read */ }
  const { private: key, cert } = await generate([{ name: 'commonName', value: 'Cairvio on your own computer' }], {
    keyType: 'ec', curve: 'P-256', algorithm: 'sha256', notBeforeDate: new Date(Date.now() - DAY), notAfterDate: new Date(Date.now() + DAYS * DAY),
    extensions: [{ name: 'basicConstraints', cA: false, critical: true }, { name: 'keyUsage', digitalSignature: true, critical: true }, { name: 'extKeyUsage', serverAuth: true }, { name: 'subjectAltName', altNames: [{ type: 7, ip: address }] }],
  });
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ key, cert }), { mode: 0o600 });
  return { key, cert };
}
