import type {UserRole} from '@/lib/domain';
import {firstReleaseEnabled} from '../first-release';

export type NativePlatform = 'iOS' | 'Android';

/** Presentation only. The authenticated server session remains the authority. */
export function nativePlatform(userAgent: string | null): NativePlatform | null {
  const platform = /(?:^|\s)NEVORA-Native\/(iOS|Android)\/1(?:\s|$)/.exec(userAgent ?? '')?.[1];
  return platform === 'iOS' || platform === 'Android' ? platform : null;
}

export function nativeContext(userAgent: string | null): boolean {
  return nativePlatform(userAgent) !== null;
}

export function nativeRoleSupported(role: UserRole): boolean {
  return role === 'EMPLOYEE' || (!firstReleaseEnabled() && role === 'OWNER');
}
