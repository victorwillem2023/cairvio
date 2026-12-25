import { dialog, type BrowserWindow } from 'electron';
import { acceptLoosened, approveProposal, looserBy } from '../engine/arch';

const MOST = 15;
/** Shows which rules get looser, before the person says yes to them. The words in it come from Cairvio's own check, not from an agent. */
async function seen(win: BrowserWindow | null, message: string, rules: string[]): Promise<boolean> {
  const ask = {
    type: 'question' as const, title: 'Cairvio', message, buttons: ['Accept', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true,
    detail: [...rules.slice(0, MOST), ...(rules.length > MOST ? [`and ${rules.length - MOST} more`] : [])].join('\n'),
  };
  return (await (win ? dialog.showMessageBox(win, ask) : dialog.showMessageBox(ask))).response === 0;
}

/** Approves a proposal for the map after a press of the person. Only one that makes a rule looser asks once more. False when they said no. */
export async function approve(win: BrowserWindow | null, project: string, n: number): Promise<boolean> {
  const { title, looser } = looserBy(project, n);
  if (looser.length && !await seen(win, `“${title}” makes ${looser.length === 1 ? 'a rule' : `${looser.length} rules`} looser. Accept that?`, looser)) return false;
  approveProposal(project, n);
  return true;
}

/** Accepts the looser rules of a change after a press of the person, once they saw which ones. False when they said no. */
export const accept = async (win: BrowserWindow | null, folder: string, ask: Parameters<typeof acceptLoosened>[1]): Promise<boolean> =>
  await acceptLoosened(folder, ask, (rules) => seen(win, rules.length === 1 ? 'This rule gets looser. Accept that?' : `These ${rules.length} rules get looser. Accept that?`, rules)) !== 'no';
