import { useEffect, useMemo, useRef } from 'react';
import { Trash2, Search, Filter, X, ChevronRight, ArrowUpDown } from 'lucide-react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { tripStatus } from '../../utils/tripFormat';
import { normalize } from '../../utils/fuzzy';
import { rememberAllTripsReturn, readAllTripsReturn, clearAllTripsReturn } from '../../utils/allTripsReturn';
import EmptyShowcase, { PreviewPaper, PlanFirstTripButton } from './EmptyShowcase';
import TripCard from './overview/TripCard';

// Ukázka seznamu výletů pro prázdný stav.
const SAMPLE_TRIPS = [
  { id: 'upcoming', dot: 'bg-blue-500', chip: 'bg-active text-active' },
  { id: 'ongoing', dot: 'bg-emerald-500', chip: 'bg-success-wash text-success' },
  { id: 'past', dot: 'bg-gray-400', chip: 'bg-subtle text-secondary' },
];

const TripsPreview = ({ t }) => (
  <PreviewPaper>
    <ul className="mt-3 divide-y divide-gray-100 dark:divide-white/5">
      {SAMPLE_TRIPS.map((trip) => (
        <li key={trip.id} className="flex items-center gap-3 py-3">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${trip.dot}`} />
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-semibold text-primary truncate">{t(`allTrips.noTrips.samples.${trip.id}.title`)}</span>
            <span className="block text-[12px] font-medium text-muted truncate">{t(`allTrips.noTrips.samples.${trip.id}.meta`)}</span>
          </span>
          <span className={`shrink-0 text-[12px] font-semibold px-2.5 py-1 rounded-full ${trip.chip}`}>
            {t(`allTrips.noTrips.samples.${trip.id}.status`)}
          </span>
        </li>
      ))}
    </ul>
  </PreviewPaper>
);

const STATUSES = ['all', 'ongoing', 'upcoming', 'past'];
const SORTS = ['date-desc', 'date-asc', 'name-asc'];
const DEFAULT_STATUS = 'all';
const DEFAULT_SORT = 'date-desc';

// Hledá se v názvu i v místech jednotlivých dnů (výlet nemá samostatné pole
// „destinace“, místo se píše ke dnům programu). Bez diakritiky a velikosti
// písmen, stejně jako Spotlight.
const matchesQuery = (trip, q) => {
  if (!q) return true;
  if (normalize(trip.title).includes(q)) return true;
  return (trip.activities || []).some((a) => a.location && normalize(a.location).includes(q));
};

const AllTrips = ({ trips, onDeleteTrip }) => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigationType = useNavigationType();

  // Hledání, filtr i řazení žijí v URL — po návratu z detailu (odkazem
  // i tlačítkem Zpět) zůstanou. Výchozí hodnoty se do URL nepíšou.
  const [searchParams, setSearchParams] = useSearchParams();
  const searchQuery = searchParams.get('q') || '';
  const statusParam = searchParams.get('status');
  const statusFilter = STATUSES.includes(statusParam) ? statusParam : DEFAULT_STATUS;
  const sortParam = searchParams.get('sort');
  const sortBy = SORTS.includes(sortParam) ? sortParam : DEFAULT_SORT;

  const setParam = (key, value, fallback = '') => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (!value || value === fallback) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });
  };
  const setSearchQuery = (value) => setParam('q', value);
  const setStatusFilter = (value) => setParam('status', value, DEFAULT_STATUS);
  const setSortBy = (value) => setParam('sort', value, DEFAULT_SORT);
  const clearFilters = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('q');
      next.delete('status');
      return next;
    }, { replace: true });
  };

  const q = normalize(searchQuery.trim());

  const { filteredTrips, statusCounts, totalCounts } = useMemo(() => {
    const totals = { all: trips.length, ongoing: 0, upcoming: 0, past: 0 };
    const counts = { all: 0, ongoing: 0, upcoming: 0, past: 0 };
    const withStatus = trips.map((trip) => ({ trip, status: tripStatus(trip) }));
    const matched = [];
    for (const item of withStatus) {
      totals[item.status] += 1;
      if (!matchesQuery(item.trip, q)) continue;
      counts.all += 1;
      counts[item.status] += 1;
      if (statusFilter === 'all' || item.status === statusFilter) matched.push(item.trip);
    }
    matched.sort((a, b) => {
      switch (sortBy) {
        case 'date-asc':  return new Date(a.startDate) - new Date(b.startDate);
        case 'name-asc':  return a.title.localeCompare(b.title);
        default:          return new Date(b.startDate) - new Date(a.startDate);
      }
    });
    return { filteredTrips: matched, statusCounts: counts, totalCounts: totals };
  }, [trips, q, statusFilter, sortBy]);

  const hasActiveFilters = !!searchQuery || statusFilter !== DEFAULT_STATUS;

  // Prázdné kategorie nenabízíme (mobil i desktop) — volba, která vždy
  // vrátí nic, jen zabírá místo. Aktivní filtr zůstane vidět vždycky.
  // Počet v závorce odpovídá aktuálnímu hledání.
  const statusOptions = STATUSES.filter((key) => key === 'all' || totalCounts[key] > 0 || key === statusFilter);
  const statusOptionLabel = (key) => `${t(`allTrips.filter.${key}`)} (${statusCounts[key]})`;

  // Návrat z detailu: posun zpátky na kartu, ze které uživatel odešel.
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current || trips.length === 0) return;
    restoredRef.current = true;
    const saved = readAllTripsReturn();
    const cameBack = navigationType === 'POP' || location.state?.restoreTrip;
    if (!saved?.tripId || !cameBack) return;
    clearAllTripsReturn();
    requestAnimationFrame(() => {
      const card = document.querySelector(`[data-trip-id="${CSS.escape(saved.tripId)}"]`);
      card?.scrollIntoView({ block: 'center' });
    });
  }, [trips.length, navigationType, location.state]);

  const openTrip = (tripId) => () => rememberAllTripsReturn(tripId, location.search);
  const linkState = { allTripsSearch: location.search };

  const sortSelectOptions = (
    <>
      <option value="date-desc">{t('allTrips.sort.dateDesc')}</option>
      <option value="date-asc">{t('allTrips.sort.dateAsc')}</option>
      <option value="name-asc">{t('allTrips.sort.nameAz')}</option>
    </>
  );

  const emptyReason = (() => {
    const status = t(`allTrips.filter.${statusFilter}`);
    const query = searchQuery.trim();
    if (query && statusFilter !== DEFAULT_STATUS) return t('allTrips.empty.queryAndStatus', { query, status });
    if (query) return t('allTrips.empty.query', { query });
    return t('allTrips.empty.status', { status });
  })();

  const clearButton = (className) => (
    <button
      type="button"
      onClick={clearFilters}
      className={className}
    >
      <X size={16} strokeWidth={2.5} aria-hidden="true" /> {t('allTrips.filter.clear')}
    </button>
  );

  return (
    <div className="space-y-4 md:space-y-8 w-full pb-6 md:pb-10">
      <div className="flex items-center md:items-end justify-between gap-4">
        <div className="space-y-1 sm:space-y-2 min-w-0">
          <p className="hidden sm:block text-[13px] text-muted font-medium">{t('allTrips.subtitle')}</p>
          <h1 className="text-[28px] sm:text-4xl text-primary tracking-tight font-bold truncate">{t('allTrips.title')}</h1>
        </div>
        <Link
          to="/dashboard/trash"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-[13px] font-semibold text-muted hover:text-primary hover:bg-subtle rounded-xl px-3 -mr-3 md:mr-0 transition-all shrink-0"
        >
          <Trash2 size={15} strokeWidth={2.5} aria-hidden="true" /> {t('allTrips.trash')}
        </Link>
      </div>

      {/* Filter Bar — bez výletů nemá co filtrovat */}
      {/* Mobil: hledání, pod ním stavové štítky s počty (jeden tap místo
          rozbalovacího menu) a řazení jako hlavička seznamu. */}
      {trips.length > 0 && (
        <div className="md:hidden space-y-3">
          <div className="relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              placeholder={t('allTrips.search.placeholder')}
              aria-label={t('allTrips.search.placeholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-12 pl-11 pr-4 bg-page border border-default rounded-2xl focus:outline-none focus:border-blue-500/40 focus:ring-4 focus:ring-blue-500/15 transition-colors font-medium text-base text-primary placeholder:text-placeholder"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4" role="group" aria-label={t('allTrips.filter.label')}>
            {statusOptions.map((key) => {
              const active = statusFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  aria-pressed={active}
                  className={`shrink-0 inline-flex items-center gap-1 min-h-[44px] px-3.5 rounded-full text-[13px] font-semibold border transition-colors active:scale-[0.97] cursor-pointer ${
                    active
                      ? 'bg-active text-active border-blue-200 dark:border-blue-400/30'
                      : 'bg-page border-gray-200/80 dark:border-white/10 text-soft'
                  }`}
                >
                  {t(`allTrips.filter.${key}`)}
                  <span className={`tabular-nums ${active ? '' : 'text-muted'}`}>({statusCounts[key]})</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-[13px] font-semibold text-muted" aria-live="polite">
              {t('allTrips.count', { count: filteredTrips.length })}
            </p>
            <div className="flex items-center gap-1">
              {hasActiveFilters && clearButton('inline-flex items-center gap-1 min-h-[44px] px-2 text-[13px] font-semibold text-muted hover:text-primary transition-colors cursor-pointer')}
              <label className="relative inline-flex items-center">
                <span className="sr-only">{t('allTrips.sort.label')}</span>
                <ArrowUpDown size={14} className="absolute left-0 text-gray-400 pointer-events-none" aria-hidden="true" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="appearance-none bg-transparent pl-5 pr-5 min-h-[44px] text-[13px] font-semibold text-primary focus:outline-none cursor-pointer"
                >
                  {sortSelectOptions}
                </select>
                <ChevronRight size={13} strokeWidth={2.5} className="absolute right-0 rotate-90 text-gray-400 pointer-events-none" aria-hidden="true" />
              </label>
            </div>
          </div>
        </div>
      )}

      {trips.length > 0 && (
      <div className="hidden md:flex glass-card p-4 rounded-2xl flex-row items-center gap-4">
        <div className="relative flex-1">
          <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
            <Search size={18} className="text-gray-400" aria-hidden="true" />
          </div>
          <input
            type="search"
            placeholder={t('allTrips.search.placeholder')}
            aria-label={t('allTrips.search.placeholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-gray-100/50 dark:bg-white/5 border border-gray-200/50 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all font-medium text-base sm:text-[14px]"
          />
        </div>

        <div className="flex flex-row items-center gap-4 w-auto">
          {/* Status filter */}
          <div className="relative">
            <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
              <Filter size={16} className="text-gray-400" aria-hidden="true" />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={t('allTrips.filter.label')}
              className="pl-9 pr-10 py-2.5 bg-gray-100/50 dark:bg-white/5 border border-gray-200/50 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all font-medium text-base sm:text-[14px] appearance-none cursor-pointer h-full w-full sm:w-auto"
            >
              {statusOptions.map((key) => (
                <option key={key} value={key}>{statusOptionLabel(key)}</option>
              ))}
            </select>
            <ChevronRight size={14} strokeWidth={2.5} className="absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-gray-400 pointer-events-none" aria-hidden="true" />
          </div>

          <p className="text-[13px] font-semibold text-muted whitespace-nowrap tabular-nums" aria-live="polite">
            {t('allTrips.count', { count: filteredTrips.length })}
          </p>

          {/* Sort */}
          <div className="relative">
            <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
              <ArrowUpDown size={16} className="text-gray-400" aria-hidden="true" />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label={t('allTrips.sort.label')}
              className="pl-9 pr-10 py-2.5 bg-gray-100/50 dark:bg-white/5 border border-gray-200/50 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all font-medium text-base sm:text-[14px] appearance-none cursor-pointer h-full w-full sm:w-auto"
            >
              {sortSelectOptions}
            </select>
            <ChevronRight size={14} strokeWidth={2.5} className="absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-gray-400 pointer-events-none" aria-hidden="true" />
          </div>

          {hasActiveFilters && clearButton('flex items-center justify-center gap-1.5 text-sm font-semibold text-muted hover:text-primary hover:bg-subtle rounded-xl px-4 py-2.5 transition-all shrink-0 cursor-pointer')}
        </div>
      </div>
      )}

      {/* Grid */}
      {trips.length === 0 ? (
        <EmptyShowcase
          title={t('allTrips.noTrips.title')}
          lead={t('allTrips.noTrips.description')}
          actions={<PlanFirstTripButton />}
          preview={<TripsPreview t={t} />}
        />
      ) : filteredTrips.length === 0 ? (
        <div className="py-14 sm:py-20 text-center glass-card rounded-[2rem] flex flex-col items-center justify-center space-y-4 shadow-none px-4">
          <p className="text-2xl text-primary font-bold tracking-tight">{t('allTrips.empty.title')}</p>
          <p className="text-[15px] text-muted font-medium max-w-md break-words">
            {emptyReason} {t('allTrips.empty.hint')}
          </p>
          {clearButton('inline-flex items-center gap-2 rounded-2xl px-5 min-h-[44px] bg-page border border-gray-200/80 dark:border-white/10 text-[14px] font-semibold text-primary hover:bg-field active:scale-[0.97] transition-all cursor-pointer')}
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-6">
          {filteredTrips.map((trip) => (
            <li key={trip.id} className="min-w-0">
              <TripCard
                trip={trip}
                from="all"
                query={searchQuery}
                linkState={linkState}
                onOpen={openTrip(trip.id)}
                onDeleteTrip={onDeleteTrip}
                mobileDelete
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AllTrips;
