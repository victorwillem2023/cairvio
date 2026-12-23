import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk';

/** After this long without anything happening, what still runs for a session goes to sleep. */
const IDLE = 10 * 60_000;
/** So many agents may wait awake for the next words. With more, those that waited longest go first. */
const AWAKE = 3;
/** One that only just finished stays: the next words often come right away. */
const JUST = 60_000;

export interface Idle { id: string; /** When something last happened in it. */ since: number }

/** Which of the agents that have nothing to do go to sleep now. */
export function toRest(idle: Idle[], now: number): string[] {
  const newest = [...idle].sort((a, b) => b.since - a.since);
  return newest.filter((s, i) => now - s.since >= (i < AWAKE ? IDLE : JUST)).map((s) => s.id);
}

/**
 * A command that only runs the project's app, and that Cairvio can run again just so. `at`: the folder it goes to first. Anything around it,
 * such as a setting or a second command, would be lost, so that counts as other work.
 */
export function serves(command: string): { at?: string } | null {
  const m = /^\s*(?:cd\s+(?:"([^"]+)"|'([^']+)'|([^\s"'&;|]+))\s*(?:&&|;)\s*)?npm run dev\s*$/.exec(command), at = m && (m[1] ?? m[2] ?? m[3]);
  return m && (at ? { at } : {});
}

type Updates = NonNullable<Parameters<CanUseTool>[2]['suggestions']>;
/** What the person said yes to for the whole session. The agent's program forgets it when it ends, so the next one gets it again. */
export class Agreed {
  private readonly rules = new Set<string>();
  private readonly folders = new Set<string>();
  private readonly said = new Set<string>();
  private edits = false;
  /** What is meant for longer, the program writes in a file itself. */
  add(updates: Updates) {
    for (const u of updates) {
      if (u.destination !== 'session') continue;
      if (u.type === 'addRules' && u.behavior === 'allow') { this.said.add(JSON.stringify(u)); for (const r of u.rules) this.rules.add(r.ruleContent === undefined ? r.toolName : `${r.toolName}(${r.ruleContent.replace(/[\\()]/g, '\\$&')})`); }
      else if (u.type === 'addDirectories') for (const d of u.directories) this.folders.add(d);
      else if (u.type === 'setMode' && u.mode === 'acceptEdits') this.edits = true;
    }
  }
  /** The person chose anew whether it asks before each step. */
  asksAgain() { this.edits = false; this.said.clear(); }
  get mode() { return this.edits ? 'acceptEdits' as const : 'default' as const; }
  get dirs(): string[] { return [...this.folders]; }
  get settings() { return this.rules.size ? { settings: { permissions: { allow: [...this.rules] } } } : {}; }
  /** Whether the person said yes to these very rules before; only a rule names what it is about, and other agents send something else along. A new program asks again for a folder it guards, such as .claude, also with the rule in its settings. */
  covers(updates: Updates) { return updates.length > 0 && updates.every((u) => u.destination === 'session' && this.said.has(JSON.stringify(u))); }
}

/** Whether Claude wrote alarms down for this folder: those it doesn't count among the alarms of its session. */
export function alarmsIn(folder: string): boolean {
  let text: string;
  try { text = readFileSync(join(folder, '.claude', 'scheduled_tasks.json'), 'utf8'); } catch { return false; }
  // one that can't be read may hold an alarm
  try { const { tasks } = JSON.parse(text) as { tasks?: unknown }; return !Array.isArray(tasks) || tasks.length > 0; } catch { return true; }
}

/** Apps that nobody looks at and no agent works on. */
export class Unwatched {
  private readonly from = new Map<string, number>();
  private readonly asleep = new Set<string>();
  constructor(private readonly patience = IDLE) {}

  /** `runs`: the apps that run now, and whether someone needs each. The ones that go to sleep now. */
  look(runs: { id: string; needed: boolean }[], now: number): string[] {
    for (const id of [...this.from.keys()]) if (!runs.some((r) => r.id === id && !r.needed)) this.from.delete(id);
    const gone: string[] = [];
    for (const { id, needed } of runs) {
      if (needed) continue;
      const from = this.from.get(id) ?? now;
      this.from.set(id, from);
      if (now - from >= this.patience) { this.from.delete(id); this.asleep.add(id); gone.push(id); }
    }
    return gone;
  }
  /** Whether it was put to sleep, asked once: after that it is awake again. */
  wakes(id: string): boolean { return this.asleep.delete(id); }
}
