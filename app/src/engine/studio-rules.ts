import type { query as askClaude } from '@anthropic-ai/claude-agent-sdk';
import { followRules, OFFLINE, studioRules } from '../../../src/studio-rules.mjs';
import type { StudioNow, StudioRule } from '../shared/types';
import type { Ask } from './plugins';

// The rules of a studio (src/studio-rules.mjs), for what the window and its agents do.

/** What an agent could put a page on claude.ai with. The documents and pages there come in as connectors of the person's account. */
const PUBLISHERS = ['Artifact', 'ClaudeDesign', 'Projects', 'ShareOnboardingGuide'];
const SAID = `${OFFLINE} Don't publish anything of this project on claude.ai, also not in another way. When the person asks for it, say that the rules of their studio stop it.`;
/** For a program that is started: Claude Code publishes no page then, and gets no connectors from claude.ai. */
export const OFFLINE_ENV = { CLAUDE_CODE_DISABLE_ARTIFACT: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' };

/** Every agent of Claude that this window starts goes through here. */
export const heldToRules = (query: typeof askClaude, offline: () => boolean): typeof askClaude => (p) => {
  if (!offline()) return query(p);
  const o = p.options ?? {}, own = o.systemPrompt;
  const told = own && typeof own === 'object' && !Array.isArray(own) && 'preset' in own ? { systemPrompt: { ...own, append: [own.append, SAID].filter(Boolean).join('\n\n') } } : {};
  return query({ ...p, options: { ...o, ...told, disallowedTools: [...(o.disallowedTools ?? []), ...PUBLISHERS], env: { ...(o.env ?? process.env), ...OFFLINE_ENV } } });
};

const WORD = /^[a-z0-9][a-z0-9.-]{0,63}$/;
export class StudioRules {
  private seen: string;
  /** `changed`: the rules are others now, so agents that are open start again with them. */
  constructor(private home: string, private ask: Ask, private changed: () => void) { this.seen = JSON.stringify(studioRules(this.home)); }
  get offline() { return studioRules(this.home).offline; }
  private notice() {
    const now = JSON.stringify(studioRules(this.home));
    if (now !== this.seen) { this.seen = now; this.changed(); }
  }
  /** Looks in the folder of the studio, and says whether it was there. A drive that is slow or gone holds nobody up. */
  async follow(limit = 2500): Promise<boolean> {
    let slow: NodeJS.Timeout | undefined;
    const looking = followRules(this.home).then((there) => { this.notice(); return there; });
    const there = await Promise.race([looking, new Promise<boolean>((r) => { slow = setTimeout(() => r(false), limit); })]).catch(() => false);
    clearTimeout(slow);
    return there !== false;
  }
  /** Why nothing of this studio goes on claude.ai, as it is now, or it goes on. */
  async mayShare() { await this.follow(); if (this.offline) throw Error(OFFLINE); }
  async now(project: string): Promise<StudioNow> { const there = await this.follow(); return { ...JSON.parse(await this.ask(project, ['studio', '--json'])) as StudioNow, there }; }
  /** The person's own press, for everyone in their studio. */
  async set(project: string, rule: StudioRule) {
    const args = 'offline' in rule ? ['offline', rule.offline === true ? 'on' : 'off'] : 'only' in rule ? ['plugins', rule.only === true ? 'chosen' : 'all'] : [rule.on === true ? 'allow' : 'refuse', String(rule.plugin)];
    if ('plugin' in rule && !WORD.test(args[1]!)) throw Error('There is no plugin with that name.');
    const now = JSON.parse(await this.ask(project, ['studio', ...args, '--json'])) as StudioNow;
    this.seen = JSON.stringify(studioRules(this.home));
    this.changed();
    return now;
  }
}
