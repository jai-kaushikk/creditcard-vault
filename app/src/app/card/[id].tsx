import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Avatar, Notice, Panel, Row, StatusBadge } from '@/components/bits';
import { Button } from '@/components/Button';
import { CreditCardView } from '@/components/CreditCardView';
import { Screen, TopBar } from '@/components/layout';
import { LedgerList, LedgerRow } from '@/components/rows';
import { T } from '@/components/Text';
import { formatCardNumber, NETWORK_LABEL } from '@/lib/cardNumber';
import { counterparty } from '@/lib/ledger';
import { useData } from '@/state/data';
import { useLock } from '@/state/lock';
import { useVault } from '@/state/vault';
import { fonts } from '@/theme/tokens';
import { confirmAction, isWeb, notify, usePreventCapture } from '@/lib/platform';
import { limitLabel, untilLabel } from '@/lib/shareTerms';
import type { OutgoingShare } from '@/state/data';

const REVEAL_MS = 30_000;

export default function CardDetail() {
  usePreventCapture('card-detail');
  const { id } = useLocalSearchParams<{ id: string }>();
  const { cards, removeCard } = useVault();
  const data = useData();
  const { confirm } = useLock();
  const [revealed, setRevealed] = useState(false);
  const card = cards.find((c) => c.id === id);

  // Hide the number again after 30 seconds.
  useEffect(() => {
    if (!revealed) return;
    const t = setTimeout(() => setRevealed(false), REVEAL_MS);
    return () => clearTimeout(t);
  }, [revealed]);

  if (!card) {
    return (
      <Screen>
        <TopBar back="Vault" />
        <Notice tone="info" title="This card isn’t on this device any more." />
      </Screen>
    );
  }

  const shares = data.shares.filter((s) => s.cardId === card.id);
  const sharedNames = shares.map((s) => data.friend(s.friendId)?.name.split(' ')[0]).filter(Boolean);
  const recent = data.txns.filter((t) => t.cardRef === card.cardRef).slice(0, 5);

  const toggleReveal = async () => {
    if (revealed) return setRevealed(false);
    if (await confirm('Show the card number')) setRevealed(true);
  };
  const copy = async () => {
    if (!(await confirm('Copy card details'))) return;
    await Clipboard.setStringAsync(`${formatCardNumber(card.number)}  ${card.expiry}`);
    notify('Copied', 'Card number and expiry are on the clipboard. Clear it after you paste.');
  };
  // The form shows the full number, so it asks for the same unlock as Reveal.
  const editIt = async () => {
    if (await confirm('Edit card details')) router.push(`/card/edit/${card.id}`);
  };
  const stop = async (s: OutgoingShare) => {
    const name = data.friend(s.friendId)?.name.split(' ')[0] ?? 'them';
    const ok = await confirmAction(`Stop sharing with ${name}?`, `${name} can’t ask for OTPs on ${card.nickname} any more, and the card is removed from their phone the next time it syncs.`, 'Stop sharing', true);
    if (!ok) return;
    try {
      await data.stopSharing(s.id);
    } catch (e) {
      notify('Couldn’t stop sharing', e instanceof Error ? e.message : 'Check your connection and try again.');
    }
  };
  const removeIt = async () => {
    const own = card.source === 'own';
    const ok = await confirmAction(
      own ? `Remove ${card.nickname}?` : `Give ${card.nickname} back?`,
      own
        ? shares.length
          ? 'It’s deleted from this device, and sharing stops for everyone you shared it with.'
          : 'It’s deleted from this device.'
        : `It’s removed from this device and ${card.sharedBy?.name ?? 'the owner'} sees you gave it back.`,
      own ? 'Remove' : 'Give back',
      true,
    );
    if (!ok) return;
    try {
      if (own) {
        for (const s of shares) await data.stopSharing(s.id);
        await removeCard(card.id);
      } else {
        await data.giveBackCard(card);
      }
      router.back();
    } catch (e) {
      notify('Couldn’t remove it', e instanceof Error ? e.message : 'Check your connection and try again.');
    }
  };

  return (
    <Screen>
      <TopBar
        back="Vault"
        right={
          card.source === 'own' ? (
            <Button variant="glass" size="sm" icon="edit" label="Edit" onPress={editIt} />
          ) : (
            <T variant="label" color="inkMuted">{NETWORK_LABEL[card.network]} · Credit</T>
          )
        }
      />
      <T variant="title" accessibilityRole="header">{card.nickname}</T>
      <View style={{ alignItems: 'center' }}>
        <CreditCardView {...card} revealed={revealed} tag={sharedNames.length ? `Shared with ${sharedNames.length > 2 ? `${sharedNames.length} friends` : sharedNames.join(' & ')}` : null} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} block icon={revealed ? 'eyeOff' : 'eye'} label={revealed ? 'Hide' : 'Reveal'} onPress={toggleReveal} />
        <Button style={{ flex: 1 }} block icon="copy" label="Copy" onPress={copy} />
      </View>
      <T variant="caption" color="inkMuted" style={{ textAlign: 'center', marginTop: -8 }}>{isWeb ? 'Hides again after 30 seconds' : 'Biometrics required · hides again after 30 seconds'}</T>

      <Panel padded={false}>
        <Row title="Valid thru" right={<T variant="label">{card.expiry}</T>} />
        <Row title="CVV" right={<T variant="label" style={{ fontFamily: fonts.mono }}>{card.cvv ? (revealed ? card.cvv : '•••') : 'Not saved'}</T>} />
        <Row last title="Card holder" right={<T variant="label">{card.holder ?? '—'}</T>} />
      </Panel>

      {card.source === 'own' ? (
        <>
          <T variant="headline" accessibilityRole="header" style={{ marginTop: 8 }}>Sharing</T>
          {shares.length ? (
            <Panel style={{ gap: 14 }}>
              {shares.map((sh) => {
                const f = data.friend(sh.friendId);
                return (
                  <View key={sh.id} style={{ gap: 10 }}>
                    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                      <Avatar name={f?.name ?? 'Friend'} photo={f?.photo} />
                      <View style={{ flex: 1 }}>
                        <T variant="body" style={{ fontFamily: fonts.semibold }}>{f?.name ?? 'A former friend'}</T>
                        <T variant="label" color="inkMuted" style={{ fontFamily: fonts.regular }}>
                          {untilLabel(sh.endsAt)} · {limitLabel(sh.limitMinor).toLowerCase()} a payment
                        </T>
                      </View>
                      <StatusBadge status="shared" />
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Button style={{ flex: 1 }} block size="sm" label="Edit" onPress={() => router.push({ pathname: '/share/[cardId]', params: { cardId: card.id, friend: sh.friendId } })} />
                      <Button style={{ flex: 1 }} block size="sm" variant="danger" label="Stop sharing" onPress={() => stop(sh)} />
                    </View>
                  </View>
                );
              })}
              <Button variant="quiet" size="sm" icon="share" label="Share with more friends" onPress={() => router.push(`/share/${card.id}`)} />
            </Panel>
          ) : (
            <Panel style={{ gap: 12 }}>
              <T variant="body" color="inkMuted">Not shared. Friends you share with ask you for the OTP on every payment.</T>
              <Button variant="primary" size="sm" icon="share" label="Share this card" onPress={() => router.push(`/share/${card.id}`)} />
            </Panel>
          )}
        </>
      ) : (
        <Panel style={{ gap: 12 }}>
          <T variant="body">Shared by {card.sharedBy?.name} · {limitLabel(card.sharedBy?.limitMinor).toLowerCase()} a payment · {untilLabel(card.sharedBy?.endsAt).toLowerCase()}</T>
          <Button variant="primary" size="sm" label="Pay with this card" onPress={() => router.push(`/pay/${card.id}`)} />
        </Panel>
      )}

      {recent.length ? (
        <>
          <T variant="headline" accessibilityRole="header" style={{ marginTop: 8 }}>Recent on this card</T>
          <LedgerList>
            {recent.map((t, i) => (
              <LedgerRow key={t.id} txn={t} me={data.me} friendName={data.friend(counterparty(t, data.me))?.name.split(' ')[0] ?? 'Friend'} last={i === recent.length - 1} />
            ))}
          </LedgerList>
        </>
      ) : null}

      <Button variant="quiet" block icon="trash" label={card.source === 'own' ? 'Remove card from this device' : 'Give this card back'} onPress={removeIt} />
    </Screen>
  );
}
