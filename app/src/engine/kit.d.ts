/** Every command Cairvio has. */
declare module '*/commands.mjs' {
  export const COMMANDS: Map<string, { summary: string; usage?: string; status: string }>;
}
/** The parts kept on this computer, to use again in any app. */
declare module '*/parts.mjs' {
  export interface KitPart { name: string; title: string; description: string; version: string; license: string; from: string; files: string[]; needs: string[]; packages: string[]; look: Record<string, string>; picture?: string; kind?: 'script' | 'media'; system?: { guide: string; madeFor: string; slots: { title: string; adds: string; example?: string }[] } }
  export interface KeptPart extends KitPart { folder: string; mine?: true; plugin?: string }
  export function readPart(folder: string): KitPart;
  export function shelfOf(home: string): KeptPart[];
  export function keepPart(home: string, folder: string, seen?: (part: KitPart, copy: string) => void): KitPart;
  export function takePart(home: string, project: string, name: string, to?: string): { dir: string };
  export function guidesIn(project: string): { name: string; guide: string }[];
  export function dropPart(home: string, name: string): void;
  export function takenAt(project: string, dir: string): { dir: string; parts: Record<string, { version: string; files: Record<string, string> }> } | null;
  export function newer(a: string, b: string): boolean;
}
