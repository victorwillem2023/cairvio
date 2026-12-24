import { useCallback, useEffect, useRef } from 'react';

/** Does it only as long as the page it was asked on is there. What takes a while never pulls the person back from where they went. */
export function useWhileHere<T>(does: (what: T) => void): (what: T) => void {
  const here = useRef(true), now = useRef(does);
  useEffect(() => { now.current = does; });
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return useCallback((what: T) => { if (here.current) now.current(what); }, []);
}
