import { readAuthLang } from '@/lib/auth-lang.server';
import { policyReturnTo, type PolicyPageProps } from './policy-navigation';

export async function readPolicyNavigation(props: PolicyPageProps = {}) {
  const query = await props.searchParams;
  const returnTo = policyReturnTo(query?.returnTo);
  const lang = returnTo && (query?.lang === 'en' || query?.lang === 'es') ? query.lang : await readAuthLang();
  return { returnTo, lang };
}
