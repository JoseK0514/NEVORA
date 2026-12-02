'use client';

import {useEffect,useState} from 'react';
import type {AuthLang} from '@/lib/auth-copy';
import {NativeDeviceController} from '@/lib/native-shell/device-client';
import {nativeDeviceRuntime} from '@/lib/native-shell/device-runtime';
import type {DeviceSetupState} from '@/lib/notifications/device-state';
import {deviceAlertsCopy} from './device-alerts-copy';
import {useEmployeeDevice} from './device-owner';

export function profileAlertStatus(lang:AuthLang, state:DeviceSetupState, cleanup=false, accessChanged=false) {
  const {titles} = deviceAlertsCopy[lang];
  if (accessChanged) return titles.accessChanged;
  if (cleanup) return titles.cleanup;
  switch (state) {
    case 'enabled': return titles.enabled;
    case 'ready':
    case 'dismissed': return titles.off;
    case 'denied': return titles.denied;
    case 'revoked': return titles.revoked;
    case 'install': return titles.install;
    case 'unavailable': return titles.unavailable;
    case 'error': return titles.error;
    default: return titles.checking;
  }
}

export function useProfileAlertStatus(lang:AuthLang) {
  const device = useEmployeeDevice();
  const useNativeStatus = !!device?.enabled && device.nativeApp;
  const [nativeState,setNativeState] = useState<DeviceSetupState>('loading');
  useEffect(() => {
    if (!useNativeStatus) return;
    let active = true;
    const events = new AbortController();
    const options = {signal:events.signal};
    const controller = new NativeDeviceController(nativeDeviceRuntime(), snapshot => {
      if (active) setNativeState(snapshot.state);
    });
    const refresh = () => {
      if (document.visibilityState !== 'hidden' && navigator.onLine !== false) void controller.start();
    };
    const pause = () => controller.pause();
    const stop = () => {
      active = false;
      events.abort();
      controller.dispose();
    };
    const visibility = () => document.visibilityState === 'hidden' ? pause() : refresh();
    window.addEventListener('nevora:native-ready',refresh,options);
    window.addEventListener('focus',refresh,options);
    window.addEventListener('blur',pause,options);
    window.addEventListener('pagehide',pause,options);
    window.addEventListener('pageshow',refresh,options);
    window.addEventListener('offline',pause,options);
    window.addEventListener('online',refresh,options);
    window.addEventListener('nevora:signout',stop,options);
    document.addEventListener('visibilitychange',visibility,options);
    refresh();
    return stop;
  },[useNativeStatus]);

  if (!device?.enabled) return deviceAlertsCopy[lang].titles.disabled;
  if (useNativeStatus) return profileAlertStatus(lang,nativeState);
  if (device.paused) return deviceAlertsCopy[lang].titles.paused;
  return profileAlertStatus(lang,device.snapshot?.state ?? 'loading',device.snapshot?.cleanupPending,device.snapshot?.accessChanged);
}
