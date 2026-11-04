import { requireOptionalNativeModule } from 'expo';

// Which store installed the app (Play installs update through Play, not GitHub)
// and its build number (Android versionCode). Android only; null elsewhere.
type AppInfoModule = {
  /** The installing app's package, e.g. "com.android.vending" for Play; null when sideloaded. */
  installer(): string | null;
  buildNumber(): number;
};

export const AppInfo = requireOptionalNativeModule<AppInfoModule>('AppInfo');
