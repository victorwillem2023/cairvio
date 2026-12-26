import { withoutText } from './steps';

const SED = /(?:^|[\s;&|({])(?:sed|perl)\s+(?:-[\w.=-]+\s+)*-(?:\w*i\b|i\S+)/;
/** Notes and copies in a folder for scraps are no change to the project. */
const SCRAP = /(?:^|[\s"'=])(?:\/(?:private\/)?(?:tmp|var\/folders)\/|\$\{?(?:TMPDIR|TEMP|TMP|T)\b)|AppData[\\/]Local[\\/]Temp/;

const inPlace = (command: string) => withoutText(command).split(/&&|\|\||[;\n]/).filter((p) => SED.test(p) && !SCRAP.test(p));
/** Whether a command surely changes files that are there already, as an agent does that skips its own tool for it: `sed -i` on a file of the project. */
export const editsByCommand = (command: string): boolean => inPlace(command).length > 0;
/** Which files those are, as far as the words say it. The script itself is no file, and what a list of files comes from isn't known. */
export function filesByCommand(command: string): string[] {
  return inPlace(command).flatMap((part) => {
    const words = [...part.slice(part.search(SED)).trim().replace(/^[&|({]\s*/, '').matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'|(\\.|[^\s"'|<>)]+)|([|<>)])/g)], end = words.findIndex((m) => m[4]);
    const all = (end < 0 ? words : words.slice(0, end)).slice(1).map((m) => m[1] ?? m[2] ?? m[3]!), given = all.some((x) => /^-\w*e$|^--expression/.test(x));
    const files = all.filter((x, i) => !x.startsWith('-') && !/^-\w*[ef]$/.test(all[i - 1] ?? ''));
    return given ? files : files.slice(1);
  });
}
