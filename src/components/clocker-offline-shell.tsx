'use client';

import { useEffect, useState } from 'react';
import { openOfflineClockerJournal, type OfflineTabletSettings } from '@/lib/clocker/offline-journal.browser';
import { ClockerPresentation, ClockerText } from './clocker-language';
import { ClockerPinGate } from './clocker-pin-gate';
import { ClockerShell } from './clocker-shell';
import { ClockerIcon } from './clocker-icon';
import styles from './clocker.module.css';

type Tablet = OfflineTabletSettings & { locationKey: string };

export function ClockerOfflineShell() {
  const [tablet, setTablet] = useState<Tablet | null | undefined>();
  useEffect(() => {
    let live = true;
    const locationKey = /^\/clocker\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(location.pathname)?.[1];
    const reconnect = () => location.reload();
    if (!locationKey) { setTablet(null); return; }
    void openOfflineClockerJournal(locationKey).then(async journal => {
      try {
        const settings = await journal.tabletSettings();
        if (live) setTablet(settings ? { locationKey, ...settings } : null);
      } finally { journal.close(); }
    }).catch(() => { if (live) setTablet(null); });
    window.addEventListener('online', reconnect);
    return () => { live = false; window.removeEventListener('online', reconnect); };
  }, []);

  return <ClockerPresentation initialLocale={tablet?.locale}>
    <ClockerShell locationLabel={tablet?.locationLabel ?? 'Clocker'} timeZone={tablet?.timeZone ?? 'UTC'} status="offline">
      {tablet ? <ClockerPinGate locationKey={tablet.locationKey} timeZone={tablet.timeZone} offlineEnabled offlineShell punchEnabled />
        : <div className={styles.content} data-align="center">
          <span className={styles.ring} data-tone="amber"><ClockerIcon name="offline" size={28} mark /></span>
          <h1 className={styles.title}><ClockerText text="This tablet is offline." /></h1>
          {tablet === null ? <p className={styles.smsg}><ClockerText text="Reconnect this tablet before recording time." /></p> : null}
        </div>}
    </ClockerShell>
  </ClockerPresentation>;
}
