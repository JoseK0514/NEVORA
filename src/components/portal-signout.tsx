"use client";
import type { ReactNode } from 'react';
import { logout } from '@/app/login/actions';
import { cleanupForSignout } from '../lib/notifications/device-client';
import { PORTAL_SIGNOUT_SIGNAL } from '../lib/private-snapshot-client';
export function startSignoutCleanup(cleanup: () => void | Promise<unknown> = cleanupForSignout): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("nevora:signout"));
    try { window.localStorage.setItem(PORTAL_SIGNOUT_SIGNAL, crypto.randomUUID()); } catch { /* The active view will recheck the session. */ }
  }
  try { void Promise.resolve(cleanup()).catch(() => {}); } catch { /* Native server-action submission must proceed. */ }
}
export function PortalSignout({ children, className }: { children: ReactNode; className?: string }) {
  return <form action={logout} className={className} onSubmit={() => startSignoutCleanup()}>{children}</form>;
}
