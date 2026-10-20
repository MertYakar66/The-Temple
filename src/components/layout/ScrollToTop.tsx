import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * <BrowserRouter> keeps the previous page's window scroll on a link/navigate()
 * push, so a new screen can open part-way down. Start pushed screens at the
 * top; leave back/forward (POP) to the browser's own restoration. Only a new
 * pathname counts: same-page query changes (filters, dates) keep their scroll.
 */
export function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const lastPathname = useRef(pathname);
  useLayoutEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    if (navigationType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navigationType]);
  return null;
}
