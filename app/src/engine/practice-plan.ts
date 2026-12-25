import { readFileSync } from 'node:fs';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { isPlanFirst } from './pointed';

type Talk = (words: string) => AsyncGenerator<SDKMessage>;
type Use = (name: string, input: Record<string, unknown>, out?: string) => AsyncGenerator<SDKMessage>;

/** The made-up agent when the person wants to see the plan first, or wants something in it differently. */
export const aboutPlan = (text: string) => isPlanFirst(text) || /noted-\d+\.json/.test(text);
export async function* planTurn(text: string, use: Use, talk: Talk) {
  const file = /^- (.+noted-\d+\.json)$/m.exec(text)?.[1], points = ['The best one stays on top.', 'On a phone you scroll to the last two.', 'Outside a city you keep three.'];
  if (!file) yield* use('Read', { file_path: 'src/routes/options.ts' });
  const noted = file ? JSON.parse(readFileSync(file, 'utf8')) as { points?: { inThePlan: string; iWant: string }[]; also?: string } : {};
  if (file) yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
  const now = [...points.map((p) => noted.points?.find((n) => n.inThePlan === p)?.iWant ?? p), ...(noted.also ? [noted.also] : [])];
  yield* talk(`**Five routes in a city.** Today you always get three. I’d show five in a city${file ? ', with your changes in it' : ''}.\n\n${now.map((p) => `- ${p}`).join('\n')}\n\nNeeded from you: a yes to this plan.`);
}
