export const FILE: string;
export function roomy(cores?: number, memory?: number): boolean;
export function atMost<T, R>(most: number, list: T[], work: (one: T) => Promise<R>): Promise<R[]>;
export function abreast<S extends { name: string }, R extends { bad: string[] }>(servers: S[], one: (server: S, most: number, before?: R) => Promise<R>, o: { room?: boolean; file: string; key: string }): Promise<{ results: R[]; note: string; before: R[] }>;
