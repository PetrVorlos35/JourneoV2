import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { MapPin, Trash2, ChevronRight, Users, Heart, MoreHorizontal, NotebookText, PackageOpen, Wallet } from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, useReducedMotion } from 'framer-motion';
import { getTripColor } from '../../../utils/tripColor';
import { tripDayCount } from '../../../utils/trip';
import { formatTripRange, tripStatus, tripStatusLabel, TRIP_STATUS_CHIP, TRIP_STATUS_TEXT } from '../../../utils/tripFormat';
import { normalize } from '../../../utils/fuzzy';
import { hasCover } from '../../../utils/media';
import CoverImage from '../../ui/CoverImage';
import UserAvatar from '../../ui/UserAvatar';
import { formatCurrencyShort } from '../../../utils/currency';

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
 * Menu „…“ na desktopové kartě. Leží nad odkazem karty, takže klik na něj
 * výlet neotevře. Zatím jediná akce: přesunout do koše (s možností vrátit).
 */
const CardMenu = ({ title, onDelete, t }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  return (
    <div ref={ref} className="relative z-20 -mr-2.5 -my-1.5 shrink-0">
      <button
        type="button"
        onClick={(e) => { stop(e); setOpen((v) => !v); }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t('tripCard.actions')}: ${title}`}
        className="w-10 h-10 flex items-center justify-center rounded-xl text-gray-400 dark:text-gray-500 hover:text-primary hover:bg-field transition-colors cursor-pointer"
      >
        <MoreHorizontal size={18} strokeWidth={2.25} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1 w-52 rounded-2xl bg-page border border-subtle p-1.5 shadow-[0_12px_32px_-12px_rgba(17,24,39,0.25)]">
          <button
            type="button"
            role="menuitem"
            onClick={(e) => { stop(e); setOpen(false); onDelete(e); }}
            className="w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-xl text-[14px] font-semibold text-danger hover:bg-danger-wash transition-colors cursor-pointer"
          >
            <Trash2 size={16} strokeWidth={2.25} aria-hidden="true" />
            {t('tripCard.moveToTrash')}
          </button>
        </div>
      )}
    </div>
  );
};

/**
 * Jedna karta výletu — stejná v Moje výlety i v seznamu na přehledu.
 * Desktop: nahoře obálka (nebo barevná plocha), pod ní název, termín a
 * stručný stav příprav (naplánované dny, balení, útrata). Celá karta je
 * odkaz; mazání je v menu „…“ (rodič řeší optimistické smazání se zpětem).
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
  // Sdílený se mnou (jsem editor/divák) vs. můj výlet, který sdílím s dalšími.
  const shared = trip.role === 'editor' || trip.role === 'viewer';
  const members = trip.members || [];
  const owner = members.find((m) => m.role === 'owner');
  const sharingWith = trip.role === 'owner' ? members.length - 1 : 0;
  const withCover = hasCover(trip);
  const canDelete = Boolean(onDeleteTrip) && (!trip.role || trip.role === 'owner');

  // Stav příprav pro desktopovou kartu — jen to, co u výletu opravdu je.
  const totalDays = tripDayCount(trip);
  const plannedDays = (trip.activities || []).filter((a) => a.plan && a.plan.trim()).length;
  const packing = trip.packingList || [];
  const packed = packing.filter((p) => p.checked).length;
  const spent = (trip.expenses || []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const facts = [
    plannedDays > 0 && { key: 'plan', Icon: NotebookText, text: t('tripCard.planned', { done: plannedDays, total: totalDays }) },
    packing.length > 0 && { key: 'packing', Icon: PackageOpen, text: t('tripCard.packed', { done: packed, total: packing.length }) },
    spent > 0 && { key: 'spent', Icon: Wallet, text: formatCurrencyShort(spent, trip.currency, i18n.language) },
    trip.role === 'owner' && trip.likes > 0 && { key: 'likes', Icon: Heart, text: String(trip.likes) },
  ].filter(Boolean);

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
      className="glass-card md:h-full md:hover:-translate-y-1 transition-transform duration-300 relative md:flex md:flex-col group"
    >
      {/* Mobil: řádek seznamu. Celý řádek otevírá výlet; mazání (jen v Moje
          výlety) je tlumené tlačítko na konci, s možností vrátit zpět. */}
      <div className="md:hidden flex items-center">
        <Link
          {...linkProps}
          className={`flex-1 min-w-0 flex items-center gap-3 p-3.5 ${mobileDelete ? 'pr-1' : 'pr-3'} rounded-[inherit] active:bg-gray-50 dark:active:bg-white/[0.03] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60`}
        >
          {withCover ? (
            <CoverImage trip={trip} sizes="88px" className={`w-11 h-11 rounded-[0.9rem] shrink-0 ${status === 'past' ? 'opacity-70' : ''}`} />
          ) : (
            <span className={`w-11 h-11 rounded-[0.9rem] flex items-center justify-center shrink-0 ${color.bg} ${color.icon} ${status === 'past' ? 'opacity-60' : ''}`}>
              <MapPin size={20} strokeWidth={2} aria-hidden="true" />
            </span>
          )}
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="text-[15px] font-bold text-primary tracking-tight truncate">
                <HighlightMatch text={trip.title} query={query} />
              </span>
              {trip.isSample && (
                <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-active text-[11px] font-semibold text-active">{t('guest.sample.short')}</span>
              )}
              {shared && (owner ? (
                <span className="shrink-0 inline-flex" title={t('tripCard.sharedWithYou', { name: owner.first_name })}>
                  <UserAvatar user={owner} size="xs" className="!w-5 !h-5 text-[8px]" />
                  <span className="sr-only">{t('tripCard.sharedWithYou', { name: owner.first_name })}</span>
                </span>
              ) : (
                <Users size={14} strokeWidth={2} className="shrink-0 text-editor" aria-label={t('allTrips.shared')} />
              ))}
              {sharingWith > 0 && (
                <Users size={14} strokeWidth={2} className="shrink-0 text-gray-400 dark:text-white/40" aria-label={t('tripCard.sharedByYouLong', { count: sharingWith })} />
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

      {/* Desktop: celá karta je odkaz přes překryvnou vrstvu; menu „…“ leží
          nad ní jako samostatné tlačítko, takže výlet neotevírá. */}
      <div className="hidden md:flex md:flex-col md:flex-1">
        <Link
          {...linkProps}
          aria-label={trip.title}
          className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
        />

        {/* Horní pás: obálka, nebo barevná plocha se značkou místa */}
        <div className="relative h-[132px] rounded-t-card overflow-hidden">
          {withCover ? (
            <CoverImage trip={trip} sizes="(min-width: 1280px) 420px, 50vw" className={`absolute inset-0 ${status === 'past' ? 'opacity-80' : ''}`} />
          ) : (
            <div className={`absolute inset-0 flex items-center justify-center ${color.bg}`} aria-hidden="true">
              <span className={`w-14 h-14 rounded-2xl bg-white/70 dark:bg-white/10 flex items-center justify-center ${color.icon} ${status === 'past' ? 'opacity-60' : ''}`}>
                <MapPin size={26} strokeWidth={2} />
              </span>
            </div>
          )}
          <div className="absolute right-4 top-4 left-4 flex flex-wrap justify-end items-center gap-1.5">
            {shared && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold pl-0.5 pr-2.5 py-0.5 rounded-full shadow-sm bg-editor text-editor max-w-full">
                {owner ? <UserAvatar user={owner} size="xs" className="!w-[18px] !h-[18px] text-[7px] !border" /> : <Users size={12} strokeWidth={2.5} className="ml-2" aria-hidden="true" />}
                <span className="truncate">{t('tripCard.sharedWithYou', { name: owner?.first_name || '' }).trim()}</span>
              </span>
            )}
            {sharingWith > 0 && (
              <span title={t('tripCard.sharedByYouLong', { count: sharingWith })} className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full shadow-sm bg-white/90 dark:bg-black/60 text-secondary">
                <Users size={12} strokeWidth={2.5} aria-hidden="true" />
                {t('tripCard.sharedByYou', { count: sharingWith })}
              </span>
            )}
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full shadow-sm ${TRIP_STATUS_CHIP[status]}`}>
              {status === 'ongoing' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />}
              {statusLabel}
            </span>
          </div>
        </div>

        <div className="flex-1 flex flex-col px-6 pt-5 pb-6">
          <div className="flex items-start gap-3">
            <h3 className="flex-1 min-w-0 text-xl font-bold text-primary tracking-tight truncate">
              <HighlightMatch text={trip.title} query={query} />
              {trip.isSample && (
                <span className="ml-2 align-middle px-2 py-0.5 rounded-md bg-active text-[12px] font-semibold text-active">{t('guest.sample.short')}</span>
              )}
            </h3>
            {canDelete && <CardMenu title={trip.title} onDelete={handleDelete} t={t} />}
          </div>
          <p className="mt-1 text-[13px] font-medium text-muted tabular-nums truncate">{range} · {days}</p>

          <ul className="mt-auto pt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-semibold text-secondary">
            {/* eslint-disable-next-line no-unused-vars -- Icon v JSX */}
            {facts.length > 0 ? facts.map(({ key, Icon, text }) => (
              <li key={key} className="inline-flex items-center gap-1.5 tabular-nums">
                <Icon size={14} strokeWidth={2.25} className="text-gray-400 dark:text-gray-500" aria-hidden="true" />
                {text}
              </li>
            )) : (
              <li className="font-medium text-muted">{t('tripCard.empty')}</li>
            )}
          </ul>
        </div>
      </div>
    </motion.div>
  );
};

export default TripCard;
