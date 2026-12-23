import qrcode from 'qrcode-generator';

/** White around the code: a camera needs it to find the corners. */
const QUIET = 4;

/** An address as a QR code: "size|path", the dark squares as one SVG path in a drawing of size by size. */
export function qrOf(text: string): string {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const n = code.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!code.isDark(y, x)) continue;
    const from = x;
    while (x + 1 < n && code.isDark(y, x + 1)) x++;
    d += `M${from + QUIET} ${y + QUIET}h${x + 1 - from}v1h${from - x - 1}z`;
  }
  return `${n + QUIET * 2}|${d}`;
}
