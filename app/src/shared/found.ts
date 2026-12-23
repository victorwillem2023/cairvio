/** Where ready-made models and surfaces come from. All of it may be used and changed freely, also in what you sell (CC0). */
export type From = 'kaykit' | 'polyhaven';
export const SOURCES: Record<From, { name: string; web: string }> = {
  kaykit: { name: 'KayKit', web: 'https://kaylousberg.itch.io/furniture-bits' },
  polyhaven: { name: 'Poly Haven', web: 'https://polyhaven.com' },
};
/** `size`: width, height and depth in metres; for a surface how many metres one picture covers. */
export interface Found { from: From; name: string; title: string; about: string; size: [number, number, number]; what: 'model' | 'surface' }
