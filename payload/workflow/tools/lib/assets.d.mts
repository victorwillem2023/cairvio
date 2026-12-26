type Limits = { picture?: number | false; sky?: number | false; triangles?: number | false; sound?: number | false; megabytes?: number | false };
export const LIMITS: { picture: number; sky: number; triangles: number; sound: number; megabytes: number };
export function pixels(file: string): number[] | null;
export function triangles(file: string): number | null;
export function insideOf(file: string): string;
export function tooBig(paths: string[], o?: { limits?: Limits; inLfs?: (path: string) => boolean }): { big: string[]; unmeasured: string[] };
export function assetsStep(o: { limits?: Limits | null; git: (...a: string[]) => string; gitOk: (...a: string[]) => string | null; base: string; advise: (line: string) => void }): false | [string, () => { ok: boolean; note?: string }];
