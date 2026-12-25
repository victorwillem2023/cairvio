/** What the window shows. The engine makes these; the window only draws them. */
export * from './types/core';
export * from './types/studio';
export * from './types/session';
import type { WorkApi } from './types/api-work';
import type { SessionApi } from './types/api-session';
export type { WorkApi, SessionApi };
export interface Api extends WorkApi, SessionApi {}
