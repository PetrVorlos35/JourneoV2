import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { activeFilterItems } from './placeConfig';

/**
 * Řádek aktivních filtrů: každý štítek jde zrušit křížkem, vedle „Zrušit
 * filtry“. Bez aktivního filtru se nevykreslí vůbec.
 */
const ActiveFilters = ({ filters, trips = [], places = [], onChange, onClear, showClear = true, className = '' }) => {
  const { t } = useTranslation();
  const items = activeFilterItems(filters, trips, t, places);
  if (items.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <span className="sr-only">{t('map.filters.activeLabel')}</span>
      {items.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange({ ...filters, [key]: null })}
          aria-label={t('map.filters.remove', { label })}
          className="min-h-[44px] lg:min-h-[36px] max-w-full pl-3.5 pr-2.5 rounded-full inline-flex items-center gap-1.5 bg-active border border-blue-200 dark:border-blue-500/30 text-active text-[12px] font-semibold hover:border-blue-400 transition-colors cursor-pointer"
        >
          <span className="truncate">{label}</span>
          <X size={14} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
        </button>
      ))}
      {showClear && (
        <button
          type="button"
          onClick={onClear}
          className="min-h-[44px] lg:min-h-[36px] px-2 rounded-xl text-[12px] font-semibold text-accent hover:underline underline-offset-2 cursor-pointer"
        >
          {t('map.filters.clear')}
        </button>
      )}
    </div>
  );
};

export default ActiveFilters;
