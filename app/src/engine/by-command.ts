import { withoutText } from './steps';

const SED = /(?:^|[\s;&|({])(?:sed|perl)\s+(?:-[\w.=-]+\s+)*-(?:\w*i\b|i\S+)/;
/** Notes and copies in a folder for scraps are no change to the project. */
const SCRAP = /(?:^|[\s"'=])(?:\/(?:private\/)?(?:tmp|var\/folders)\/|\$\{?(?:TMPDIR|TEMP|TMP|T)\b)|AppData[\\/]Local[\\/]Temp/;

/** Whether a command surely changes files that are there already, as an agent does that skips its own tool for it: `sed -i` on a file of the project. */
export const editsByCommand = (command: string): boolean => withoutText(command).split(/&&|\|\||[;\n]/).some((p) => SED.test(p) && !SCRAP.test(p));
