export const ARTIFACT: string;
export const FOLLOWS: RegExp;
export function codeMark(raw: string): string;
export function testMark(raw: string): string;
export function proofFiles(commonDir: string, topic: string): { folder: string; page: string; about: string };
export const PICTURES: [open: string, close: string];
export function withoutPictures(page: string): string;
export function shareProof(o: {
  topic: string; url: string; base: string; head: string;
  git: (...args: string[]) => string;
  gh: (args: string[], input?: string, options?: { timeout?: number }) => { status: number | null; stdout: string; stderr: string; error?: Error };
}): string;
