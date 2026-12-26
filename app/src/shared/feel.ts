import type { Feel, Start } from './types';
import { gameOf, type IdeaNow } from './starting';

/** A sort of design to choose, before anything is drawn. */
export interface FeelKind { id: string; name: string; /** How it is said to who draws. */ means: string }

export const APP_FEELS: FeelKind[] = [
  { id: 'calm', name: 'Calm and minimal', means: 'much empty space, few colours, one thing at a time, letters that do the work' },
  { id: 'sharp', name: 'Sharp and businesslike', means: 'precise and dense, many facts at a glance, thin lines, one signal colour' },
  { id: 'dramatic', name: 'Dark and dramatic', means: 'dark, with strong contrast and light in one place, a large gesture' },
  { id: 'warm', name: 'Warm and friendly', means: 'soft shapes, warm colours, a personal tone' },
  { id: 'playful', name: 'Bright and playful', means: 'clear strong colours, bold shapes, things that move when you touch them' },
  { id: 'classic', name: 'Classic, like a magazine', means: 'large letters with serifs, quiet paper colours, columns, fine typography' },
];
export const GAME_FEELS: FeelKind[] = [
  { id: 'cosy', name: 'Cosy and warm', means: 'low golden light, rounded shapes, a place you want to stay' },
  { id: 'epic', name: 'Large and epic', means: 'a wide world with far views, small people in it, strong light and weather' },
  { id: 'tense', name: 'Dark and tense', means: 'little light, hard shadows, few colours, things you only half see' },
  { id: 'bold', name: 'Bright cartoon', means: 'thick simple shapes, clear happy colours, exaggerated characters' },
  { id: 'real', name: 'Realistic', means: 'real materials and light, as in a photo' },
  { id: 'pixel', name: 'Pixel art', means: 'made of clear pixels, a small set of colours' },
];
export const MOST_KINDS = 2, MOST_WORDS = 600, MOST_IDEAS = 14;
/** An app with parts of a game in it can look like either. */
export const feelsFor = (s: IdeaNow) => (gameOf(s) ? GAME_FEELS : s.heard?.mixed ? [...APP_FEELS, ...GAME_FEELS] : APP_FEELS);

/** Only what can be in it, whoever sends it. */
export function readFeel(s: IdeaNow, f: Feel): Feel {
  const known = feelsFor(s), words = String(f.words ?? '').trim().slice(0, MOST_WORDS);
  const ideas = (Array.isArray(f.ideas) ? f.ideas : []).flatMap((x) => { const t = String(x).trim().slice(0, 400); return t ? [t] : []; }).slice(0, MOST_IDEAS);
  return { kinds: known.filter((k) => Array.isArray(f.kinds) && f.kinds.includes(k.id)).slice(0, MOST_KINDS).map((k) => k.id), ...(words ? { words } : {}), ...(ideas.length ? { ideas } : {}) };
}
/** The same, or why it can't change now. Nothing: it is asked again. */
export function feelFor(s: Start, f: Feel | null): Feel | undefined {
  if (s.doing) throw Error('It is still busy. Send this again in a moment.');
  if (s.taste) throw Error('The look is chosen already. Say in a session what should be different.');
  if (!f && s.path) throw Error('The looks are drawn from this already.');
  return f ? readFeel(s, f) : undefined;
}
/** What they said about the looks before belonged to the design they had in mind then. */
export function withFeel({ look: _look, feel: _feel, ...rest }: Start, feel: Feel | undefined): Start { return feel ? { ...rest, feel } : rest; }
/** Drops design kinds that no longer fit after switching between game and app; asks again if nothing of their choice remains. */
export function fitFeel(s: Start): Start {
  if (!s.feel?.kinds.length) return s;
  const next = readFeel(s, s.feel);
  if (next.kinds.length === s.feel.kinds.length) return s;
  const { feel: _feel, ...rest } = s;
  return next.kinds.length || next.words || next.ideas ? { ...rest, feel: next } : rest;
}
const kindsIn = (f?: Feel) => [...APP_FEELS, ...GAME_FEELS].filter((k) => f?.kinds.includes(k.id));
/** For the person: what they chose, in one line. */
export const feelSaid = (f: Feel) => [kindsIn(f).map((k) => k.name).join(' + '), f.words && `“${f.words}”`, f.ideas && 'What you kept on the board'].filter(Boolean).join(', ') || 'Surprise me';
/** They thought it through with others first, so one design comes out of it instead of three to choose from. */
export const ON_BOARD = 'I thought this through on a board with others, and this is what I keep. It belongs together in one design:';
/** For who draws. */
export const feelMeans = (f?: Feel) => [...kindsIn(f).map((k) => `${k.name}: ${k.means}.`), ...(f?.words ? [f.words] : []), ...(f?.ideas ? [ON_BOARD, ...f.ideas.map((i) => `- ${i}`)] : [])].join('\n');

/** What stands between what the app is and how it should look, so who draws gets them apart. */
export const LOOK_IS = '\n\nHow I want it to look:\n';
export const lookApart = (words: string): { app: string; look: string } => { const at = words.indexOf(LOOK_IS); return at < 0 ? { app: words, look: '' } : { app: words.slice(0, at), look: words.slice(at + LOOK_IS.length).trim() }; };
