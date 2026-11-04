import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Avatar, Chip, Notice, Panel, Row, Toggle } from '@/components/bits';
import { Button } from '@/components/Button';
import { Field, Screen, Title, TopBar } from '@/components/layout';
import { T } from '@/components/Text';
import type { SplitPart } from '@/lib/api';
import { equalParts, formatMoney, parseAmount } from '@/lib/money';
import { useData } from '@/state/data';
import { fonts } from '@/theme/tokens';

export default function AddExpense() {
  const { friend: start } = useLocalSearchParams<{ friend?: string }>();
  const data = useData();
  const [description, setDescription] = useState('');
  const [total, setTotal] = useState('');
  const [payer, setPayer] = useState<string>('me');
  const [withIds, setWithIds] = useState<string[]>(start ? [start] : []);
  const [includeMe, setIncludeMe] = useState(true);
  const [mode, setMode] = useState<'equal' | 'custom'>('equal');
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [myShare, setMyShare] = useState<'half' | 'all' | 'other'>('half');
  const [myOther, setMyOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalMinor = parseAmount(total) ?? 0;
  const first = (id: string) => data.friend(id)?.name.split(' ')[0] ?? 'Friend';
  const toggle = (id: string) => setWithIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  // What gets recorded: who owes whom, and how much.
  let parts: SplitPart[] = [];
  let problem: string | null = null;
  if (payer === 'me') {
    if (mode === 'equal') {
      const shares = equalParts(totalMinor, withIds.length + (includeMe ? 1 : 0));
      // My own part (the last one) isn't recorded: I paid it.
      parts = withIds.map((id, i) => ({ userId: id, amountMinor: shares[i] ?? 0 }));
    } else {
      parts = withIds.map((id) => ({ userId: id, amountMinor: parseAmount(custom[id] ?? '') ?? 0 }));
      const sum = parts.reduce((a, p) => a + p.amountMinor, 0);
      if (totalMinor && sum > totalMinor) problem = `Their parts add up to ${formatMoney(sum)}, more than the ${formatMoney(totalMinor)} you paid.`;
    }
    if (!withIds.length) problem = 'Pick who you’re splitting with.';
  } else {
    const mine = myShare === 'half' ? equalParts(totalMinor, 2)[1] : myShare === 'all' ? totalMinor : parseAmount(myOther) ?? 0;
    if (myShare === 'other' && mine > totalMinor) problem = `Your part can’t be more than ${formatMoney(totalMinor)}.`;
    parts = [{ userId: 'me', amountMinor: mine }];
  }
  const ready = description.trim() && totalMinor > 0 && parts.length && parts.every((p) => p.amountMinor > 0) && !problem;

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await data.addSplit({ description: description.trim(), paidBy: payer, parts });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t add it.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button variant="primary" block label="Add expense" disabled={!ready} busy={busy} onPress={save} />}>
      <TopBar back="Back" />
      <Title sub="Put an expense straight on friends, no OTP request needed. It counts right away; they can dispute it if it’s wrong.">Add an expense</Title>
      {data.friends.length === 0 ? <Notice tone="info" title="Add a friend first" body="Expenses are split with friends on CardVault." /> : null}

      <Field label="What for?" value={description} onChangeText={setDescription} placeholder="Dinner at Toit" maxLength={80} />
      <Field label="Total (₹)" keyboardType="decimal-pad" value={total} onChangeText={setTotal} placeholder="3000" />

      <View style={{ gap: 8 }}>
        <T variant="label" color="inkMuted">Who paid?</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="You" selected={payer === 'me'} onPress={() => setPayer('me')} />
          {data.friends.map((f) => (
            <Chip key={f.id} label={first(f.id)} selected={payer === f.id} onPress={() => setPayer(f.id)} left={<Avatar name={f.name} photo={f.photo} size={28} />} />
          ))}
        </View>
      </View>

      {payer === 'me' ? (
        <>
          <View style={{ gap: 8 }}>
            <T variant="label" color="inkMuted">Split with</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {data.friends.map((f) => (
                <Chip key={f.id} label={first(f.id)} selected={withIds.includes(f.id)} onPress={() => toggle(f.id)} left={<Avatar name={f.name} photo={f.photo} size={28} />} />
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Equally" selected={mode === 'equal'} onPress={() => setMode('equal')} />
            <Chip label="Different amounts" selected={mode === 'custom'} onPress={() => setMode('custom')} />
          </View>
          {mode === 'equal' ? (
            <Panel padded={false}>
              <Row last title="Include my part" subtitle={includeMe ? 'Split between them and you' : 'They cover the whole amount'} right={<Toggle label="Include my part" value={includeMe} onChange={setIncludeMe} />} />
            </Panel>
          ) : (
            withIds.map((id) => (
              <Field key={id} label={`${first(id)}’s part (₹)`} keyboardType="decimal-pad" value={custom[id] ?? ''} onChangeText={(v) => setCustom((c) => ({ ...c, [id]: v }))} />
            ))
          )}
        </>
      ) : (
        <View style={{ gap: 8 }}>
          <T variant="label" color="inkMuted">Your part</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Half" selected={myShare === 'half'} onPress={() => setMyShare('half')} />
            <Chip label="All of it" selected={myShare === 'all'} onPress={() => setMyShare('all')} />
            <Chip label="Other amount" selected={myShare === 'other'} onPress={() => setMyShare('other')} />
          </View>
          {myShare === 'other' ? <Field label="Your part (₹)" keyboardType="decimal-pad" value={myOther} onChangeText={setMyOther} /> : null}
        </View>
      )}

      {totalMinor > 0 && parts.length && !problem ? (
        <Panel style={{ gap: 6 }}>
          <T variant="caption" color="inkMuted" style={{ letterSpacing: 0.7, fontFamily: fonts.semibold }}>WHAT GETS RECORDED</T>
          {parts.map((p) => (
            <T key={p.userId} variant="body">
              {p.userId === 'me' ? `You owe ${first(payer)} ${formatMoney(p.amountMinor)}` : `${first(p.userId)} owes you ${formatMoney(p.amountMinor)}`}
            </T>
          ))}
        </Panel>
      ) : null}
      {problem && totalMinor > 0 ? <Notice tone="wait" icon="alert" title={problem} /> : null}
      {error ? <Notice tone="bad" icon="alert" title="Not added" body={error} /> : null}
    </Screen>
  );
}
