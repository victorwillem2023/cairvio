/** Every command Cairvio has. */
declare module '*/commands.mjs' {
  export const COMMANDS: Map<string, { summary: string; usage?: string; status: string }>;
}
/** The parts kept on this computer, to use again in any app. */
declare module '*/plugin-when.mjs' {
  export interface When { says: string; words: string[]; files: string[]; not: string[]; notFiles: string[]; game?: true }
  export function seen(when: When, files?: string[]): string[];
  export function whenOf(manifest: unknown): When | null;
  export function fits(when: When, work: { text: string; about?: string; files?: string[]; game?: boolean }): number;
}

declare module '*/free-tools.mjs' {
  export function freeTools(at: { copyOf: (name: string) => string; oursOf: (name: string) => boolean }, env?: NodeJS.ProcessEnv): unknown[];
}

declare module '*/parts-share.mjs' {
  export function sharePart(home: string, name: string): Promise<{ shared: { name: string; version: string }[]; folder: string; git: boolean }>;
}

declare module '*/studio.mjs' {
  export function setStudio(home: string, folder: string | null): Promise<string | null>;
  export function studioOf(home: string): string | null;
  export function followStudio(home: string): Promise<boolean | null>;
}

declare module '*/studio-rules.mjs' {
  interface Rules { offline: boolean; plugins: Record<string, string> | null }
  export const OFFLINE: string;
  export function studioRules(home: string): Rules;
  export function followRules(home: string): Promise<boolean | null>;
  export function setRules(home: string, change: (now: Rules) => Rules): Rules;
}

declare module '*/parts.mjs' {
  export interface KitPart { name: string; title: string; description: string; version: string; license: string; from: string; files: string[]; needs: string[]; packages: string[]; look: Record<string, string>; picture?: string; kind?: 'script' | 'media' | 'effect' | 'material'; /** Of an effect or a material: the file that is it. */ main?: string; system?: { guide: string; madeFor: string; slots: { title: string; adds: string; example?: string }[] } }
  export interface KeptPart extends KitPart { folder: string; mine?: true; plugin?: string; studio?: true }
  export const isSeen: (kind: unknown) => kind is 'effect' | 'material';
  export function readPart(folder: string): KitPart;
  export function shelfOf(home: string): KeptPart[];
  export function keepPart(home: string, folder: string, seen?: (part: KitPart, copy: string) => void): KitPart;
  export function takePart(home: string, project: string, name: string, to?: string): { dir: string };
  export function guidesIn(project: string): { name: string; guide: string }[];
  export function dropPart(home: string, name: string): void;
  export function takenAt(project: string, dir: string): { dir: string; parts: Record<string, { version: string; files: Record<string, string> }> } | null;
  export function newer(a: string, b: string): boolean;
}
