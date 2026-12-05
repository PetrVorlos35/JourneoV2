import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ArrowRight } from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, useReducedMotion } from 'framer-motion';
import HeroCard from './overview/HeroCard';
import ReadinessCard from './overview/ReadinessCard';
import OverviewTiles, { FriendRequestsRow } from './overview/OverviewTiles';
import TripCard from './overview/TripCard';
import TripComposer from './TripComposer';
import { useAuth } from '../../contexts/AuthContext';
import { sumInMain, useMainCurrency } from '../../contexts/CurrencyContext';
import useOverviewData from './overview/useOverviewData';
import { categorizeTrip, tripSpend } from '../../utils/trip';
import InstallAppCard from '../pwa/InstallAppCard';

// How many trips the overview shows before handing off to /all-trips. The
// overview answers "what's next", not "show me everything" — search, filters
// and sorting all live on the All trips page, in a better form.
const MAX_TRIPS = 6;

const TripsOverview = ({ trips, onDeleteTrip, onOpenCreateModal, onCreateStarterTrip, error, onRetry }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  // ?plan=Lisabon přichází z pole „Kam jedeš?“ na landing page.
  const [searchParams] = useSearchParams();
  const shouldReduceMotion = useReducedMotion();
  const { places, balances, friendRequests } = useOverviewData();
  const { currency: mainCurrency, toMain } = useMainCurrency(trips.map((trip) => trip.currency));

  // Every derivation runs once per trips change instead of on every render.
  const { ongoing, upcoming, past } = useMemo(() => {
    const buckets = { ongoing: [], upcoming: [], past: [] };
    for (const trip of trips) buckets[categorizeTrip(trip)].push(trip);
    buckets.ongoing.sort((a, b) => new Date(a.endDate) - new Date(b.endDate));
    buckets.upcoming.sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
    buckets.past.sort((a, b) => new Date(b.endDate) - new Date(a.endDate));
    return buckets;
  }, [trips]);

  // The hero follows what the user is actually doing: a trip in progress wins,
  // then the nearest one ahead, then the most recent memory.
  const { heroTrip, heroState } = useMemo(() => {
    if (ongoing.length > 0) return { heroTrip: ongoing[0], heroState: 'ongoing' };
    if (upcoming.length > 0) return { heroTrip: upcoming[0], heroState: 'upcoming' };
    if (past.length > 0) return { heroTrip: past[0], heroState: 'past' };
    return { heroTrip: null, heroState: 'empty' };
  }, [ongoing, upcoming, past]);

  const heroPlaceCount = useMemo(() => {
    if (!places || !heroTrip) return null;
    return places.filter((p) => p.tripId === heroTrip.id).length;
  }, [places, heroTrip]);

  // Rozpočet hlavního výletu je v jeho měně, součet všech výletů v hlavní.
  const budget = useMemo(() => {
    const allSpent = () => sumInMain(trips, toMain, tripSpend);
    if (!heroTrip) {
      const spent = allSpent();
      return spent > 0 ? { spent, target: null, currency: mainCurrency } : null;
    }
    const spent = tripSpend(heroTrip);
    const target = heroTrip.budgetTarget || null;
    if (spent === 0 && !target) {
      const spentAll = allSpent();
      return spentAll > 0 ? { spent: spentAll, target: null, currency: mainCurrency } : null;
    }
    return { spent, target, currency: heroTrip.currency || mainCurrency };
  }, [heroTrip, trips, toMain, mainCurrency]);

  // Probíhající, pak nadcházející; minulé jen když nic dalšího není. Výlet
  // z hlavní karty se tu neopakuje — seznam ukazuje, co je na řadě potom.
  const listedTrips = useMemo(() => {
    const upNext = [...ongoing, ...upcoming];
    return (upNext.length > 0 ? upNext : past)
      .filter((trip) => trip.id !== heroTrip?.id)
      .slice(0, MAX_TRIPS);
  }, [ongoing, upcoming, past, heroTrip]);

  if (error) {
    return (
      <div className="w-full pb-10">
        <h1 className="text-3xl sm:text-4xl text-primary tracking-tight font-bold mb-8">
          {t('tripsOverview.title')}
        </h1>
        <div className="glass-card rounded-[2rem] p-8 sm:p-12 flex flex-col items-center justify-center text-center min-h-[40dvh] space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-danger-wash text-red-500 flex items-center justify-center">
            <AlertCircle size={26} strokeWidth={2} aria-hidden="true" />
          </div>
          <div>
            <p className="text-xl font-bold text-primary tracking-tight mb-1.5">
              {t('tripsOverview.error.title')}
            </p>
            <p className="text-[14px] font-medium text-muted max-w-sm">
              {t('tripsOverview.error.description')}
            </p>
          </div>
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-2xl px-5 min-h-[44px] bg-accent text-white text-[15px] font-semibold hover:bg-accent-hover transition-all active:scale-[0.97] cursor-pointer"
          >
            {t('tripsOverview.error.retry')}
          </button>
        </div>
      </div>
    );
  }

  // První spuštění: místo prázdného přehledu s pomlčkami jedna otázka,
  // ze které je za pár vteřin hotový výlet.
  // Ukázkový výlet (zkušební režim) se nepočítá: dokud nemá vlastní výlet,
  // vidí host stejnou otázku jako nový uživatel, s odkazem na ukázku.
  const sampleTrip = trips.find((trip) => trip.isSample);
  if (!trips.some((trip) => !trip.isSample)) {
    return (
      <div className="w-full space-y-6">
        <FriendRequestsRow count={friendRequests} />
        <TripComposer
          variant="first"
          firstName={user?.first_name}
          initialDestination={(searchParams.get('plan') || '').slice(0, 255)}
          onCreate={onCreateStarterTrip}
        />
        {sampleTrip && (
          <Link
            to={`/dashboard/trip/${sampleTrip.id}?from=dashboard`}
            className="group flex items-center justify-between gap-4 max-w-xl mx-auto lg:mx-0 px-5 py-4 rounded-[1.25rem] bg-page border border-gray-200/80 dark:border-white/10 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors"
          >
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-muted">{t('guest.sample.eyebrow')}</span>
              <span className="block text-[15px] font-bold text-primary truncate">{t('guest.sample.cta', { title: sampleTrip.title })}</span>
            </span>
            <ArrowRight size={18} strokeWidth={2.5} className="shrink-0 text-accent transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-8 w-full pb-6 sm:pb-10">
      <div className="space-y-1">
        <h1 className="text-[28px] sm:text-4xl text-primary tracking-tight font-bold" style={{ textWrap: 'balance' }}>
          {t('tripsOverview.title')}
        </h1>
        <p className="hidden sm:block text-[15px] font-medium text-muted">
          {t('tripsOverview.subtitle')}
        </p>
      </div>

      <FriendRequestsRow count={friendRequests} />

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-6">
        <div className={heroTrip ? 'md:col-span-8' : 'md:col-span-12'}>
          <HeroCard
            trip={heroTrip}
            state={heroState}
            placeCount={heroPlaceCount}
            onCreate={onOpenCreateModal}
          />
        </div>
        {heroTrip && (
          <div className="md:col-span-4">
            <ReadinessCard trip={heroTrip} placeCount={heroPlaceCount} />
          </div>
        )}
      </div>

      <InstallAppCard hasTrips={trips.length > 0} />

      <OverviewTiles
        budget={budget}
        balances={balances}
        places={places}
        tripCounts={{ total: trips.length, upcoming: upcoming.length }}
      />

      {listedTrips.length === 0 ? (
        // Kromě výletu z hlavní karty nic dalšího není — sekce by ho jen
        // zopakovala, zůstane jen cesta do celého seznamu.
        <div className="flex justify-end -mt-2 sm:-mt-4">
          <Link
            to="/dashboard/all-trips"
            className="inline-flex items-center gap-1.5 shrink-0 min-h-[44px] text-[13px] font-semibold text-accent hover:text-blue-500 transition-colors"
          >
            {t('tripsOverview.allTrips')}
            <ArrowRight size={14} strokeWidth={2.5} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <>
          {/* Obyčejný nadpis sekce — lepicí pruh na mobilu za klidu vypadal
              jako cizí pás přes stránku a seznam je stejně krátký (max 6). */}
          <div className="flex items-center justify-between gap-4 pt-1 md:pt-2 -mb-2 md:mb-0">
            <h2 className="text-[15px] sm:text-lg font-bold text-primary tracking-tight truncate">
              {t(upcoming.length + ongoing.length > 0 ? 'tripsOverview.nextTrips' : 'tripsOverview.yourTrips')}
              <span className="ml-2 text-gray-400 dark:text-gray-500 font-semibold">{listedTrips.length}</span>
            </h2>
            <Link
              to="/dashboard/all-trips"
              className="inline-flex items-center gap-1.5 shrink-0 min-h-[44px] text-[13px] font-semibold text-accent hover:text-blue-500 transition-colors"
            >
              {t('tripsOverview.allTrips')}
              <ArrowRight size={14} strokeWidth={2.5} aria-hidden="true" />
            </Link>
          </div>

          <motion.div
            initial={shouldReduceMotion ? false : 'hidden'}
            animate="visible"
            variants={{
              hidden: { opacity: 0 },
              visible: { opacity: 1, transition: { staggerChildren: shouldReduceMotion ? 0 : 0.05 } },
            }}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-6"
          >
            {listedTrips.map((trip) => (
              <TripCard key={trip.id} trip={trip} from="dashboard" onDeleteTrip={onDeleteTrip} />
            ))}
          </motion.div>
        </>
      )}
    </div>
  );
};

export default TripsOverview;
