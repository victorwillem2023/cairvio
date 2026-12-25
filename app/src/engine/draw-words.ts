import type { Start } from '../shared/types';
import { answerOf, firstOf } from '../shared/starting';
import { ideaOf } from '../shared/scout';

/** What the first screen of a new project is drawn from. */
export const drawWords = (s: Start) => `Draw the first screen of this new app: ${firstOf(s)}. It is used ${{ phone: 'most on a phone', computer: 'most at a computer', both: 'on a phone and at a computer' }[answerOf(s, 'where') as 'phone' | 'computer' | 'both']}.\n\nIn my own words: ${ideaOf(s)}${s.look ? `\n\nWhat I said about the look: ${s.look}` : ''}${s.brief ? `\n\nThe brief, which I could correct:\n- What it is for: ${s.brief.for}\n- What good looks like: ${s.brief.good}\n- What it must not become: ${s.brief.not}` : ''}`;
