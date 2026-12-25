/** Another file of the game that this one names. */
export class FileRef { constructor(readonly to: string) {} }
export type Plain = Record<string, unknown>;
export const plain = (v: unknown): v is Plain => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof FileRef);
