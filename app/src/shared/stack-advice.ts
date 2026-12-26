import { answerOf, gameOf, keepsNothing, type IdeaNow } from './starting';
import { buildExpoAdvice, buildGameAdvice, buildPluginAdvice, buildPythonAdvice, buildWebAdvice, type AdviceId, type PhoneSwitch, type StackAdvice, type StackAlternative, type StackChoiceRow, type StackOption } from './stack-profiles';
import type { MadeHow, StackPick, Start, StartTool } from './types';
import { madeWith } from './ways';

export type { AdviceId, PhoneSwitch, StackAdvice, StackAlternative, StackChoiceRow, StackOption };

/** Code stacks the owner can pick directly without installing a separate game engine or plugin. */
export const STACK_PICKS = ['web', 'expo', 'python'] as const;
export const isStackPick = (v: unknown): v is StackPick => (STACK_PICKS as readonly unknown[]).includes(v);

export type StackInput = IdeaNow & Pick<Start, 'made'>;

const PYTHON_EXPLICIT = /\b(?:in|with|using)\s+python\b|\bpython\s+(?:script|tool|bot|cli|notebook|pipeline|automation|service|utility)\b/i;
const PYTHON_DOMAIN = /\b(?:jupyter(?:\s+notebook)?|(?:data|python)\s+notebook|pandas|numpy|pytorch|tensorflow|scikit-?learn|data\s+(?:analysis|pipeline|cleaning|science|processing)|csv\s+(?:cleaner|parser|processor|script)|web\s+scraper|scrape\s+(?:pages|sites|data)|cli\s+(?:tool|script)|command[- ]line\s+(?:tool|script)|automation\s+script|batch\s+script|machine\s+learning|train(?:ing)?\s+(?:a\s+)?model)\b/i;
const WEB_OR_MOBILE = /\b(?:website|web\s+app|phone\s+app|mobile\s+app|browser|dashboard|shop|store|ios\s+app|android\s+app)\b/i;
const PHONE_WORDS = /\b(?:on\s+(?:my|a|the)\s+phone|phone\s+app|mobile\s+app|iphone|android)\b/i;
const EXPO_EXPLICIT = /\b(?:in|with|using)\s+(?:expo|react\s+native)\b|\b(?:app\s+store|play\s+store|native\s+(?:phone|mobile)\s+app)\b/i;
const PUBLIC_WORDS = /\b(?:anyone\s+(?:can|who)\s+sign|user\s+accounts?|sign\s+up|public\s+(?:site|website|app)|marketplace|community|customers?)\b/i;

/** True when the idea clearly asks for Python, data scripts, notebooks, or command-line automation. */
export const isPythonIdea = (words: string): boolean => PYTHON_EXPLICIT.test(words) || (PYTHON_DOMAIN.test(words) && !WEB_OR_MOBILE.test(words));

/** True when the idea explicitly asks for Expo / React Native or an app-store native phone app. */
export const isExpoIdea = (words: string): boolean => EXPO_EXPLICIT.test(words);

const answered = (s: StackInput, q: 'who' | 'where' | 'offline'): string | undefined => {
  const a = s.answers?.[q];
  if (a !== undefined) return answerOf({ ...s, answers: s.answers ?? {} } as Start, q);
  return s.heard?.told?.[q];
};

const isPhoneFocus = (s: StackInput): boolean => answered(s, 'where') === 'phone' || (answered(s, 'where') === undefined && PHONE_WORDS.test(s.words));

const needsServer = (s: StackInput): 'public' | 'shared' | 'sync' | false => {
  const who = answered(s, 'who'), where = answered(s, 'where'), keeps = !keepsNothing(s);
  if (who === 'anyone' || (!who && PUBLIC_WORDS.test(s.words))) return 'public';
  if (!keeps) return false;
  if (who === 'house') return 'shared';
  if (who === 'me' && where === 'both') return 'sync';
  return false;
};

/** What Cairvio would pick automatically, ignoring any manual stack override. */
export function defaultStackOf(s: StackInput): AdviceId {
  const { made: _ignored, ...raw } = s;
  const mw = madeWith(raw);
  if (mw === 'godot') return 'godot';
  if (gameOf(raw)) return 'game-code';
  if (PYTHON_EXPLICIT.test(s.words) || (isPythonIdea(s.words) && !isPhoneFocus(s))) return 'python';
  if (isExpoIdea(s.words)) return 'expo';
  return 'web';
}

/** The active stack for this project: explicit user pick first, else Cairvio's automatic choice. */
export function stackOf(s: StackInput): AdviceId {
  const mw = madeWith(s);
  if (mw === 'plugin') return 'plugin';
  if (mw === 'godot') return 'godot';
  if (gameOf(s)) return 'game-code';
  if (s.made?.stack) return s.made.stack;
  return defaultStackOf(s);
}

/** What `cairvio new --lang` should receive. Null when a starter plugin scaffolds the project. */
export function cliLangOf(s: StackInput): 'typescript' | 'python' | 'godot' | null {
  const id = stackOf(s);
  return id === 'plugin' ? null : id === 'godot' ? 'godot' : id === 'python' ? 'python' : 'typescript';
}

/** Recommends a plain-English stack from the owner's product answers, with why, alternatives, and override options. */
export function recommendStack(s: StackInput, starts: StartTool[] = []): StackAdvice {
  const id = stackOf(s), def = defaultStackOf(s);
  const overridden = id !== def;
  if (id === 'plugin' && s.made?.start) return buildPluginAdvice(s.made.start, starts);
  if (id === 'godot' || id === 'game-code') return buildGameAdvice(id, overridden, starts);
  if (id === 'python') return buildPythonAdvice(overridden, starts);
  const server = needsServer(s), offline = answered(s, 'offline') === 'yes';
  if (id === 'expo') return buildExpoAdvice(server, offline, overridden, starts);
  return buildWebAdvice({ phone: isPhoneFocus(s), where: answered(s, 'where'), server, offline, keeps: !keepsNothing(s), overridden }, starts);
}

/** What `MadeHow` represents switching an app to a built-in code stack. */
export const madeForStack = (stack: StackPick): MadeHow => ({ with: 'code', add: [], stack });

/** Plain phrase describing what the project is built with, for big-choice weighing and docs. */
export const madeAsOf = (s: StackInput): string => recommendStack(s).madeAs;

/** Plain guidance passed to first-card and quick-build prompts so the agent builds with the chosen stack. */
export const agentStackHint = (s: StackInput): string => recommendStack(s).agentHint;
