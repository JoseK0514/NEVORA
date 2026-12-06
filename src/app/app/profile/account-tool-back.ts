import {accountToolReturn, type AccountToolParams} from '@/lib/employee-account-tool-navigation';
import {navLabel} from '@/components/shell-copy';
import type {PortalLang} from '@/lib/i18n/portal-lang';

export type AccountToolPageProps = {searchParams?: Promise<AccountToolParams>};

export function accountToolBack(tool: 'calendar' | 'device-alerts', params: AccountToolParams, lang: PortalLang) {
  const {href, label} = accountToolReturn(tool, params);
  return {href, label: navLabel(label, lang)};
}
