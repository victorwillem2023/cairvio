import type { Account } from './account';
import { practiceSignIn } from './practice';

/** In practice mode nobody signs in for real. With CAIRVIO_SIGNED_OUT set it starts as on a new computer. */
let inNow = !process.env.CAIRVIO_SIGNED_OUT;
export const practiceAccount = {
  known: async () => inNow,
  open: async () => { await new Promise((r) => setTimeout(r, 2500)); inNow = await practiceSignIn(); return inNow; },
};
/** Practice work that Claude would refuse as long as nobody is signed in. */
export const refusing = <A extends unknown[], R>(account: Account, run: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => { if (!inNow) throw account.refuse(); return run(...a); };
export const practiceAnswerer = async (_about: string, question: string) => { await new Promise((r) => setTimeout(r, 1200)); return `This is practice, so nobody looked at “${question}”. In a real project the answer stands here.`; };
