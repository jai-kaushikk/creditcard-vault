import { View } from 'react-native';
import { useUpdate } from '@/state/update';
import { fonts } from '@/theme/tokens';
import { Panel } from './bits';
import { Button } from './Button';
import { T } from './Text';

/** "Build 16 is ready" with a download button, on the Vault tab. */
export function UpdateBanner() {
  const { available, download, dismiss } = useUpdate();
  if (!available) return null;
  return (
    <Panel style={{ gap: 10 }}>
      <T variant="body" style={{ fontFamily: fonts.semibold }}>Update ready: build {available.build}</T>
      <T variant="label" color="inkMuted" style={{ fontFamily: fonts.regular }}>
        Download it from GitHub and open it to install over this version. Your cards and ledger stay as they are.
      </T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} block size="sm" variant="primary" icon="download" label="Download update" onPress={download} />
        <Button size="sm" variant="quiet" label="Later" onPress={dismiss} />
      </View>
    </Panel>
  );
}
