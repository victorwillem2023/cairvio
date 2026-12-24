/** What another person wrote about a pull request. */
export interface PullRemark { by: string; text: string; where?: string }
/**
 * A pull request, as GitHub said it last. `new`: not asked yet; `behind`: main has newer work that has to come in; `waits`: for another person's approval;
 * `held`: by a rule there. `links`: where each failed check says why. `lost`: why it couldn't be read the last time.
 */
export interface Pull {
  url: string; number?: number; title?: string; state: 'new' | 'busy' | 'failed' | 'asks' | 'behind' | 'waits' | 'draft' | 'held' | 'ready' | 'merged' | 'closed';
  checks?: { of: number; done: number; failed?: string[]; links?: string[]; /** All of them, so none said anything. */ skipped?: boolean };
  /** The project has checks for GitHub, and none of them is there. */ unchecked?: boolean;
  asks?: string[]; approved?: string[]; remarks?: PullRemark[]; lost?: string; read?: number;
}
/** How finished work gets on main. `approval`: someone else looks at it first. */
export interface WorkWay { by: 'main' | 'pr'; approval: boolean }
