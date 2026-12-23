/** What can be taken over from a picture or a sound that someone shows, for each kind of thing they point at. */
export const TAKES = {
  scene: ['Colour', 'Material', 'Pattern and size', 'Shape'],
  sprite: ['Colours', 'Outline and shading', 'Pixel size', 'Shape', 'How it moves'],
  page: ['Colours', 'Shapes and space', 'Kind of letters', 'Mood'],
  sound: ['Mood', 'Tempo', 'Instruments', 'How it grows'],
  picture: ['Colours', 'Way of drawing', 'Mood'],
  video: ['Colours', 'Way of drawing', 'Mood', 'Tempo'],
} as const;

/** The colours a picture has most of, as #rrggbb with the largest first. `pixels`: red, green, blue and how solid, one after the other. */
export function coloursOf(pixels: ArrayLike<number>, most = 5): string[] {
  const bins = new Map<number, [n: number, r: number, g: number, b: number]>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3]! < 128) continue;
    const [r, g, b] = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!], key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5), x = bins.get(key) ?? [0, 0, 0, 0];
    bins.set(key, [x[0] + 1, x[1] + r, x[2] + g, x[3] + b]);
  }
  const groups: { n: number; c: number[] }[] = [];
  for (const [n, ...sum] of [...bins.values()].sort((a, b) => b[0] - a[0])) {
    const c = sum.map((v) => v / n), near = groups.find((g) => Math.hypot(...g.c.map((v, i) => v - c[i]!)) < 40);
    if (near) { near.c = near.c.map((v, i) => (v * near.n + c[i]! * n) / (near.n + n)); near.n += n; } else groups.push({ n, c });
  }
  return groups.sort((a, b) => b.n - a.n).slice(0, most).map((g) => `#${g.c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`);
}
