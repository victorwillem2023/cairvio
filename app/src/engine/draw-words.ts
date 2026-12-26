import type { Start } from '../shared/types';
import { answerOf, firstOf, questionsOf, said, UNSURE } from '../shared/starting';
import { ideaOf } from '../shared/scout';
import { feelMeans, LOOK_IS } from '../shared/feel';

/** What the first screen of a new project is drawn from. How it should look comes last, apart from the rest: it leads. */
export const drawWords = (s: Start) => {
  const look = [feelMeans(s.feel), s.look].filter(Boolean).join('\n');
  const own = questionsOf(s).filter((q) => q.id.startsWith('own:') && s.answers[q.id] !== undefined && s.answers[q.id] !== UNSURE).map((q) => `- ${q.ask} ${said(s, q.id)}`).join('\n');
  return `Draw the first screen of this new app: ${firstOf(s)}. It is used ${{ phone: 'most on a phone', computer: 'most at a computer', both: 'on a phone and at a computer' }[answerOf(s, 'where') as 'phone' | 'computer' | 'both']}.\n\nIn my own words: ${ideaOf(s)}${own ? `\n\nWhat I answered about it:\n${own}` : ''}${s.brief ? `\n\nThe brief, which I could correct:\n- What it is for: ${s.brief.for}\n- What good looks like: ${s.brief.good}\n- What it must not become: ${s.brief.not}` : ''}${look ? `${LOOK_IS}${look}` : ''}`;
};
