import { useLocalSearchParams } from 'expo-router';
import { Notice } from '@/components/bits';
import { CardForm } from '@/components/CardForm';
import { Screen, TopBar } from '@/components/layout';
import { useVault } from '@/state/vault';

export default function EditCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { cards } = useVault();
  const card = cards.find((c) => c.id === id);
  // Only your own cards: a card a friend shared is theirs to change.
  if (!card || card.source !== 'own') {
    return (
      <Screen>
        <TopBar back="Back" />
        <Notice tone="info" title={card ? 'Only the owner can edit this card' : 'This card isn’t on this device any more.'} body={card ? 'Changes they make reach you automatically.' : undefined} />
      </Screen>
    );
  }
  return <CardForm editing={card} />;
}
