// Návrat z detailu výletu zpět do Moje výlety: hledání, filtr i řazení žijí
// v URL (?q=&status=&sort=), takže stačí si zapamatovat query a výlet, ze
// kterého uživatel odešel (kvůli scrollu zpět na jeho kartu).

const KEY = 'journeo.allTrips.return';

const safeSearch = (search) => (typeof search === 'string' && search.startsWith('?') ? search : '');

export const rememberAllTripsReturn = (tripId, search) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ tripId: String(tripId), search: safeSearch(search) }));
  } catch { /* soukromé okno / zablokované úložiště — návrat jen bez filtrů */ }
};

export const readAllTripsReturn = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return saved && typeof saved === 'object' ? { tripId: String(saved.tripId || ''), search: safeSearch(saved.search) } : null;
  } catch {
    return null;
  }
};

export const clearAllTripsReturn = () => {
  try { sessionStorage.removeItem(KEY); } catch { /* nic */ }
};

/**
 * Query, se kterou se má detail výletu vrátit do Moje výlety. Přednost má
 * stav předaný odkazem, záloha je sessionStorage (jen pro tentýž výlet).
 */
export const allTripsBackSearch = (tripId, locationState) => {
  if (typeof locationState?.allTripsSearch === 'string') return safeSearch(locationState.allTripsSearch);
  const saved = readAllTripsReturn();
  return saved && saved.tripId === String(tripId) ? saved.search : '';
};
