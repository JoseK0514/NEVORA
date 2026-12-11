import { CLOCKER_THEME_COLOR } from '@/lib/clocker/installation';
import { ClockerOfflineShell } from '@/components/clocker-offline-shell';

// A public document with no tenant lookup, user data or serialized credentials.
export const dynamic = 'force-static';
export const viewport = { themeColor: CLOCKER_THEME_COLOR };
export const metadata = { title: 'Clocker', robots: { index: false, follow: false } };

export default function OfflineClockerPage() {
  return <div data-clocker-public-shell=""><ClockerOfflineShell /></div>;
}
