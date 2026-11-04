import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Avatar, Chip, Notice, Panel, Row, Toggle } from '@/components/bits';
import { Button } from '@/components/Button';
import { CreditCardView } from '@/components/CreditCardView';
import { Field, Screen, TopBar } from '@/components/layout';
import { T } from '@/components/Text';
import { formatMoney, parseAmount } from '@/lib/money';
import { usePreventCapture } from '@/lib/platform';
import { daysLabel, SHARE_DAYS } from '@/lib/shareTerms';
import { useData } from '@/state/data';
import { useLock } from '@/state/lock';
import { useSettings } from '@/state/settings';
import { useVault } from '@/state/vault';
import { fonts } from '@/theme/tokens';

const LIMITS = [200000, 500000, 1000000, 2500000];
const MAX_DAYS = 3650;

export default function ShareCard() {
  usePreventCapture('share-card');
  const { cardId, friend: only } = useLocalSearchParams<{ cardId: string; friend?: string }>();
  const { cards } = useVault();
  const data = useData();
  const { settings } = useSettings();
  const { confirm } = useLock();
  const card = cards.find((c) => c.id === cardId);
  const current = data.shares.filter((s) => s.cardId === cardId);
  // Editing one friend's share starts from their terms; a new share from the defaults.
  const editing = only ? current.find((s) => s.friendId === only) : undefined;
  const startLimit = editing ? editing.limitMinor : settings.defaultLimitMinor || null;
  const startDays = editing
    ? editing.endsAt ? Math.max(1, Math.round((Date.parse(editing.endsAt) - data.now) / 86_400_000)) : null
    : settings.defaultShareDays || null;

  const [picked, setPicked] = useState<string[]>(only ? [only] : data.friends.length === 1 ? [data.friends[0].id] : []);
  const [limitChoice, setLimitChoice] = useState<number | 'none' | 'custom'>(startLimit == null ? 'none' : LIMITS.includes(startLimit) ? startLimit : 'custom');
  const [customLimit, setCustomLimit] = useState(startLimit != null && !LIMITS.includes(startLimit) ? String(startLimit / 100) : '');
  const [daysChoice, setDaysChoice] = useState<number | null | 'custom'>(SHARE_DAYS.includes(startDays) ? startDays : 'custom');
  const [customDays, setCustomDays] = useState(startDays != null && !SHARE_DAYS.includes(startDays) ? String(startDays) : '');
  const [includeCvv, setIncludeCvv] = useState(editing?.includeCvv ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!card) return null;
  const limitMinor = limitChoice === 'none' ? null : limitChoice === 'custom' ? parseAmount(customLimit) : limitChoice;
  const days = daysChoice === 'custom' ? Number(customDays) : daysChoice;
  const badLimit = limitChoice === 'custom' && !limitMinor;
  const badDays = daysChoice === 'custom' && !(Number.isInteger(days) && (days as number) >= 1 && (days as number) <= MAX_DAYS);
  const people = picked.map((id) => data.friend(id)).filter((f) => f != null);
  const names = people.map((f) => f.name.split(' ')[0]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const share = async () => {
    if (!people.length || badLimit || badDays) return;
    setError(null);
    if (!(await confirm(`Share ${card.nickname} with ${names.join(', ')}`))) return;
    setBusy(true);
    try {
      await data.shareCard(card, people, { limitMinor, days, includeCvv });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t share the card.');
    } finally {
      setBusy(false);
    }
  };

  const label = !people.length ? 'Pick friends' : people.length === 1 ? `Share with ${names[0]}` : `Share with ${people.length} friends`;
  return (
    <Screen footer={<Button variant="primary" block label={label} disabled={!people.length || badLimit || badDays} busy={busy} onPress={share} />}>
      <TopBar back="Card" />
      <T variant="title" accessibilityRole="header">{editing ? `Sharing with ${data.friend(editing.friendId)?.name.split(' ')[0] ?? 'friend'}` : `Share ${card.nickname}`}</T>
      <View style={{ alignItems: 'center' }}>
        <CreditCardView {...card} width={240} />
      </View>

      <View style={{ gap: 8 }}>
        <T variant="label" color="inkMuted">With{data.friends.length > 1 && !only ? ' (pick as many as you like)' : ''}</T>
        {data.friends.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.friends.map((f) => (
              <Chip
                key={f.id}
                label={current.some((s) => s.friendId === f.id) ? `${f.name.split(' ')[0]} · shared` : f.name.split(' ')[0]}
                selected={picked.includes(f.id)}
                onPress={() => toggle(f.id)}
                left={<Avatar name={f.name} photo={f.photo} size={34} />}
              />
            ))}
          </View>
        ) : (
          <Notice tone="info" title="Add a friend first" body="Find them by name or email, or send an invite link." />
        )}
        {!only ? <Button variant="quiet" size="sm" icon="plus" label="Add a friend" onPress={() => router.push('/friend/add')} /> : null}
        {people.some((f) => current.some((s) => s.friendId === f.id)) ? (
          <T variant="caption" color="inkMuted">Friends it’s already shared with get the new terms; they keep the same card.</T>
        ) : null}
      </View>

      <View style={{ gap: 8 }}>
        <T variant="label" color="inkMuted">Limit per payment</T>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {LIMITS.map((l) => (
            <Chip key={l} label={formatMoney(l)} selected={limitChoice === l} onPress={() => setLimitChoice(l)} />
          ))}
          <Chip label="No limit" selected={limitChoice === 'none'} onPress={() => setLimitChoice('none')} />
          <Chip label="Other amount" selected={limitChoice === 'custom'} onPress={() => setLimitChoice('custom')} />
        </View>
        {limitChoice === 'custom' ? (
          <Field label="Limit (₹)" keyboardType="decimal-pad" value={customLimit} onChangeText={setCustomLimit} placeholder="15000" error={badLimit && customLimit ? 'Enter an amount' : null} />
        ) : null}
      </View>

      <View style={{ gap: 8 }}>
        <T variant="label" color="inkMuted">Access lasts</T>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {SHARE_DAYS.map((d) => (
            <Chip key={String(d)} label={daysLabel(d)} selected={daysChoice === d} onPress={() => setDaysChoice(d)} />
          ))}
          <Chip label="Other" selected={daysChoice === 'custom'} onPress={() => setDaysChoice('custom')} />
        </View>
        {daysChoice === 'custom' ? (
          <Field
            label="Number of days"
            keyboardType="number-pad"
            value={customDays}
            onChangeText={(v) => setCustomDays(v.replace(/\D/g, '').slice(0, 4))}
            placeholder="730"
            hint="730 is two years. Up to ten years."
            error={badDays && customDays ? `1 to ${MAX_DAYS} days` : null}
          />
        ) : null}
        <T variant="caption" color="inkMuted">You can stop sharing any time, whatever you choose here.</T>
      </View>

      <Panel padded={false}>
        <Row title="Ask me for every OTP" subtitle="Always on. You approve each payment." right={<T variant="label" color="vault">On</T>} />
        <Row
          last
          title="Include CVV"
          subtitle={card.cvv ? 'Most online checkouts need it' : 'No CVV saved for this card'}
          right={<Toggle label="Include CVV" value={includeCvv && !!card.cvv} onChange={(v) => card.cvv && setIncludeCvv(v)} />}
        />
      </Panel>
      {error ? <Notice tone="bad" icon="alert" title="Not shared with everyone" body={error} /> : null}
      <T variant="label" color="inkMuted" style={{ fontFamily: fonts.regular }}>
        The card is encrypted on your phone to each friend’s phone. The server relays it once and keeps only the terms. Anyone you share with could note the number, so share only with people you trust.
      </T>
    </Screen>
  );
}
