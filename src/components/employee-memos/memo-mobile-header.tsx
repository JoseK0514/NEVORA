'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export function MemoMobileHeader({ children, employeeId }: { children: ReactNode; employeeId?: string }) {
  const header = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!employeeId || !window.matchMedia('(max-width: 767px)').matches) return;
    // BHero supplies the programmatically focusable heading in this header.
    header.current?.querySelector<HTMLHeadingElement>('h1[tabindex="-1"]')?.focus();
  }, [employeeId]);
  return <div className="memo-mobile-header" ref={header}>{children}</div>;
}
