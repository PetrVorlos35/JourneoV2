import { useEffect, useRef, useState } from 'react';
import { Search, Loader2, X, LocateFixed, SlidersHorizontal, MapPin } from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { PLACE_CATEGORIES, categoryLabelKey } from './placeConfig';
import { SuggestionSkeletonItems } from '../ui/Skeletons';

const SEARCH_DEBOUNCE_MS = 450;
const MIN_QUERY_LENGTH = 3;

/**
 * Horní lišta mapy: hledání místa (skok na výsledek + rovnou návrh na
 * uložení), tlačítko „moje poloha“ a filtry stavu/kategorie/výletu.
 * Filtry se schovávají pod přepínač, ať mapa zůstane vidět. Každá změna
 * platí hned; u hodnot jsou fasetové počty (`counts`, viz useMapWorkspace)
 * a hodnoty bez výsledku jsou vypnuté. Na mobilu má panel patičku
 * „Zobrazit N míst“, která ho zavře a ukáže seznam.
 *
 * Otevření panelu může řídit rodič (`open` + `onOpenChange`) — ten podle
 * něj skrývá řádek aktivních filtrů nad seznamem.
 */
const MapFilters = ({
  filters,
  onChange,
  onClear,
  counts = null,
  resultCount = 0,
  onApply,
  open,
  onOpenChange,
  trips = [],
  showTripFilter = true,
  onPickSearchResult,
  onLocate,
  isLocating = false,
}) => {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [localOpen, setLocalOpen] = useState(false);
  const isControlled = open !== undefined;
  const showFilters = isControlled ? open : localOpen;
  const setShowFilters = (next) => {
    const value = typeof next === 'function' ? next(showFilters) : next;
    if (!isControlled) setLocalOpen(value);
    onOpenChange?.(value);
  };
  const containerRef = useRef(null);
  const debounceRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setShowResults(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  const handleQueryChange = (value) => {
    setQuery(value);
    setShowResults(true);
    clearTimeout(debounceRef.current);

    if (value.trim().length < MIN_QUERY_LENGTH) {
      setResults([]);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        const data = await api.geo.search(value.trim(), i18n.language);
        setResults(data.results || []);
      } catch {
        setResults([]);
      } finally {
        setIsSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
  };

  const pickResult = (result) => {
    setShowResults(false);
    setQuery(result.name);
    onPickSearchResult(result);
  };

  const activeFilterCount =
    (filters.status ? 1 : 0) + (filters.category ? 1 : 0) + (filters.tripId ? 1 : 0);

  const chipClass = (active) =>
    `min-h-[44px] lg:min-h-[36px] px-3.5 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
      active
        ? 'bg-accent border-blue-600 text-white'
        : 'bg-white/80 dark:bg-white/5 border-default text-secondary hover:border-blue-400 disabled:hover:border-default'
    }`;

  // Počet u hodnoty filtru; bez dat (counts == null) se nic neukazuje ani nevypíná.
  const countOf = (dimension, value) => (counts ? counts[dimension]?.[value] ?? 0 : null);
  const withCount = (label, count) => (count == null ? label : `${label} (${count})`);
  // Aktivní hodnota zůstane klikací i s nulou, ať jde vždy zrušit.
  const isEmpty = (count, active) => count === 0 && !active;

  return (
    <div ref={containerRef} className="relative z-[600] space-y-2">
      <div className="flex items-center gap-2">
        {/* Hledání */}
        <div className="relative flex-1 min-w-0">
          <Search
            size={16}
            strokeWidth={2.5}
            aria-hidden="true"
            // z-10 + pointer-events-none: glass-card input má backdrop-blur
            // (vlastní stacking context) a jinak by lupu překreslil svým pozadím.
            className="absolute left-4 top-1/2 -translate-y-1/2 z-10 pointer-events-none text-gray-400"
          />
          <input
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onFocus={() => query.length >= MIN_QUERY_LENGTH && setShowResults(true)}
            placeholder={t('map.filters.searchPlaceholder')}
            aria-label={t('map.filters.searchPlaceholder')}
            className="w-full min-h-[44px] pl-11 pr-9 rounded-2xl glass-card border border-default text-base sm:text-[14px] font-medium text-primary placeholder:text-placeholder focus:outline-none focus:border-blue-500 transition-colors"
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center">
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                }}
                aria-label={t('friends.search.clear')}
                className="p-2 -m-2 text-gray-400 hover:text-red-500 transition-colors cursor-pointer"
              >
                <X size={15} strokeWidth={2.5} />
              </button>
            ) : null}
          </div>

          <AnimatePresence>
            {showResults && (results.length > 0 || isSearching) && (
              <motion.ul
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.18 }}
                className="absolute left-0 right-0 top-full mt-2 glass-card rounded-2xl border border-subtle shadow-2xl p-2 max-h-[300px] overflow-y-auto custom-scrollbar"
              >
                {isSearching && results.length === 0 && <SuggestionSkeletonItems rows={3} />}
                {results.map((result) => (
                  <li key={`${result.lat},${result.lng}`}>
                    <button
                      type="button"
                      onClick={() => pickResult(result)}
                      className="w-full min-h-[44px] text-left px-3 py-2.5 rounded-xl flex items-start gap-3 hover:bg-subtle transition-colors group cursor-pointer"
                    >
                      <MapPin
                        size={16}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-gray-400 group-hover:text-blue-500 transition-colors"
                      />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-bold text-primary truncate">
                          {result.name}
                        </span>
                        {result.address && (
                          <span className="block text-[11px] font-medium text-muted truncate">
                            {result.address}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>

        {/* Moje poloha */}
        <button
          type="button"
          onClick={onLocate}
          disabled={isLocating}
          aria-label={t('map.filters.locate')}
          title={t('map.filters.locate')}
          className="w-11 h-11 shrink-0 rounded-2xl glass-card border border-default flex items-center justify-center text-secondary hover:text-accent transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLocating ? (
            <Loader2 size={17} className="animate-spin" aria-hidden="true" />
          ) : (
            <LocateFixed size={17} strokeWidth={2.5} aria-hidden="true" />
          )}
        </button>

        {/* Přepínač filtrů */}
        <button
          type="button"
          onClick={() => setShowFilters((prev) => !prev)}
          aria-expanded={showFilters}
          aria-label={t('map.filters.toggle')}
          className={`relative w-11 h-11 shrink-0 rounded-2xl border flex items-center justify-center transition-colors cursor-pointer ${
            showFilters || activeFilterCount > 0
              ? 'bg-accent border-blue-600 text-white'
              : 'glass-card border-default text-secondary hover:text-blue-600'
          }`}
        >
          <SlidersHorizontal size={17} strokeWidth={2.5} aria-hidden="true" />
          {activeFilterCount > 0 && !showFilters && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-blue-600 text-[10px] font-extrabold leading-[18px] text-center shadow">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {showFilters && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="glass-card rounded-2xl border border-default p-3 space-y-3 max-h-[calc(100dvh-9rem)] overflow-y-auto custom-scrollbar lg:max-h-none lg:overflow-visible">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onChange({ ...filters, status: null })}
                  aria-pressed={!filters.status}
                  disabled={isEmpty(countOf('status', 'all'), !filters.status)}
                  className={chipClass(!filters.status)}
                >
                  {withCount(t('map.filters.all'), countOf('status', 'all'))}
                </button>
                {['visited', 'wishlist'].map((status) => {
                  const count = countOf('status', status);
                  const active = filters.status === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => onChange({ ...filters, status: active ? null : status })}
                      aria-pressed={active}
                      disabled={isEmpty(count, active)}
                      className={chipClass(active)}
                    >
                      {withCount(t(`map.statuses.${status}`), count)}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2">
                {/* eslint-disable-next-line no-unused-vars */}
                {PLACE_CATEGORIES.map(({ key, icon: Icon }) => {
                  const count = countOf('category', key);
                  const active = filters.category === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onChange({ ...filters, category: active ? null : key })}
                      aria-pressed={active}
                      disabled={isEmpty(count, active)}
                      className={`${chipClass(active)} inline-flex items-center gap-1.5`}
                    >
                      <Icon size={13} strokeWidth={2.5} aria-hidden="true" />
                      {withCount(t(categoryLabelKey(key)), count)}
                    </button>
                  );
                })}
              </div>

              {showTripFilter && trips.length > 0 && (
                <select
                  value={filters.tripId ?? ''}
                  onChange={(e) => onChange({ ...filters, tripId: e.target.value || null })}
                  aria-label={t('map.filters.tripLabel')}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-white dark:bg-white/5 border border-default text-base sm:text-[13px] font-semibold text-gray-700 dark:text-gray-200 focus:outline-none focus:border-blue-500 transition-colors cursor-pointer"
                >
                  <option value="">{withCount(t('map.filters.allTrips'), countOf('tripId', 'all'))}</option>
                  {trips.map((trip) => {
                    const count = countOf('tripId', String(trip.id));
                    return (
                      <option
                        key={trip.id}
                        value={trip.id}
                        disabled={isEmpty(count, String(filters.tripId) === String(trip.id))}
                      >
                        {withCount(trip.title, count)}
                      </option>
                    );
                  })}
                </select>
              )}

              {/* Patička: zrušení všech filtrů (jen když nějaký platí) a na
                  mobilu potvrzení s dopadem — zavře panel a ukáže seznam. */}
              {(activeFilterCount > 0 || onApply) && (
                <div className="flex items-center gap-2 pt-1">
                  {activeFilterCount > 0 && onClear && (
                    <button
                      type="button"
                      onClick={onClear}
                      className="min-h-[44px] lg:min-h-[36px] px-3 rounded-2xl text-[13px] font-semibold text-accent hover:bg-subtle transition-colors cursor-pointer"
                    >
                      {t('map.filters.clear')}
                    </button>
                  )}
                  {onApply && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowFilters(false);
                        onApply();
                      }}
                      className="lg:hidden ml-auto flex-1 min-h-[44px] px-4 rounded-2xl bg-accent hover:bg-accent-hover text-white text-[13px] font-semibold transition-colors cursor-pointer"
                    >
                      {t('map.filters.showResults', { count: resultCount })}
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default MapFilters;
