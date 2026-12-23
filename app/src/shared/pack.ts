/** Bytes survive the way between the live copy's page and its program: JSON alone would turn them into a list of numbers. */
export const pack = (value: unknown) => JSON.stringify(value, (_k, v: unknown) => (v instanceof Uint8Array ? { $bytes: toText(v) } : v));
export const unpack = (text: string): unknown => JSON.parse(text, (_k, v: unknown) => (v && typeof v === 'object' && '$bytes' in v && typeof v.$bytes === 'string' ? Uint8Array.from(atob(v.$bytes), (c) => c.charCodeAt(0)) : v));
function toText(bytes: Uint8Array) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
