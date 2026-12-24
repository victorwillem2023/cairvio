// When a plugin is worth suggesting, as it says itself in plugin.json under extensions, "com.cairvio", "when":
//   { "says": one plain sentence, "words": [...], "files": [...], "not": [...], "notFiles": [...], "game": true }
// This only picks the few that could fit, by its words and files. Whether one is suggested is judged after that, and it works only after the owner's yes.

const OURS = 'com.cairvio';

const MOST = { says: 200, words: 40, word: 40 };
const plain = s => ` ${s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const some = v => (Array.isArray(v) ? v : []).filter(w => typeof w === 'string' && w.length <= MOST.word && /[\p{L}\p{N}]/u.test(w)).slice(0, MOST.words);

/** What a plugin.json says about it. Null when it says nothing that can be used. */
export function whenOf(manifest) {
  const w = manifest?.extensions?.[OURS]?.when;
  if (!w || typeof w !== 'object' || typeof w.says !== 'string') return null;
  const says = w.says.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, MOST.says), words = some(w.words), files = some(w.files);
  return says && (words.length || files.length) ? { says, words, files, not: some(w.not), notFiles: some(w.notFiles), ...(w.game === true ? { game: true } : {}) } : null;
}

/** Whole words, also as more than one of it or a small one in Dutch. "sculpt*" is any word that starts so. */
const said = (text, word) => {
  const open = word.trim().endsWith('*'), w = plain(word).trim();
  return Boolean(w) && new RegExp(` ${w}${open ? '[\\p{L}\\p{N}]*' : '(?:e?s|en|(?:l?et|[tp])?jes?)?'} `, 'u').test(text);
};
/** "*.uproject" is a file that ends so, in any folder; a path is that one file. */
const has = (files, one) => files.some(f => (one.startsWith('*') ? f.endsWith(one.slice(1)) : f === one || f.endsWith(`/${one}`)));

/** What of the project itself points at it, like the file of an engine. */
export const seen = (when, files = []) => when.files.filter(f => has(files, f));

/** How well it fits: 0 is not at all. `text`: what is being made, in the owner's words; `about`: what the whole project is for, which only rules out; `files`: what it holds. */
export function fits(when, { text, about = '', files = [], game = false }) {
  const t = plain(text), all = plain(`${text} ${about}`);
  if ((when.game && !game) || when.not.some(w => said(all, w)) || when.notFiles.some(f => has(files, f))) return 0;
  // a project that is made with it already fits best
  return when.words.filter(w => said(t, w)).length + (seen(when, files).length ? 3 : 0);
}
