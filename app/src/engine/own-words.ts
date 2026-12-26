/** How a person answered an open plan, as far as a script (or a small reading) can tell. */
export type PlanReply = 'yes' | 'change' | 'question' | 'no' | 'unsure';

const EMOJI_YES = /^(?:(?:👍|✅|👌)[\u{1F3FB}-\u{1F3FF}\uFE0F]?\s*)+$/u;
const STRIP_EMOJI = /(?:👍|✅|👌)[\u{1F3FB}-\u{1F3FF}\uFE0F]?/gu;
/** Trailing off or hesitation ("yes...", "yes. . .", "ok…") is never a plain yes. */
export const ELLIPSIS = /\.{2,}|\.\s+\.|…/;
/** Starts with a plain yes or ok word, before an optional choice tail. */
export const YES_LEAD = /^(?:y|yes|yep|yup|yeah|ja|ok|okay|oke|sure|prima)\b[\s,.:;–—-]*/;

const CLAUSE_SPLIT = /(?:[.,;:!—–\n]+|\s+-\s+)/;
const MODAL_VERBS = /\b(?:(?:begin|start|doe|bouw|ga|voer|zet|pak)(?:\s+(?:het|dit|dat|'m|m|ze))?|kom|maak\s+(?:het|dit|dat))\s+maar\b/g;
const MODAL_PARTICLE = /^(?:door|verder|uit|op|aan\s+de\s+slag)\b/;

const QUESTION_WORD = /\b(?:(?:great|good|quick|one|small|stupid|dumb|silly)\s+question|(?:goede|korte|kleine)\s+vraag|een\s+vraag|vraagje)\b/;
const LEAD_WORDS = String.raw`yes|yep|yup|yeah|ja|ok|okay|oke|sure|fine|great|good|nice|cool|prima|top|mooi|klopt|sounds?\s+(?:good|great)|looks?\s+(?:good|great)|klinkt\s+(?:goed|prima|top)|goed\s+plan|hmm+|uhm+|oh|well|nou|wait|wacht`;
const LEAD_NOISE = new RegExp(`^(?:(?:${LEAD_WORDS}|but|maar|and|en)\\s+)+`);
const LEAD_YES = new RegExp(`^(?:(?:${LEAD_WORDS})\\s+)+`);
const ASK_END = /^(?:and\s+(?:then|now)|en\s+(?:dan|nu))$/;
const ASK_EN = /^(?:why\b|how\s+(?:long|much|many|fast|slow|big|small|far|often|do|does|did|is|are|was|were|can|could|would|will|should|about|come)\b|(?:what|where|when|who)'s\b|(?:what|where|when|which|who)\s+(?:is|are|was|were|do|does|did|would|will|can|could|should|about|if|happens|makes|one|ones|way|kind|file|files|colou?r|part|parts|uses|sees)\b|(?:do|are|were|have)\s+(?:you|we|they|there|these|those|the|my|our)\b|(?:is|was|does|did|can|could|will|would|should|shall|may|has)\s+(?:it|this|that|there|they|we|you|the|my|our|anyone|anything)\b|(?:tell\s+me|explain)\s+(?:why|how|what|where|when|which|if|whether|step|the|this|that)\b)/;
const ASK_NL = /^(?:waarom\b|hoezo\b|hoeveel\b|hoe\s+(?:lang|veel|snel|traag|groot|klein|werkt|gaat|zit|zo|komt|kan|kun|moet|zal|zou|is|zijn|doet|doe|bedoel|werk|tijd|duurt)\b|wat\s+(?:is|zijn|was|waren|doet|doe|gebeurt|betekent|kost|voor|als|bedoel|kan|kun|moet|zal|zou|vind|denk)\b|waar\s+(?:is|zijn|was|waren|komt|staat|blijft|gaat|kan|kun|moet|wordt|worden)\b|wanneer\s+(?:is|zijn|was|komt|gaat|kan|moet|wordt|worden)\b|welke?\b|wie\s+(?:is|zijn|kan|mag|ziet|gebruikt)\b|(?:is|zijn|kan|kun|moet|mag|zal|zou|gaat|wordt|werkt|heeft|heb|doet|klopt|blijft|kost)\s+(?:het|dit|dat|er|de|een|mijn|ons|onze|jij|je|hij|ze|we)\b)/;

const NO_ANYWHERE = /\b(?:wait|wacht|wachten|hold\s+(?:on|off)|hang\s+on|not\s+(?:yet|now)|nog\s+niet|nu\s+niet|niet\s+nu|don'?t|do\s+not|never\s?mind|cancel|annuleer|annuleren|abort|afbreken|stop|stoppen|laat\s+maar|toch\s+(?:maar\s+)?niet|liever\s+niet|niet\s+doen|doe\s+(?:(?:het|dit|dat)\s+)?(?:maar\s+)?niet|hoeft\s+niet|niet\s+akkoord)\b/;
const NO_CLAUSE = /^(?:no(?!\s+(?:problem|worries)\b)|nope|nah|nee|neen|never|leave\s+it|drop\s+it|forget\s+it|skip\s+it|scratch\s+that|not\s+(?:this|that|right\s+now)|disagree|i\s+disagree|reject|decline|ik\s+wil\s+(?:dit|dat)\s+niet)\b/;

const CHANGE_WORD = /\b(?:but|maar|except|behalve|however|echter|though|although|unless|tenzij|if|as\s+long\s+as|provided(?:\s+that)?|after|once|als|mits|zodra|nadat|zolang|instead|in\s+plaats\s+van|rather|liever|liefst|besides|without|zonder|minus|only|alleen|before|voordat|until|till|anders|not\s+(?:the|a|an|my|our|this|that|these|those|step|part|in|on|for|with|like|so|too)|niet\s+(?:de|het|die|dat|een|mijn|ons|onze|stap|deel|zo|op|in|voor|met)|geen\s+(?!probleem\b)|(?:first|eerst)(?!\s+(?:one|option|way|choice)\b)|also|ook|too|as\s+well|plus|extra|erbij|eruit|nog|more|meer|less|minder|fewer|smaller|bigger|larger|darker|lighter|brighter|faster|slower|shorter|longer|wider|narrower|higher|lower|kleiner|groter|donkerder|lichter|sneller|langzamer|korter|langer|breder|hoger|lager|different|another|other|ander[e]?|additional|prefer|missing|forgot|forget|mis|mist|vergeten|vergeet)\b/;
const CHANGE_VERB = /\b(?:add(?:ed|ing)?|chang(?:e|ed|ing)|edit|modify|update|adjust|tweak|alter|replace|swap|switch|remove|delete|drop|omit|skip|exclude|hide|move|rename|resize|recolou?r|shorten|widen|narrow|simplify|split|merge|combine|sort|filter|limit|restrict|keep|leave|put|place|set|use|show|include|wrap|style|colou?r|make(?!\s+it\s+so(?:\s+(?:please|thanks|thank\s+you|now|then))*\s*(?:$|[.,;:!—–\n]))|maak|zet|verander\w*|wijzig\w*|aanpas\w*|pas\b[^.,;\n]*\baan|voeg\w*|verwijder\w*|haal\b[^.,;\n]*\bweg|laat\b[^.,;\n]*\bweg|sla\b[^.,;\n]*\bover|vervang\w*|verplaats\w*|hernoem\w*|verberg\w*|toon|laat\s+zien|gebruik\w*|houd|hou\b|behoud\w*|schrap\w*|wissel\w*|ruil\w*|draai\w*)\b/;
const WITH_THING = /\b(?:with|met)\s+(?:a|an|een)\s+(?!option\b|optie\b)/;

const DANGLING_END = new Set(['and', 'en', 'just', 'gewoon', 'very', 'heel', 'zeer', 'really', 'echt']);
const TIME_END = new Set(['then', 'dan', 'now', 'nu']);
const ACTION_YES = /\b(?:go(?:\s+(?:ahead|for\s+it|on))?|do\s+(?:it|this|that)|please\s+do|build|start|begin|proceed|continue|carry\s+on|let'?s\s+(?:go|do|build|start|begin|proceed)|make\s+it\s+so|fix\s+(?:it|this|that)|ship\s+it|(?:doe|begin|start|bouw|ga|maak|voer|zet|pak|kom)(?:\s+(?:het|dit|dat|'m|m|ze))?\s+maar|ga\s+(?:door|verder|je\s+gang|uw\s+gang|aan\s+de\s+slag)|aan\s+de\s+slag|laten\s+we)\b/;

const YES_CORE = new Set([
  'y', 'yes', 'yep', 'yup', 'yeah', 'yea', 'ya', 'ok', 'okay', 'oke', 'sure', 'sure thing', 'alright', 'all right',
  'absolutely', 'definitely', 'of course', 'agreed', 'agree', 'i agree', 'approved', 'lgtm', 'fine', 'good', 'great',
  'perfect', 'awesome', 'sounds good', 'sounds great', 'looks good', 'looks great', 'works for me', 'that works',
  'that works for me', 'this works', 'this works for me', 'all good', 'good to go', 'ready', 'ready to go', 'im ready',
  "i'm ready", 'good plan', 'great plan', 'nice plan', 'solid plan', 'like it', 'i like it', 'i like this',
  'i like that', 'love it', 'i love it', 'go', 'go ahead', 'go for it', 'go on', 'do it', 'do this', 'do that',
  'please do', 'build it', 'build this', 'build that', 'build the plan', 'start', 'start it', 'start building',
  'start coding', 'start working', 'begin', 'proceed', 'continue', 'carry on', "let's go", 'lets go', "let's do it",
  'lets do it', "let's do this", 'lets do this', "let's build it", 'lets build it', "let's start", 'lets start',
  "let's begin", 'lets begin', "let's proceed", 'lets proceed', 'make it so', 'fix it', 'fix this', 'fix that',
  'ship it', 'that is good', 'that is great', 'that is fine', 'that is perfect', "that's good", "that's great",
  "that's fine", "that's perfect", 'thats good', 'thats great', 'thats fine', 'thats perfect', 'it is good',
  'it is great', 'it is fine', 'it is perfect', 'ja', 'jawel', 'jazeker', 'zeker', 'tuurlijk', 'natuurlijk', 'prima',
  'top', 'goed', 'heel goed', 'erg goed', 'helemaal goed', 'hartstikke goed', 'super', 'mooi', 'erg mooi', 'mooi zo',
  'goed zo', 'akkoord', 'helemaal akkoord', 'eens', 'mee eens', 'helemaal mee eens', 'klopt', 'dat klopt', 'het klopt',
  'klinkt goed', 'klinkt prima', 'klinkt top', 'klinkt super', 'klinkt mooi', 'ziet er goed uit', 'ziet er prima uit',
  'ziet er mooi uit', 'ziet er top uit', 'goed plan', 'mooi plan', 'prima plan', 'top plan', 'fijn', 'erg fijn',
  'uitstekend', 'helemaal top', 'helemaal prima', 'is goed', 'is prima', 'is top', 'is ok', 'is oke', 'dat is goed',
  'dat is prima', 'het is goed', 'het is prima', 'vind ik goed', 'lijkt me goed', 'lijkt mij goed', 'lijkt me prima',
  'lijkt mij prima', 'lijkt me een goed plan', 'doe maar', 'doe het maar', 'doe dit maar', 'doe dat maar', 'begin maar',
  'start maar', 'bouw maar', 'bouw het maar', 'bouw dit maar', 'maak het maar', 'maak dit maar', 'ga door', 'ga maar',
  'ga maar door', 'ga maar verder', 'ga verder', 'ga je gang', 'ga uw gang', 'ga maar aan de slag', 'ga aan de slag',
  'aan de slag', 'voer maar uit', 'voer het maar uit', 'zet maar door', 'pak maar op', 'pak het maar op',
  'laten we beginnen', 'laten we starten', 'laten we dat doen', 'laten we dit doen', 'laten we het doen',
  'kom maar op', 'je mag beginnen', 'je mag starten', 'je mag bouwen', 'je mag doorgaan', 'je kan beginnen',
  'je kunt beginnen', 'je kan starten', 'je kunt starten',
]);

const YES_FILLER = new Set([
  'please', 'thanks', 'thank you', 'thx', 'ty', 'now', 'then', 'just', 'and', 'for me', 'to me', 'with this',
  'with that', 'with it', 'with the plan', 'with this plan', 'on it', 'on this', 'on that', 'on the plan',
  'on this plan', 'you can', 'you may', 'feel free to', 'feel free', 'nice', 'cool', 'lovely', 'wonderful',
  'fantastic', 'brilliant', 'exactly', "that's right", 'thats right', 'really', 'very', 'totally', 'completely',
  'the plan', 'this plan', 'graag', 'alsjeblieft', 'alstublieft', 'aub', 'bedankt', 'dank', 'dank je', 'dank je wel',
  'dankjewel', 'dank u', 'hoor', 'gerust', 'lekker', 'gewoon', 'dan', 'nu', 'alvast', 'en', 'ja hoor', 'he', 'echt',
  'heel', 'zeer', 'helemaal', 'precies', 'juist', 'inderdaad', 'met het plan', 'met dit plan', 'ermee', 'hiermee',
  'daarmee', 'je mag', 'je kan', 'je kunt', 'het plan', 'dit plan',
]);

/** Lowercases, simplifies Dutch accents and smart quotes, and strips plain approval emojis. */
export const normalize = (text: string) =>
  text.replace(STRIP_EMOJI, ' ').toLowerCase().replace(/[‘’]/g, "'").replace(/oké/g, 'oke').replace(/\bh[èé](?=$|[\s,.!?;:–—-])/g, 'he').replace(/\s+/g, ' ').trim();

/** Lowercase words separated by single spaces, keeping intra-word hyphens like "so-so". */
export const flat = (text: string) =>
  normalize(text).replace(/(?:[,.!;:–—]+|\s+-\s+|^-+|-+$)/g, ' ').replace(/\s+/g, ' ').trim();

/** Whether every word of `text` is covered by recognised approval/start phrases (with at least one core yes unless `any`). */
function coversYes(text: string, any = false): boolean {
  if (ELLIPSIS.test(text)) return false;
  const words = flat(text).split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 14 || DANGLING_END.has(words.at(-1)!)) return false;
  if (!any && TIME_END.has(words.at(-1)!) && !ACTION_YES.test(words.join(' '))) return false;
  const ways = Array.from({ length: words.length + 1 }, () => new Set<boolean>());
  ways[0]!.add(false);
  for (let i = 0; i < words.length; i++) {
    for (const hasYes of ways[i]!) {
      for (let n = 1; n <= 6 && i + n <= words.length; n++) {
        const phrase = words.slice(i, i + n).join(' ');
        if (YES_CORE.has(phrase)) ways[i + n]!.add(true);
        else if (YES_FILLER.has(phrase)) ways[i + n]!.add(hasYes);
      }
    }
  }
  return any ? ways[words.length]!.size > 0 : ways[words.length]!.has(true);
}

/** Whether a reply asks a question (with or without a question mark). */
export function isQuestion(clean: string): boolean {
  if (clean.includes('?') || QUESTION_WORD.test(clean)) return true;
  return clean.split(CLAUSE_SPLIT).some((raw) => {
    const t = raw.trim();
    if (!t) return false;
    if (ASK_END.test(t.replace(LEAD_YES, ''))) return true;
    const c = t.replace(LEAD_NOISE, '');
    return Boolean(c) && (ASK_EN.test(c) || ASK_NL.test(c));
  });
}

/** Whether a reply refuses, pauses or cancels the plan. */
export function isNo(clean: string): boolean {
  if (NO_ANYWHERE.test(clean)) return true;
  return clean.split(CLAUSE_SPLIT).some((raw) => NO_CLAUSE.test(raw.trim()));
}

/** Strips Dutch modal "begin maar" / "pak het maar op" / "kom maar op" when only particles and yes-fillers follow in that clause. */
function stripModalMaar(clean: string): string {
  return clean.replace(MODAL_VERBS, (match, offset: number) => {
    const rest = clean.slice(offset + match.length).split(CLAUSE_SPLIT)[0]!.trim();
    const afterParticle = rest.replace(MODAL_PARTICLE, '').trim();
    if (/^(?:kom|pak)\b/.test(match) && !/^op\b/.test(rest)) return match;
    if (!afterParticle) return ' ';
    return !CHANGE_WORD.test(afterParticle) && !CHANGE_VERB.test(afterParticle) && !WITH_THING.test(afterParticle) && coversYes(afterParticle, true) ? ' ' : match;
  });
}

/** Whether "fix" / "repair" targets something specific instead of approving "fix it / this / that". */
function isFixOther(text: string): boolean {
  for (const m of text.matchAll(/\b(?:fix|repair)\b/g)) {
    const rest = text.slice(m.index! + m[0].length).split(CLAUSE_SPLIT)[0]!;
    const hit = /^\s+(?:it|this|that)\b(.*)$/.exec(rest);
    if (!hit) return true;
    const tail = hit[1]!.trim();
    if (tail && !coversYes(tail, true)) return true;
  }
  return false;
}

function isChange(clean: string): boolean {
  const noModal = stripModalMaar(clean);
  if (CHANGE_WORD.test(noModal) || CHANGE_VERB.test(noModal) || isFixOther(noModal) || WITH_THING.test(noModal)) return true;
  for (const m of clean.matchAll(/\b(?:and|en)\s+([^.,;:!—–\n]+)/g)) {
    const tail = m[1]!.trim();
    if (/[a-z]/i.test(tail) && !coversYes(tail, false)) return true;
  }
  return false;
}

/** Reads an answer to an open plan by script only, without AI. Words that ask for a change or a question never come out as yes. */
export function readPlanReply(text: string): PlanReply {
  const raw = text.trim();
  if (!raw || raw.startsWith('/')) return 'unsure';
  if (EMOJI_YES.test(raw)) return 'yes';
  const clean = normalize(raw);
  if (!clean) return 'unsure';
  if (isQuestion(clean)) return 'question';
  if (isNo(clean)) return 'no';
  if (isChange(clean)) return 'change';
  if (coversYes(clean)) return 'yes';
  return 'unsure';
}
