import { formatMoney } from './money.ts';

// How a share's terms read on screen.

export const limitLabel = (limitMinor: number | null | undefined) =>
  limitMinor == null ? 'No limit' : `Up to ${formatMoney(limitMinor)}`;

/** "No end date", "Until 12 Dec", or with the year when it isn't this year. */
export function untilLabel(endsAt: string | null | undefined, now = new Date()) {
  if (!endsAt) return 'No end date';
  const d = new Date(endsAt);
  const opts: Intl.DateTimeFormatOptions = d.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' };
  return `Until ${d.toLocaleDateString('en-IN', opts)}`;
}

/** Preset lengths of access, in days; null is "until I stop it". */
export const SHARE_DAYS: (number | null)[] = [7, 30, 90, 365, null];

export const daysLabel = (days: number | null) =>
  days == null ? 'No end date' : days === 365 ? '1 year' : days % 365 === 0 ? `${days / 365} years` : days === 1 ? '1 day' : `${days} days`;
