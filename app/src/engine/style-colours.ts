// Colours are mixed in OKLab, where halfway between two colours also looks halfway.
export type Lab = [light: number, a: number, b: number];
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const hexOf = (rgb: number[]) => `#${rgb.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`;
const line = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const back = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055);
export function toLab(hex: string): Lab {
  const [r, g, b] = rgbOf(hex).map(line) as Lab;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function fromLab([L, a, b]: Lab): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return hexOf([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(back));
}
export const towards = (a: Lab, b: Lab, t: number): Lab => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shine = (hex: string) => { const [r, g, b] = rgbOf(hex).map(line) as Lab; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How far two colours are apart for the eye, from 1 to 21. Text needs 4.5. */
export const contrast = (a: string, b: string) => { const x = shine(a), y = shine(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Moves a colour lighter or darker, away from what it stands on, until it can be read there. */
export function readable(hex: string, grounds: string[], least: number): string {
  const worst = (x: string) => Math.min(...grounds.map((g) => contrast(x, g)));
  if (!grounds.length || worst(hex) >= least) return hex;
  const [L, a, b] = toLab(hex), up = grounds.reduce((s, g) => s + shine(g), 0) / grounds.length < 0.18;
  for (let i = 1; i <= 40; i++) {
    const k = i / 40, x = fromLab([up ? L + (1 - L) * k : L * (1 - k), a * (1 - k), b * (1 - k)]);
    if (worst(x) >= least) return x;
  }
  return up ? '#ffffff' : '#000000';
}
