'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export function MemoMobileHeader({ children, employeeId }: { children: ReactNode; employeeId?: string }) {
  const header = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!employeeId) return;
    const phone = window.matchMedia('(max-width: 767px)');
    // BHero supplies the programmatically focusable heading in this header.
    const heading = header.current?.querySelector<HTMLHeadingElement>('h1[tabindex="-1"]');
    if (phone.matches) heading?.focus();
    function onLayoutChange(event: MediaQueryListEvent) {
      const focused = document.activeElement;
      if (event.matches && (focused === document.body || !focused?.getClientRects().length)) heading?.focus();
    }
    phone.addEventListener('change', onLayoutChange);
    return () => phone.removeEventListener('change', onLayoutChange);
  }, [employeeId]);
  return <div className="memo-mobile-header" ref={header}>{children}</div>;
}
