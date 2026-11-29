'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Period } from '@/lib/timecards/project';
import { delegatedCorrectionLinks, type CorrectionOrigin } from '@/lib/time-corrections/delegated-navigation';

export function DelegatedTimeCorrectionLink({employeeId, period, origin, className, children}: {
  employeeId: string; period: Period; origin: CorrectionOrigin; className: string; children: ReactNode;
}) {
  const {form, back} = delegatedCorrectionLinks(employeeId, period, origin);
  // Browser Back should reopen the same authorized row as the form's own back link.
  return <Link className={className} href={form} onNavigate={() => {
    window.history.replaceState(window.history.state, '', back);
  }}>{children}</Link>;
}
