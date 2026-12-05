import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin, Calendar, Trash2, ArrowRight, ChevronRight, Users, Heart } from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, useReducedMotion } from 'framer-motion';
import { getTripColor } from '../../../utils/tripColor';
import { tripDayCount } from '../../../utils/trip';
import { formatTripRange, tripStatus, tripStatusLabel, TRIP_STATUS_CHIP, TRIP_STATUS_TEXT } from '../../../utils/tripFormat';
import { normalize } from '../../../utils/fuzzy';

/**
 * Název výletu se zvýrazněnou shodou s hledáním (bez ohledu na velikost
 * písmen a diakritiku — normalize zachovává indexy, takže jde zvýraznit
 * přímo originál).
 */
export const HighlightMatch = ({ text, query }) => {
  const q = normalize(query.trim());
  if (!q) return text;
  const idx = normalize(text).indexOf(q);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-transparent text-accent font-extrabold">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
};

/**
 * Jedna karta výletu — stejná v Moje výlety i v seznamu na přehledu:
 * název, rozsah dat · počet dní a stavový štítek.
 *
 * Mazání jen volá `onDeleteTrip` (rodič řeší optimistické smazání se
 * zpětem). Na desktopu je mimo odkaz na detail, takže klik na koš nikdy
 * neotevře výlet.
 */
const TripCard = ({
  trip,
  onDeleteTrip,
  from = 'dashboard',
  query = '',
  linkState,
  onOpen,
  mobileDelete = false,
}) => {
  const { t, i18n } = useTranslation();
  const shouldReduceMotion = useReducedMotion();

  const color = getTripColor(trip.title);
  const status = tripStatus(trip);
  const statusLabel = tripStatusLabel(trip, t);
  const range = formatTripRange(trip, i18n.language);
  const days = t('allTrips.dayCount', { count: tripDayCount(trip) });
  const shared = trip.role === 'editor' || trip.role === 'viewer';

  const tripHref = `/dashboard/trip/${trip.id}?from=${from}`;
  const linkProps = { to: tripHref, state: linkState, onClick: onOpen };

  const handleDelete = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onDeleteTrip(trip.id);
  };

  return (
    <motion.div
      data-trip-id={trip.id}
      variants={shouldReduceMotion ? {} : {
        hidden: { opacity: 0, y: 20 },
        visible: { opacity: 1, y: 0 },
      }}
      className="glass-card md:hover:-translate-y-1 transition-transform duration-300 relative md:p-8 md:flex md:flex-col md:min-h-[220px] group"
    >
      {/* Mobil: řádek seznamu. Celý řádek otevírá výlet; mazání (jen v Moje
          výlety) je tlumené tlačítko na konci, s možností vrátit zpět. */}
      <div className="md:hidden flex items-center">
        <Link
          {...linkProps}
          className={`flex-1 min-w-0 flex items-center gap-3 p-3.5 ${mobileDelete ? 'pr-1' : 'pr-3'} rounded-[inherit] active:bg-gray-50 dark:active:bg-white/[0.03] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60`}
        >
          <span className={`w-11 h-11 rounded-[0.9rem] flex items-center justify-center shrink-0 ${color.bg} ${color.icon} ${status === 'past' ? 'opacity-60' : ''}`}>
            <MapPin size={20} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="text-[15px] font-bold text-primary tracking-tight truncate">
                <HighlightMatch text={trip.title} query={query} />
              </span>
              {trip.isSample && (
                <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-active text-[11px] font-semibold text-active">{t('guest.sample.short')}</span>
              )}
              {shared && (
                <Users size={14} strokeWidth={2} className="shrink-0 text-gray-400 dark:text-white/40" aria-label={t('allTrips.shared')} />
              )}
            </span>
            <span className="flex items-center gap-1.5 mt-0.5 text-[12px] font-medium text-muted min-w-0">
              <span className="truncate tabular-nums">{range} · {days}</span>
              <span className="text-gray-300 dark:text-white/20 font-normal shrink-0" aria-hidden="true">·</span>
              <span className={`shrink-0 inline-flex items-center gap-1 font-semibold ${TRIP_STATUS_TEXT[status]}`}>
                {status === 'ongoing' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />}
                {statusLabel}
              </span>
            </span>
          </span>
          {!mobileDelete && (
            <ChevronRight size={18} strokeWidth={2.25} className="shrink-0 text-gray-300 dark:text-white/25" aria-hidden="true" />
          )}
        </Link>
        {mobileDelete && onDeleteTrip && (
          <button
            type="button"
            onClick={handleDelete}
            className="w-11 h-11 mr-1.5 shrink-0 flex items-center justify-center rounded-xl text-gray-400 dark:text-gray-500 active:bg-danger-wash active:text-red-500 transition-colors cursor-pointer"
            aria-label={`${t('allTrips.delete.title')}: ${trip.title}`}
          >
            <Trash2 size={17} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Desktop: celá karta je odkaz přes překryvnou vrstvu; koš leží nad
          ní jako samostatné tlačítko, takže neotevírá detail. */}
      <div className="hidden md:flex md:flex-col md:flex-1">
        <Link
          {...linkProps}
          aria-label={trip.title}
          className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
        />
        <div className="flex justify-between items-start gap-3 mb-5">
          <div className={`w-12 h-12 rounded-[1rem] flex items-center justify-center shrink-0 ${color.bg} ${color.icon} ${status === 'past' ? 'opacity-60' : ''}`}>
            <MapPin size={24} strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {shared && (
              <span className="flex items-center gap-1 text-[11px] font-medium text-muted bg-subtle px-2 py-0.5 rounded-full">
                <Users size={11} strokeWidth={2} aria-hidden="true" />
                {t('allTrips.shared')}
              </span>
            )}
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${TRIP_STATUS_CHIP[status]}`}>
              {status === 'ongoing' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />}
              {statusLabel}
            </span>
          </div>
        </div>

        <h3 className="text-2xl font-bold mb-2 text-primary tracking-tight truncate min-w-0">
          <HighlightMatch text={trip.title} query={query} />
          {trip.isSample && (
            <span className="ml-2 align-middle px-2 py-0.5 rounded-md bg-active text-[12px] font-semibold text-active">{t('guest.sample.short')}</span>
          )}
        </h3>

        <div className="flex items-center text-[13px] font-medium text-muted gap-2 mb-6 min-w-0">
          <Calendar size={15} strokeWidth={2} className="shrink-0" aria-hidden="true" />
          <span className="truncate tabular-nums">{range} · {days}</span>
        </div>

        <div className="mt-auto flex items-center justify-between gap-3 pt-5 border-t border-subtle">
          <div className="flex items-center gap-1 min-w-0">
            {trip.role === 'owner' && trip.likes > 0 && (
              <span className="flex items-center gap-1 text-[12px] font-medium text-gray-400 dark:text-gray-500 mr-2">
                <Heart size={12} strokeWidth={2} aria-hidden="true" />
                {trip.likes}
              </span>
            )}
            {onDeleteTrip && (
              <button
                type="button"
                onClick={handleDelete}
                className="relative z-20 -ml-2 w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 dark:text-gray-500 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-red-500 hover:bg-danger-wash transition-all cursor-pointer"
                aria-label={`${t('allTrips.delete.title')}: ${trip.title}`}
                title={t('allTrips.delete.title')}
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent group-hover:text-blue-500 transition-colors" aria-hidden="true">
            {t('allTrips.open')}
            <ArrowRight size={15} strokeWidth={2.5} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </motion.div>
  );
};

export default TripCard;
