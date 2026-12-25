import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { HOW_TO_SIGN_IN, isSignIn, needsYou, SIGN_IN, type AccountNow } from '../shared/account';
import { Icon } from './Icon';

const { cairvio } = window;

/** One look at it for the whole window. `inPlace`: how many places on the page have the button already. */
let now: AccountNow | null = null, inPlace = 0;
const hear = new Set<() => void>();
const tell = () => { for (const run of hear) run(); };
let off: (() => void) | null = null;
const listen = (run: () => void) => {
  hear.add(run);
  if (!off) {
    const got = (n: AccountNow) => { now = n; tell(); };
    const stop = cairvio.account.onChange(got), ask = () => { void cairvio.account.now().then(got, () => undefined); };
    // somebody can have signed in somewhere else, and comes back to this window then
    const back = () => { if (needsYou(now)) ask(); };
    window.addEventListener('focus', back);
    off = () => { stop(); window.removeEventListener('focus', back); };
    ask();
  }
  return () => { hear.delete(run); if (!hear.size) { off?.(); off = null; } };
};
export const useAccount = () => useSyncExternalStore(listen, () => now);
const useInPlace = (on: boolean) => useEffect(() => { if (!on) return; inPlace++; tell(); return () => { inPlace--; tell(); }; }, [on]);

/** The button, and what to do while the page is open in the browser. */
export function SignInButton() {
  const a = useAccount(), [wrong, setWrong] = useState(false);
  const go = () => { setWrong(false); void cairvio.account.signIn().then((did) => { if (!did && !now?.busy) setWrong(true); }, () => setWrong(true)); };
  return (
    <span className="sign-in">
      {a?.busy ? <><span className="soft thinking" role="status"><span className="spin" />Finish it in your browser</span><button className="button" onClick={go}>Open the page again</button></>
        : <>{wrong && <span className="amber" role="alert">That didn’t work.</span>}<button className="button main" onClick={go}>{wrong ? 'Try again' : 'Sign in'}</button></>}
    </span>
  );
}

/** What went wrong. When it is only that nobody is signed in, the button for it stands here, and `onAgain` then goes on by itself. */
export function Trouble({ why, role = 'alert', className = 'notice', onAgain }: { why: string; role?: 'alert' | 'status'; className?: string; onAgain?: (() => void) | undefined }) {
  const a = useAccount(), signs = isSignIn(why), needs = signs && needsYou(a);
  useInPlace(signs);
  const did = useRef(false), again = useRef(onAgain);
  again.current = onAgain;
  useEffect(() => { if (needs) did.current = true; else if (did.current && signs) { did.current = false; again.current?.(); } }, [needs, signs]);
  if (!signs) return <p className={className} role={role}>{why}</p>;
  return (
    <div className="notice signs" role={role}>
      {needs || !a ? <><p>{SIGN_IN} <span className="soft">{HOW_TO_SIGN_IN}{onAgain && ' After that this goes on by itself.'}</span></p>{a && <SignInButton />}</>
        : <><p>You are signed in now.</p>{onAgain && <button className="button" onClick={onAgain}>Try again</button>}</>}
    </div>
  );
}

/** Before somebody starts something Claude has to do. */
export function SignInFirst() {
  const a = useAccount(), needs = needsYou(a);
  useInPlace(needs);
  return needs ? <div className="notice signs" role="status"><p>{SIGN_IN} <span className="soft">{HOW_TO_SIGN_IN}</span></p><SignInButton /></div> : null;
}

/** For every page that has no place of its own for it. A session says it in its talk. */
export function SignInOver({ hide }: { hide: boolean }) {
  const a = useAccount(), [shut, setShut] = useState(false);
  const many = useSyncExternalStore(listen, () => inPlace), refused = Boolean(a?.refused);
  useEffect(() => { if (!refused) setShut(false); }, [refused]);
  if (!refused || hide || many || shut) return null;
  return <div className="notice over signs" role="alert"><p>{SIGN_IN} <span className="soft">Some work stopped because of it.</span></p><SignInButton /><button className="tool" aria-label="Close" onClick={() => setShut(true)}><Icon name="close" size={14} /></button></div>;
}
