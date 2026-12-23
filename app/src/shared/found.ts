/** Where ready-made models and surfaces come from. All of KayKit and Poly Haven may be used and changed freely, also in what you sell (CC0). `own`: models the person made, for example in Blender. */
export type From = 'kaykit' | 'polyhaven' | 'own';
export const FROM: From[] = ['own', 'kaykit', 'polyhaven'];
/** A model of Poly Haven is a file with others beside it; the rest are one file each. */
export const modelFile = (from: From) => (from === 'polyhaven' ? 'model.gltf' : 'model.glb');
export const SOURCES: Record<From, { name: string; web?: string }> = {
  own: { name: 'the person’s own models' },
  kaykit: { name: 'KayKit', web: 'https://kaylousberg.itch.io/furniture-bits' },
  polyhaven: { name: 'Poly Haven', web: 'https://polyhaven.com' },
};
/** `size`: width, height and depth in metres; for a surface how many metres one picture covers. A sky has none. */
export interface Found { from: From; name: string; title: string; about: string; size: [number, number, number]; what: 'model' | 'surface' | 'sky' }
