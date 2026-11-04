import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { api, type LatestApp } from '@/lib/api';
import { ANDROID_DOWNLOAD_URL, serverConfigured } from '@/lib/config';
import { systemNotify } from '@/lib/notify';
import { AppInfo } from '../../modules/app-info';

// Tells people with the GitHub APK when a newer build is out. Installs from the
// Play Store update through Play, and the web version is always current.

const KEY = 'cv.update.v1';
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const PLAY_STORE = 'com.android.vending';

type Saved = { checkedAt: number; latest: LatestApp | null; dismissed: number; notified: number };

type Ctx = {
  /** This install's build number (0 where it can't be known). */
  current: number;
  /** A newer build, if there is one and it wasn't dismissed. */
  available: LatestApp | null;
  /** Whether this install updates from GitHub at all. */
  checks: boolean;
  download: () => void;
  dismiss: () => void;
};

const UpdateContext = createContext<Ctx | null>(null);

const current = AppInfo?.buildNumber() ?? 0;
const checks = Platform.OS === 'android' && AppInfo != null && serverConfigured && AppInfo.installer() !== PLAY_STORE && current > 0;

export function UpdateProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>({ checkedAt: 0, latest: null, dismissed: 0, notified: 0 });

  const save = useCallback((next: Saved) => {
    setSaved(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!checks) return;
    let live = true;
    let state: Saved = { checkedAt: 0, latest: null, dismissed: 0, notified: 0 };
    const check = async (force = false) => {
      if (!force && Date.now() - state.checkedAt < CHECK_EVERY_MS) return;
      const latest = await api.latestApp().catch(() => null);
      if (!live || !latest) return;
      state = { ...state, checkedAt: Date.now(), latest };
      if (latest.build > current && latest.build > state.notified) {
        state = { ...state, notified: latest.build };
        systemNotify({ title: 'CardVault update ready', body: `Build ${latest.build} is out. Tap to download it.`, href: '/' }).catch(() => {});
      }
      save(state);
    };
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) state = { ...state, ...JSON.parse(raw) };
        if (live) setSaved(state);
        // Each launch checks once; coming back to the app checks again after a while.
        return check(true);
      })
      .catch(() => {});
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check().catch(() => {});
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, [save]);

  const value = useMemo<Ctx>(() => {
    const latest = saved.latest;
    const available = checks && latest && latest.build > current && latest.build > saved.dismissed ? latest : null;
    return {
      current,
      available,
      checks,
      download: () => {
        Linking.openURL(latest?.apkUrl || latest?.pageUrl || ANDROID_DOWNLOAD_URL).catch(() => {});
      },
      dismiss: () => {
        if (latest) save({ ...saved, dismissed: latest.build });
      },
    };
  }, [saved, save]);

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}

export function useUpdate() {
  const ctx = useContext(UpdateContext);
  if (!ctx) throw new Error('useUpdate outside UpdateProvider');
  return ctx;
}
