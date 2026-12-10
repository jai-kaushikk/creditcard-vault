import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { cardNumberInput, detectNetwork, digitsOnly, expiryInput, formatCardNumber, isExpired, luhnValid, maxDigits, normaliseExpiry } from '@/lib/cardNumber';
import { isWeb, notify, usePreventCapture } from '@/lib/platform';
import { useData } from '@/state/data';
import { useTheme } from '@/state/settings';
import { useVault, type Card } from '@/state/vault';
import { cardFaces, type CardFace } from '@/theme/tokens';
import { Notice } from './bits';
import { Button } from './Button';
import { CardScanner, canScanCards } from './CardScanner';
import { CardTapSheet, canTapCards } from './CardTapSheet';
import { CreditCardView } from './CreditCardView';
import { Field, Screen, Title, TopBar, type FieldInput } from './layout';
import { T } from './Text';

const FACES: CardFace[] = ['onyx', 'jade', 'brass', 'slate'];

/**
 * The card form: adds a card, or with `editing`, changes one of your own.
 * Edits also reach friends you've shared the card with.
 */
export function CardForm({ editing }: { editing?: Card }) {
  usePreventCapture(editing ? 'edit-card' : 'add-card');
  const { c } = useTheme();
  const vault = useVault();
  const data = useData();
  const [number, setNumber] = useState(editing?.number ?? '');
  const [expiry, setExpiry] = useState(editing?.expiry ?? '');
  const [cvv, setCvv] = useState(editing?.cvv ?? '');
  const [holder, setHolder] = useState(editing?.holder ?? '');
  const [nickname, setNickname] = useState(editing?.nickname ?? '');
  const [face, setFace] = useState<CardFace>(editing?.face ?? 'slate');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reader, setReader] = useState<'camera' | 'nfc' | null>(null);
  // Each field hands over to the next once it's complete.
  const expiryRef = useRef<FieldInput>(null);
  const cvvRef = useRef<FieldInput>(null);
  const holderRef = useRef<FieldInput>(null);
  const nicknameRef = useRef<FieldInput>(null);
  const onNumber = (v: string) => {
    const d = cardNumberInput(v);
    setNumber(d);
    if (d.length > number.length && d.length === maxDigits(detectNetwork(d)) && luhnValid(d)) expiryRef.current?.focus();
  };
  const onExpiry = (v: string) => {
    const next = expiryInput(v, expiry);
    setExpiry(next);
    if (next.length === 5 && next.length > expiry.length && normaliseExpiry(next)) cvvRef.current?.focus();
  };
  const onCvv = (v: string) => {
    const d = digitsOnly(v).slice(0, network === 'amex' ? 4 : 3);
    setCvv(d);
    if (d.length > cvv.length && d.length === (network === 'amex' ? 4 : 3)) holderRef.current?.focus();
  };
  const [filledBy, setFilledBy] = useState<'camera' | 'nfc' | null>(null);

  const digits = digitsOnly(number);
  const network = detectNetwork(digits);
  const exp = normaliseExpiry(expiry);
  const errors = {
    number: !digits.length
      ? 'Enter the card number.'
      : network !== 'other' && digits.length < maxDigits(network)
        ? `${network === 'amex' ? 'Amex' : 'This'} card number has ${maxDigits(network)} digits.`
        : !luhnValid(digits)
          ? 'That number doesn’t look right. Check the digits.'
          : null,
    // A card being edited may have lapsed; that's a reason to update it, not to block saving.
    expiry: !exp ? 'Use MM/YY.' : isExpired(exp) && !editing ? 'This card has expired.' : null,
    cvv: cvv && !/^\d{3,4}$/.test(cvv) ? 'CVV is 3 or 4 digits.' : null,
  };
  const valid = !errors.number && !errors.expiry && !errors.cvv;

  /** Fills the form from the camera or the chip; anything already typed in the name is kept. */
  const fill = (r: { number: string | null; expiry: string | null; holder: string | null }, by: 'camera' | 'nfc') => {
    setReader(null);
    if (r.number) setNumber(cardNumberInput(r.number));
    if (r.expiry) setExpiry(r.expiry);
    if (r.holder && !holder) setHolder(r.holder.replace(/\b(\w)(\w*)/g, (_m, a: string, b: string) => a + b.toLowerCase()));
    setFilledBy(by);
    setTouched(true);
    if (r.number && r.expiry) setTimeout(() => cvvRef.current?.focus(), 300);
  };

  const sharedWith = editing ? data.shares.filter((s) => s.cardId === editing.id).length : 0;

  const save = async () => {
    setTouched(true);
    if (!valid || !exp) return;
    setBusy(true);
    const details = {
      nickname: nickname.trim() || `${network === 'other' ? 'Card' : network[0].toUpperCase() + network.slice(1)} ••${digits.slice(-4)}`,
      network,
      number: digits,
      expiry: exp,
      cvv: cvv || undefined,
      holder: holder.trim() || undefined,
      face,
    };
    try {
      if (!editing) {
        const card = await vault.add(details);
        router.replace(`/card/${card.id}`);
        return;
      }
      // Same card (same id and card reference, so its ledger and shares stay attached), new details.
      const updated: Card = { ...editing, ...details };
      await vault.upsert(updated);
      if (sharedWith) {
        try {
          await data.updateSharedCopies(updated);
        } catch (e) {
          notify('Saved on this phone', `Friends you shared it with still have the old details: ${e instanceof Error ? e.message : 'couldn’t reach the server'}. Save again when you’re online.`);
        }
      }
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen footer={<Button variant="primary" block label={editing ? 'Save changes' : 'Save to vault'} busy={busy} onPress={save} />}>
        <TopBar back="Cancel" />
        <Title sub={editing && sharedWith ? `Changes also go to the ${sharedWith === 1 ? 'friend' : `${sharedWith} friends`} you share it with.` : undefined}>
          {editing ? 'Edit card' : 'Add a card'}
        </Title>
        {canScanCards || canTapCards ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {canScanCards ? <Button style={{ flex: 1 }} block icon="camera" label="Scan card" onPress={() => setReader('camera')} /> : null}
            {canTapCards ? <Button style={{ flex: 1 }} block icon="nfc" label="Tap card" onPress={() => setReader('nfc')} /> : null}
          </View>
        ) : null}
        {filledBy ? (
          <Notice
            tone="good"
            icon="check"
            title={filledBy === 'nfc' ? 'Read from the card’s chip' : 'Filled in from the camera'}
            body={filledBy === 'nfc' ? 'Add the CVV and name yourself if you want them saved; the chip doesn’t share them.' : 'Check the number and expiry against your card before you save.'}
          />
        ) : null}
        <View style={{ alignItems: 'center' }}>
          <CreditCardView
            nickname={nickname || 'New card'}
            network={network}
            number={digits.padEnd(16, '•')}
            expiry={exp ?? 'MM/YY'}
            holder={holder || undefined}
            face={face}
            revealed
          />
        </View>
        <Field
          label="Card number"
          mono
          keyboardType="number-pad"
          autoComplete="cc-number"
          textContentType="creditCardNumber"
          value={formatCardNumber(number)}
          onChangeText={onNumber}
          maxLength={formatCardNumber('9'.repeat(maxDigits(network))).length}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => expiryRef.current?.focus()}
          error={touched ? errors.number : null}
        />
        {editing && exp && isExpired(exp) ? <Notice tone="wait" icon="clock" title="This card has expired" body="If your bank sent a new one, scan or type its number and expiry." /> : null}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field ref={expiryRef} label="Valid thru" placeholder="MM/YY" keyboardType="number-pad" autoComplete="cc-exp" value={expiry} onChangeText={onExpiry} maxLength={5} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => cvvRef.current?.focus()} error={touched ? errors.expiry : null} />
          </View>
          <View style={{ flex: 1 }}>
            <Field ref={cvvRef} label={editing?.cvv ? 'CVV (clear to remove)' : 'CVV (optional)'} placeholder="•••" keyboardType="number-pad" autoComplete="cc-csc" secureTextEntry value={cvv} onChangeText={onCvv} maxLength={network === 'amex' ? 4 : 3} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => holderRef.current?.focus()} error={touched ? errors.cvv : null} />
          </View>
        </View>
        <Field ref={holderRef} label="Name on card (optional)" autoComplete="cc-name" value={holder} onChangeText={setHolder} autoCapitalize="words" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => nicknameRef.current?.focus()} />
        <Field ref={nicknameRef} label="Nickname" placeholder="HDFC Millennia" value={nickname} onChangeText={setNickname} returnKeyType="done" onSubmitEditing={save} />
        <View style={{ gap: 8 }}>
          <T variant="label" color="inkMuted">Card colour</T>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 12 }}>
            {FACES.map((f) => (
              <Pressable
                key={f}
                accessibilityRole="radio"
                accessibilityLabel={f}
                accessibilityState={{ selected: face === f }}
                onPress={() => setFace(f)}
                style={{ width: 56, height: 38, borderRadius: 6, backgroundColor: cardFaces[f], borderWidth: face === f ? 3 : 1, borderColor: face === f ? c.vault : c.line }}
              />
            ))}
          </View>
        </View>
        <T variant="label" color="inkMuted" style={{ fontFamily: 'SchibstedGrotesk_400Regular' }}>
          {isWeb
            ? 'Saved only in this browser, encrypted with a key the browser won’t export. CardVault’s servers never see it.'
            : 'Saved only on this phone, encrypted in the system keystore. CardVault’s servers never see it.'}
        </T>
      </Screen>
      {reader === 'camera' ? <CardScanner onClose={() => setReader(null)} onResult={(r) => fill(r, 'camera')} /> : null}
      {reader === 'nfc' ? <CardTapSheet onClose={() => setReader(null)} onResult={(r) => fill(r, 'nfc')} /> : null}
    </View>
  );
}
