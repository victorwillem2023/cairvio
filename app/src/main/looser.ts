import { dialog, type BrowserWindow } from 'electron';
import { acceptLoosened, approveProposal, proposed } from '../engine/arch';

const MOST = 25;
const some = (all: string[]) => [...all.slice(0, MOST), ...(all.length > MOST ? [`and ${all.length - MOST} more`] : [])];
/** Shows what a yes is to, before it counts. What is in it comes from the files and Cairvio's own check, not from what an agent says about it. */
async function sure(win: BrowserWindow | null, message: string, detail: string[], yes: string): Promise<boolean> {
  const ask = { type: 'question' as const, title: 'Cairvio', message, detail: detail.join('\n'), buttons: [yes, 'Cancel'], defaultId: 1, cancelId: 1, noLink: true };
  return (await (win ? dialog.showMessageBox(win, ask) : dialog.showMessageBox(ask))).response === 0;
}

/** Approves a proposal for the map after a press of the person, once they saw what it does. False when they said no. */
export async function approve(win: BrowserWindow | null, project: string, n: number): Promise<boolean> {
  const { title, looser, moved, map } = proposed(project, n);
  const detail = [
    ...(looser.length ? ['This gets looser:', ...some(looser), ''] : ['No rule gets looser.', '']),
    ...(moved.length ? [`${moved.length === 1 ? 'One file goes' : `${moved.length} files go`} to another part:`, ...some(moved)] : ['No file goes to another part.']),
  ];
  if (!await sure(win, `Approve proposal ${n}, “${title}”?`, detail, 'Approve')) return false;
  approveProposal(project, n, map);
  return true;
}

/** Accepts the looser rules of a change after a press of the person, once they saw which ones. False when they said no, `none` when nothing is looser. */
export async function accept(win: BrowserWindow | null, folder: string, ask: Parameters<typeof acceptLoosened>[1]): Promise<boolean | 'none'> {
  const how = await acceptLoosened(folder, ask, (rules) => sure(win, rules.length === 1 ? 'This rule gets looser. Accept that?' : `These ${rules.length} rules get looser. Accept that?`, some(rules), 'Accept'));
  return how === 'already' ? 'none' : how === 'accepted';
}
