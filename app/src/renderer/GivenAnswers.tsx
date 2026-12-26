import type { About, Start } from '../shared/types';
import { answerOf, firstOf, gameOf, isSkipped, isTold, questionsOf, QUESTIONS, said, UNSURE } from '../shared/starting';
import { engineOf, notStarted } from '../shared/ways';

/** What is known about a new project so far: what the person answered, what their idea said already, and what wasn't asked. Each can be changed. */
export function GivenAnswers({ s, onAnswer }: { s: Start; onAnswer: (q: About, answer: string | null) => void }) {
  const game = gameOf(s), named = !s.made && engineOf(s), known = !(s.heard?.kind === 'unsure' && !isSkipped(s, 'kind') && !s.answers.kind);
  const what = game ? 'A game' : s.heard?.mixed ? 'An app with parts of a game in it' : 'An app, not a game';
  const guess = (!s.heard || s.heard.kind === 'unsure') && !s.answers.kind;
  const lines = [...questionsOf(s).filter((q) => q.id !== 'kind' && s.answers[q.id] !== undefined), ...QUESTIONS.filter((q) => isSkipped(s, q.id))];
  const wordsFor = (q: About) => {
    if (q === 'first' && s.answers.first === UNSURE) return `Not sure yet, so: ${firstOf(s)}`;
    if ((q === 'who' || q === 'where' || q === 'offline') && isSkipped(s, q)) return `Not asked, so: ${said({ ...s, answers: { [q]: answerOf(s, q) } }, q)}`;
    return said(s, q);
  };
  return (
    <ul className="given">
      {known && <li><span className="soft">What is it?</span><strong>{s.answers.kind === UNSURE ? `Not sure yet, so: ${what}` : what}{guess && <small className="soft"> a guess by your words</small>}</strong>{!s.path && <button className="link" disabled={!!s.doing} onClick={() => onAnswer('kind', game ? 'app' : 'game')}>{game ? 'It isn’t a game' : 'It’s a game'}</button>}</li>}
      {named && notStarted(s) && <li><span className="soft">Made with</span><strong>{notStarted(s)}</strong></li>}
      {lines.map((q) => <li key={q.id}><span className="soft">{q.ask}</span><strong>{wordsFor(q.id)}{isTold(s, q.id) && <small className="soft"> from your idea</small>}</strong>{!s.path && <button className="link" disabled={!!s.doing} aria-label={`Change: ${q.ask}`} onClick={() => onAnswer(q.id, null)}>Change</button>}</li>)}
    </ul>
  );
}
