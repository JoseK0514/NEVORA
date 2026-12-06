import type { AuthLang } from '@/lib/auth-copy';

export type PolicyReturnTo = '/app/help' | '/app/profile#profile-privacy' | '/app/more';
export type PolicySearch = { returnTo?: string | string[]; lang?: string | string[] };
export type PolicyPageProps = { searchParams?: Promise<PolicySearch> };
export function policyReturnTo(value: unknown): PolicyReturnTo | undefined {
  return value === '/app/help' || value === '/app/profile#profile-privacy' || value === '/app/more' ? value : undefined;
}
/** Fixed destinations only. Public links keep their existing routes. */
export function policyHref(path: string, returnTo?: PolicyReturnTo, lang?: AuthLang) {
  if (!returnTo) return path;
  if (path === '/support') return '/app/help';
  if (!['/privacy', '/terms', '/account-deletion'].includes(path)) return path;
  return `${path}?${new URLSearchParams({ returnTo, ...(lang ? { lang } : {}) })}`;
}

/** Employee guides opened from deletion review keep that return path through related guides. */
export function employeePolicyHref(slug: string, fromDeletion = false) {
  return '/app/profile/' + slug + (fromDeletion ? '?from=deletion' : '');
}
