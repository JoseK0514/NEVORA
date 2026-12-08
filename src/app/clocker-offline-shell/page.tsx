import { ClockerOfflineShell } from '@/components/clocker-offline-shell';

// A public document with no tenant lookup, user data or serialized credentials.
export const dynamic = 'force-static';
export const metadata = { title: 'Clocker', robots: { index: false, follow: false } };

export default function OfflineClockerPage() {
  return <main data-clocker-public-shell=""><ClockerOfflineShell /></main>;
}
