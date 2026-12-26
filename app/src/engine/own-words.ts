import type { Question } from '../shared/types';

/** How a person answered an open plan, as far as a script (or a small reading) can tell. */
export type PlanReply = 'yes' | 'change' | 'question' | 'no' | 'unsure';

/** Choices that the open plan or its question really offered: yes-buttons and numbered ways in the plan. */
export interface Offered {
  buttons: string[];
  ways: { n: string; label: string }[];
}

const EMOJI_YES = /^(?:(?:👍|✅|👌)[\u{1F3FB}-\u{1F3FF}\uFE0F]?\s*)+$/u;
const STRIP_EMOJI = /(?:👍|✅|👌)[\u{1F3FB}-\u{1F3FF}\uFE0F]?/gu;

/** Dutch "begin maar" / "doe het maar" uses "maar" to mean "go ahead", not "but". Everything else with "maar" is a change or refusal. */
const MODAL_MAAR = /\b(?:(?:begin|start|doe|bouw|ga|voer|zet)(?:\s+(?:het|dit|dat|'m|m|ze))?|maak\s+(?:het|dit|dat))\s+maar(?=\s*(?:(?:door|verder|uit|aan de slag|hoor|gerust|lekker|gewoon|dan|nu|alvast|graag|bedankt)\b\s*)*(?:$|[.,!;\n]))/g;

const QUESTION_WORD = /\b(?:(?:great|good|quick|one|small|stupid|dumb|silly)\s+question|(?:goede|korte|kleine)\s+vraag|een\s+vraag|vraagje)\b/;
const LEAD_NOISE = /^(?:(?:yes|yep|yup|yeah|ja|ok|okay|oke|sure|fine|great|good|nice|cool|prima|top|mooi|klopt|sounds?\s+(?:good|great)|looks?\s+(?:good|great)|klinkt\s+(?:goed|prima|top)|goed\s+plan|hmm+|uhm+|oh|well|nou|wait|wacht|but|maar|and|en)\s+)+/;
const ASK_EN = /^(?:why\b|how\s+(?:long|much|many|fast|slow|big|small|far|often|do|does|did|is|are|was|were|can|could|would|will|should|about|come)\b|(?:what|where|when|who)'s\b|(?:what|where|when|which|who)\s+(?:is|are|was|were|do|does|did|would|will|can|could|should|about|if|happens|makes|one|ones|way|kind|file|files|colou?r|part|parts|uses|sees)\b|(?:do|are|were|have)\s+(?:you|we|they|there|these|those|the|my|our)\b|(?:is|was|does|did|can|could|will|would|should|shall|may|has)\s+(?:it|this|that|there|they|we|you|the|my|our|anyone|anything)\b|(?:tell\s+me|explain)\s+(?:why|how|what|where|when|which|if|whether|step|the|this|that)\b)/;
const ASK_NL = /^(?:waarom\b|hoezo\b|hoeveel\b|hoe\s+(?:lang|veel|snel|traag|groot|klein|werkt|gaat|zit|zo|komt|kan|kun|moet|zal|zou|is|zijn|doet|doe|bedoel|werk|tijd|duurt)\b|wat\s+(?:is|zijn|was|waren|doet|doe|gebeurt|betekent|kost|voor|als|bedoel|kan|kun|moet|zal|zou|vind|denk)\b|waar\s+(?:is|zijn|was|waren|komt|staat|blijft|gaat|kan|kun|moet|wordt|worden)\b|wanneer\s+(?:is|zijn|was|komt|gaat|kan|moet|wordt|worden)\b|welke?\b|wie\s+(?:is|zijn|kan|mag|ziet|gebruikt)\b|(?:is|zijn|kan|kun|moet|mag|zal|zou|gaat|wordt|werkt|heeft|heb|doet|klopt|blijft|kost)\s+(?:het|dit|dat|er|de|een|mijn|ons|onze|jij|je|hij|ze|we)\b)/;

const NO_ANYWHERE = /\b(?:wait|wacht|wachten|hold\s+(?:on|off)|hang\s+on|not\s+(?:yet|now)|nog\s+niet|nu\s+niet|don't|do\s+not|never\s?mind|cancel|annuleer|annuleren|abort|afbreken|stop|stoppen|laat\s+maar|toch\s+(?:maar\s+)?niet|liever\s+niet|niet\s+doen|doe\s+(?:(?:het|dit|dat)\s+)?(?:maar\s+)?niet|hoeft\s+niet|niet\s+akkoord)\b/;
const NO_CLAUSE = /^(?:no(?!\s+(?:problem|worries)\b)|nope|nah|nee|neen|never|leave\s+it|drop\s+it|forget\s+it|skip\s+it|scratch\s+that|not\s+(?:this|that|right\s+now)|disagree|i\s+disagree|reject|decline|ik\s+wil\s+(?:dit|dat)\s+niet)\b/;

const CHANGE_WORD = /\b(?:but|maar|except|behalve|however|echter|though|although|unless|tenzij|instead|in\s+plaats\s+van|rather|liever|liefst|besides|without|zonder|minus|only|alleen|before|voordat|until|till|anders|niet\s+(?:de|het|die|dat|een|zo|op|in|voor|met)|geen\s+(?!probleem\b)|(?:first|eerst)(?!\s+(?:one|option|way|choice)\b)|also|ook|too|as\s+well|plus|extra|erbij|eruit|nog|more|meer|less|minder|fewer|smaller|bigger|larger|darker|lighter|brighter|faster|slower|shorter|longer|wider|narrower|higher|lower|kleiner|groter|donkerder|lichter|sneller|langzamer|korter|langer|breder|hoger|lager|different|another|other|ander[e]?|additional|prefer|missing|forgot|forget|mis|mist|vergeten|vergeet)\b/;
const CHANGE_VERB = /\b(?:add(?:ed|ing)?|chang(?:e|ed|ing)|edit|modify|update|adjust|tweak|alter|replace|swap|switch|remove|delete|drop|omit|skip|exclude|hide|move|rename|resize|recolou?r|shorten|widen|narrow|simplify|split|merge|combine|sort|filter|limit|restrict|keep|leave|put|place|set|use|show|include|wrap|style|colou?r|make(?!\s+it\s+so\b)|maak|zet|verander\w*|wijzig\w*|aanpas\w*|pas\b[^.,;\n]*\baan|voeg\w*|verwijder\w*|haal\b[^.,;\n]*\bweg|laat\b[^.,;\n]*\bweg|sla\b[^.,;\n]*\bover|vervang\w*|verplaats\w*|hernoem\w*|verberg\w*|toon|laat\s+zien|gebruik\w*|houd|hou\b|behoud\w*|schrap\w*|wissel\w*|ruil\w*|draai\w*)\b/;
const FIX_OTHER = /\b(?:fix|repair)\b(?!\s+(?:it|this|that)\b(?:\s*(?:please|now|then|thanks|thank\s+you))*\s*(?:$|[.,!;\n]))/;
const WITH_THING = /\b(?:with|met)\s+(?:a|an|een)\s+(?!option\b|optie\b)/;

const YES_LEAD = /^(?:y|yes|yep|yup|yeah|ja|ok|okay|oke|sure|prima)\b[\s,.:;-]*/;
const NOT_YES_BUTTON = /\b(?:but|maar|except|behalve|instead|liever|change\s+(?:the\s+)?plan|verander\s+(?:het\s+)?plan|not\s+(?:the|this|that)|niet\s+(?:de|het|dit|dat))\b/;
const ORDINALS: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4', eerste: '1', tweede: '2', derde: '3', vierde: '4' };
const WEAK_END = new Set(['the', 'a', 'an', 'my', 'your', 'our', 'this', 'that', 'in', 'on', 'at', 'to', 'for', 'with', 'of', 'de', 'het', 'een', 'mijn', 'jouw', 'je', 'dit', 'dat', 'op', 'voor', 'met', 'van']);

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
  "let's begin", 'lets begin', "let's proceed", 'lets proceed', 'make it so', 'fix it', 'fix this', 'ship it',
  'that is good', 'that is great', 'that is fine', 'that is perfect', "that's good", "that's great", "that's fine",
  "that's perfect", 'thats good', 'thats great', 'thats fine', 'thats perfect', 'it is good', 'it is great',
  'it is fine', 'it is perfect', 'ja', 'jawel', 'jazeker', 'zeker', 'tuurlijk', 'natuurlijk', 'prima', 'top', 'goed',
  'heel goed', 'helemaal goed', 'hartstikke goed', 'super', 'mooi', 'mooi zo', 'goed zo', 'akkoord', 'helemaal akkoord',
  'eens', 'mee eens', 'helemaal mee eens', 'klopt', 'dat klopt', 'het klopt', 'klinkt goed', 'klinkt prima',
  'klinkt top', 'klinkt super', 'klinkt mooi', 'ziet er goed uit', 'ziet er prima uit', 'ziet er mooi uit',
  'ziet er top uit', 'goed plan', 'mooi plan', 'prima plan', 'top plan', 'fijn', 'uitstekend', 'helemaal top',
  'helemaal prima', 'is goed', 'is prima', 'is top', 'is ok', 'is oke', 'dat is goed', 'dat is prima', 'het is goed',
  'het is prima', 'vind ik goed', 'lijkt me goed', 'lijkt mij goed', 'lijkt me prima', 'lijkt mij prima',
  'lijkt me een goed plan', 'doe maar', 'doe het maar', 'doe dit maar', 'doe dat maar', 'begin maar', 'start maar',
  'bouw maar', 'bouw het maar', 'bouw dit maar', 'maak het maar', 'maak dit maar', 'ga door', 'ga maar',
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
  'fantastic', 'brilliant', 'exactly', 'right', "that's right", 'thats right', 'really', 'very', 'so', 'totally',
  'completely', 'the plan', 'this plan', 'graag', 'alsjeblieft', 'alstublieft', 'aub', 'bedankt', 'dank', 'dank je',
  'dank je wel', 'dankjewel', 'dank u', 'hoor', 'gerust', 'lekker', 'gewoon', 'dan', 'nu', 'alvast', 'en', 'ja hoor',
  'he', 'echt', 'heel', 'erg', 'zeer', 'helemaal', 'precies', 'juist', 'inderdaad', 'met het plan', 'met dit plan',
  'ermee', 'hiermee', 'daarmee', 'je mag', 'je kan', 'je kunt', 'het plan', 'dit plan',
]);

const normalize = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/oké/g, 'oke').replace(/h[èé]\b/g, 'he').replace(/\s+/g, ' ').trim();
const flat = (text: string) => normalize(text).replace(/[,.!;:–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
const perspective = (text: string) => flat(text).replace(/\byour\b/g, 'my').replace(/\b(?:jouw|je)\b/g, 'mijn');

/** Whether every word of `text` is covered by recognised approval/start phrases (with at least one core yes unless `any`). */
function coversYes(text: string, any = false): boolean {
  const words = text.replace(STRIP_EMOJI, ' ').replace(/[,.!;:–—-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 14) return false;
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

function isQuestion(clean: string): boolean {
  if (clean.includes('?') || QUESTION_WORD.test(clean)) return true;
  return clean.split(/[.,;!\n]+/).some((raw) => {
    const c = raw.trim().replace(LEAD_NOISE, '');
    return Boolean(c) && (ASK_EN.test(c) || ASK_NL.test(c));
  });
}

function isNo(clean: string): boolean {
  if (NO_ANYWHERE.test(clean)) return true;
  return clean.split(/[.,;!\n]+/).some((raw) => NO_CLAUSE.test(raw.trim()));
}

function isChange(clean: string): boolean {
  const noModal = clean.replace(MODAL_MAAR, ' ');
  if (CHANGE_WORD.test(noModal) || CHANGE_VERB.test(noModal) || FIX_OTHER.test(noModal) || WITH_THING.test(noModal)) return true;
  for (const m of clean.matchAll(/\b(?:and|en)\s+([^.,;!\n]+)/g)) {
    if (!coversYes(m[1]!, true)) return true;
  }
  return false;
}

/** Reads an answer to an open plan by script only, without AI. Words that ask for a change or a question never come out as yes. */
export function readPlanReply(text: string): PlanReply {
  const raw = text.trim();
  if (!raw || raw.startsWith('/')) return 'unsure';
  if (EMOJI_YES.test(raw)) return 'yes';
  const clean = normalize(raw);
  if (isQuestion(clean)) return 'question';
  if (isNo(clean)) return 'no';
  if (isChange(clean)) return 'change';
  if (coversYes(clean)) return 'yes';
  return 'unsure';
}

const isYesButton = (text: string) => {
  const clean = normalize(text);
  return YES_LEAD.test(clean) && !isQuestion(clean) && !isNo(clean) && !NOT_YES_BUTTON.test(clean);
};

/** Reads the yes-choices that were really offered: buttons on the open question and numbered ways in the plan text. */
export function offeredFrom(text?: string, question?: Question | null): Offered {
  const buttons: string[] = [];
  if (question?.kind === 'reply') {
    for (const c of question.choices) {
      if (!c.key.startsWith('reply:')) continue;
      for (const candidate of [c.key.slice(6), c.label]) {
        const f = flat(candidate);
        if (f && isYesButton(candidate) && !buttons.includes(f)) buttons.push(f);
      }
    }
  }
  const found: { n: string; label: string }[] = [];
  for (const line of (text ?? '').split('\n')) {
    const m = /^\s*(\d+)[.)]\s+(.+)$/.exec(line);
    if (!m) continue;
    const head = m[2]!.replace(/[*_`]/g, '').split(/(?<=[.:—–])\s/)[0]!.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[.:—–]+$/, '').trim();
    if (head) found.push({ n: m[1]!, label: perspective(head) });
  }
  return { buttons, ways: found.length >= 2 ? found : [] };
}

function wayNumber(tail: string): string | null {
  const num = /^(?:(?:with|met|to|for|voor|option|optie|way|nr|number|nummer|#)\s+)*#?(\d+)$/.exec(tail)?.[1];
  if (num) return num;
  const ord = /^(?:(?:with|met|to|for|voor)\s+)?(?:(?:the|de)\s+)?(first|second|third|fourth|eerste|tweede|derde|vierde)(?:\s+(?:one|option|way|optie))?$/.exec(tail)?.[1];
  return ord ? ORDINALS[ord] ?? null : null;
}

function matchesWay(tail: string, label: string): boolean {
  const choice = perspective(tail.replace(/^(?:with|met)\s+/, ''));
  if (!choice || !label) return false;
  if (choice === label) return true;
  const words = choice.split(' ');
  return words.length >= 2 && !WEAK_END.has(words.at(-1)!) && label.startsWith(`${choice} `);
}

/** Whether `text` picks one of the choices that the open plan or question actually offered. */
export function matchesOffered(text: string, offered: Offered): boolean {
  const clean = normalize(text);
  if (!clean || isQuestion(clean) || isNo(clean)) return false;
  if (offered.buttons.includes(flat(text))) return true;
  if (!offered.ways.length || isChange(clean) || !YES_LEAD.test(clean)) return false;
  const tail = flat(clean.replace(YES_LEAD, ''));
  if (!tail) return false;
  const nr = wayNumber(tail);
  if (nr) return offered.ways.some((w) => w.n === nr);
  return offered.ways.some((w) => matchesWay(tail, w.label));
}
