import { nextQuestion } from './starting';
import type { Again, Start } from './types';

/** What fits from the person's other projects and still waits for their word, once the questions are answered. The plan is only thought of after it. */
export const toChoose = (s: Start): Again[] => (s.path || nextQuestion(s) || s.again?.settled ? [] : s.again?.found ?? []);
/** What this project builds on. */
export const buildsOn = (s: Start): Again[] => (s.again?.settled ? s.again.found.filter((a) => a.use) : []);
