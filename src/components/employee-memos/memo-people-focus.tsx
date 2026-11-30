'use client';

import { useEffect } from 'react';

export function MemoPeopleFocus({ employeeId }: { employeeId: string }) {
  useEffect(() => {
    if (window.matchMedia('(max-width: 767px)').matches) document.getElementById('memo-phone-title')?.focus();
  }, [employeeId]);
  return null;
}
