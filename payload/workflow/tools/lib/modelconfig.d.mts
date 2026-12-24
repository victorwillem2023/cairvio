export const EFFORT_RANK: Record<string, number>;
export const STAGES: Record<string, string>;
/** The same config when it is right; otherwise it throws with the place of the mistake. */
export function validate<T>(config: T): T;
/** The routing of one profile, or of the default one. Never changes the config it gets. */
export function effectiveConfig(config: object, profile?: string): { models: Record<string, object>; assignments: Record<string, string>; overrides: Record<string, string> };
