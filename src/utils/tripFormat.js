import { format, isSameMonth, isSameYear, isSameDay } from 'date-fns';
import { categorizeTrip, currentTripDay, daysUntilStart, tripDayCount } from './trip';

// Jednotný zápis termínu a stavu výletu. Karta v Moje výlety, karta na
// přehledu, hlavní karta i hlavička detailu musí stejný údaj psát stejně —
// dřív tu bylo „12. 12. – 18. 12. 2026“ vedle „12. pro – 18. pro 2026“.

const isEnglish = (locale) => String(locale || '').startsWith('en');

/**
 * Rozsah dat výletu.
 *   cs: „12.–18. 12. 2026“ · „28. 11. – 3. 12. 2026“ · „28. 12. 2026 – 3. 1. 2027“
 *   en: „Dec 12–18, 2026“ · „Nov 28 – Dec 3, 2026“ · „Dec 28, 2026 – Jan 3, 2027“
 * Jednodenní výlet je jen jedno datum.
 */
export const formatTripRange = (trip, locale = 'cs') => {
  if (!trip?.startDate || !trip?.endDate) return '';
  const start = new Date(trip.startDate);
  const end = new Date(trip.endDate);
  const en = isEnglish(locale);

  if (isSameDay(start, end)) {
    return en ? format(start, 'MMM d, yyyy') : format(start, 'd. M. yyyy');
  }
  if (isSameYear(start, end)) {
    if (isSameMonth(start, end)) {
      return en
        ? `${format(start, 'MMM d')}–${format(end, 'd, yyyy')}`
        : `${format(start, 'd.')}–${format(end, 'd. M. yyyy')}`;
    }
    return en
      ? `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`
      : `${format(start, 'd. M.')} – ${format(end, 'd. M. yyyy')}`;
  }
  return en
    ? `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`
    : `${format(start, 'd. M. yyyy')} – ${format(end, 'd. M. yyyy')}`;
};

/** 'ongoing' | 'upcoming' | 'past' — jediný zdroj pravdy je categorizeTrip. */
export const tripStatus = (trip) => categorizeTrip(trip);

/**
 * Text stavového štítku:
 *   probíhající → „Probíhá · den 3 z 7“
 *   nadcházející → „Začíná dnes“ / „Začíná zítra“ / „Za 7 dní“
 *   minulé → „Minulé“
 */
export const tripStatusLabel = (trip, t) => {
  const status = tripStatus(trip);
  if (status === 'ongoing') {
    return t('allTrips.status.ongoing', { day: currentTripDay(trip), total: tripDayCount(trip) });
  }
  if (status === 'upcoming') {
    const days = daysUntilStart(trip);
    if (days <= 0) return t('allTrips.status.today');
    if (days === 1) return t('allTrips.status.tomorrow');
    return t('allTrips.startsIn', { count: days });
  }
  return t('allTrips.filter.past');
};

/** Barvy štítku podle stavu (stejné na kartách i v detailu). */
export const TRIP_STATUS_CHIP = {
  ongoing: 'bg-success-wash text-success',
  upcoming: 'bg-active text-active',
  past: 'bg-subtle text-secondary',
};

/** Barva samotného textu stavu, když stojí v řádku bez podkladu. */
export const TRIP_STATUS_TEXT = {
  ongoing: 'text-success',
  upcoming: 'text-accent',
  past: 'text-muted',
};
