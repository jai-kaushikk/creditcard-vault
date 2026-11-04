import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { Notice, Panel } from '@/components/bits';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/layout';
import { T } from '@/components/Text';
import { api, type LatestApp } from '@/lib/api';
import { ANDROID_DOWNLOAD_URL } from '@/lib/config';
import { isWeb } from '@/lib/platform';
import { useTheme } from '@/state/settings';
import { fonts, radius } from '@/theme/tokens';

// Public page (no sign-in): get the Android app, or use the web version.

function Step({ n, children }: { n: number; children: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.vaultSoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        <T variant="caption" color="vault" style={{ fontFamily: fonts.bold }}>{n}</T>
      </View>
      <T variant="body" style={{ flex: 1 }}>{children}</T>
    </View>
  );
}

export default function Download() {
  const { c } = useTheme();
  const [latest, setLatest] = useState<LatestApp | null>(null);
  const [failed, setFailed] = useState(false);
  const ua = isWeb && typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const iphone = /iPhone|iPad|iPod/i.test(ua);

  useEffect(() => {
    let live = true;
    api.latestApp().then(
      (r) => live && setLatest(r),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  const apk = latest?.apkUrl || ANDROID_DOWNLOAD_URL;
  const when = latest ? new Date(latest.publishedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null;

  const android = (
    <Panel style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Icon name="download" size={22} color={c.vault} />
        <T variant="headline">Android</T>
      </View>
      <Button variant="primary" block icon="download" label={latest ? `Download build ${latest.build}` : 'Download the app'} onPress={() => Linking.openURL(apk)} />
      <T variant="caption" color="inkMuted">
        {latest ? `Version ${latest.version} · build ${latest.build} · ${when}` : failed ? 'Opens the latest release on GitHub.' : 'Checking the latest build…'}
      </T>
      <Step n={1}>Tap Download. The file is about 80 MB.</Step>
      <Step n={2}>Open it from your downloads. Android asks once to allow installs from your browser; allow it.</Step>
      <Step n={3}>Open CardVault and sign in with Google. The app tells you when a new build is out.</Step>
    </Panel>
  );

  const web = (
    <Panel style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Icon name="globe" size={22} color={c.vault} />
        <T variant="headline">iPhone and computers</T>
      </View>
      <T variant="body" color="inkMuted">The iPhone app isn’t out yet. Use the web version: same account, same friends and ledger.</T>
      <Button variant={iphone ? 'primary' : 'secondary'} block label="Open the web version" onPress={() => router.replace('/')} />
      <Step n={1}>On iPhone, open this page in Safari.</Step>
      <Step n={2}>Tap Share, then Add to Home Screen, so it opens like an app.</Step>
      <Notice tone="info" icon="lock" title="The web version has no Face ID lock" body="Cards are encrypted in the browser, but use it only on your own device." />
    </Panel>
  );

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 12, marginTop: 24 }}>
        <View style={{ width: 72, height: 72, borderRadius: radius.lg, backgroundColor: c.vault, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="vault" size={36} color="#fff" strokeWidth={1.8} />
        </View>
        <T variant="display" accessibilityRole="header" style={{ textAlign: 'center' }}>Get CardVault</T>
        <T variant="body" color="inkMuted" style={{ textAlign: 'center', maxWidth: 480 }}>
          Share cards with friends you trust, approve every payment with your OTP, and keep a fair ledger of who owes what.
        </T>
      </View>
      {iphone ? web : android}
      {iphone ? android : web}
      {isWeb ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
          <T variant="caption" color="vault" accessibilityRole="link" onPress={() => Linking.openURL('/legal/privacy.html')}>Privacy policy</T>
          <T variant="caption" color="vault" accessibilityRole="link" onPress={() => Linking.openURL('/legal/terms.html')}>Terms</T>
        </View>
      ) : null}
    </Screen>
  );
}
