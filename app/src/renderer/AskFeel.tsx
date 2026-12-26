import { feelsFor, MOST_KINDS, MOST_WORDS } from '../shared/feel';
import { gameOf } from '../shared/starting';
import type { Feel, Start } from '../shared/types';
import { FeelFace } from './FeelFaces';
import { Icon } from './Icon';
import { ShowLikes } from './ShowLikes';
import './feel.css';

/** Asks what sort of design they want, before anything is drawn. `drawn`: there are looks already, and three others come in their place. */
export function AskFeel({ s, draft: { kinds, words = '' }, onDraft, drawn, onAnswer, onBack, onBoard }: { s: Start; /** What they filled in so far. The page keeps it, so it is still there when something else was asked in between. */ draft: Feel; onDraft: (f: Feel) => void; drawn: boolean; onAnswer: (f: Feel) => void; /** To the board, to find out with the three. */ onBoard: () => void; onBack?: () => void }) {
  const game = gameOf(s), all = feelsFor(s), shown = kinds.filter((id) => all.some((k) => k.id === id)), any = shown.length > 0 || words.trim() !== '';
  const flip = (id: string) => onDraft({ words, kinds: shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id].slice(-MOST_KINDS) });
  const go = () => { if (any) onAnswer({ kinds: shown, ...(words.trim() ? { words: words.trim() } : {}) }); };
  return (
    <div className="ask tall feel">
      <div className="words"><strong>{game ? 'What should the world of your game feel like?' : 'What sort of design do you want?'}</strong><span className="soft">Choose one, or two to mix. These are small sketches, not your {game ? 'game' : 'app'}.</span></div>
      <div className="feel-kinds" role="group" aria-label="Sorts of design">{all.map((k) => (
        <button key={k.id} type="button" aria-pressed={shown.includes(k.id)} title={k.means} onClick={() => flip(k.id)}><FeelFace kind={k.id} /><span>{k.name}</span></button>
      ))}</div>
      <label className="feel-words"><span className="soft">In your own words</span><input value={words} maxLength={MOST_WORDS} placeholder={game ? 'A foggy harbour town, a bit sad' : 'Epic and minimalist'} onChange={(e) => onDraft({ kinds: shown, words: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} /></label>
      <div className="feel-board"><span className="soft">Not sure yet, or want to think it through?</span><button type="button" className="button aside" onClick={onBoard}><Icon name="light" size={14} />Brainstorm about it on a board</button></div>
      <ShowLikes start={s.id} drawn={drawn} />
      <div className="choices">{onBack && <button type="button" className="button quiet" onClick={onBack}>Keep it as it was</button>}<button type="button" className="button quiet" onClick={() => onAnswer({ kinds: [] })}>Surprise me</button><button type="button" className="button main" disabled={!any} onClick={go}>{drawn ? 'Draw three others like this' : 'This is what I want'}</button></div>
    </div>
  );
}
