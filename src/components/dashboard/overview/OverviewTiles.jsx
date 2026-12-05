import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Wallet, Scale, Globe2, Plane, ArrowRight } from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, useReducedMotion } from 'framer-motion';
import { useCurrency } from '../../../contexts/CurrencyContext';
import { formatCurrencyShort } from '../../../utils/currency';
import { countryFlag } from '../../../utils/country';

const EASE = [0.22, 1, 0.36, 1];

/**
 * One quiet metric tile. Deliberately a plain border rather than glass — the
 * hero and the trip cards own the glass so content and chrome stay tellable
 * apart. `sub` is where the tile explains itself; `children` is for the odd
 * tile that needs a bar or a row of flags.
 */
const Tile = ({ icon: Icon, accent, label, value, sub, to, action, delay = 0, children }) => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.45, delay, ease: EASE }}
      className={`relative min-w-0 rounded-[1.5rem] border border-gray-200/60 dark:border-white/[0.07] p-4 sm:p-5 flex flex-col justify-start md:justify-center min-h-[104px] sm:min-h-[112px] transition-colors ${
        to ? 'hover:bg-gray-50 dark:hover:bg-white/[0.03] hover:border-gray-300/70 dark:hover:border-white/[0.14]' : ''
      }`}
    >
      {/* Overlay link keeps the whole tile clickable while the content stays
          plain text — the same pattern the hero and trip cards use. */}
      {to && (
        <Link
          to={to}
          aria-label={[`${label}: ${value}`, sub, action].filter(Boolean).join('. ')}
          className="absolute inset-0 z-10 rounded-[1.5rem] outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-inset"
        />
      )}
      <div className="flex items-center gap-2.5 mb-3">
        <span
          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: `color-mix(in srgb, ${accent} 8.2%, transparent)` }}
        >
          <Icon size={16} strokeWidth={2.2} style={{ color: accent }} aria-hidden="true" />
        </span>
        <span className="text-[11px] font-semibold text-muted truncate">{label}</span>
      </div>
      <p className="text-xl sm:text-2xl font-bold text-primary tracking-tight leading-none truncate">
        {value}
      </p>
      {sub && (
        <p className="text-[12px] font-medium text-muted mt-1.5 line-clamp-2 break-words md:truncate">{sub}</p>
      )}
      {children}
      {action && (
        <p className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-accent min-w-0" aria-hidden="true">
          <span className="truncate">{action}</span>
          <ArrowRight size={13} strokeWidth={2.5} className="shrink-0" />
        </p>
      )}
    </motion.div>
  );
};

/**
 * The metric strip under the hero. Four columns on desktop, 2×2 on mobile —
 * a horizontal rail hid half the tiles behind a swipe nobody discovers, while
 * a compact grid shows all four at a glance.
 */
const OverviewTiles = ({ budget, balances, places, tripCounts }) => {
  const { t, i18n } = useTranslation();
  const { currency } = useCurrency();
  const locale = i18n.language || 'cs';

  // Rozpočet nese svou měnu (měna výletu), vyrovnání je v hlavní měně.
  const money = (amount, inCurrency = currency) => formatCurrencyShort(amount, inCurrency, locale);

  // ── Budget ──
  const budgetTile = (() => {
    if (!budget) return { value: '—', sub: t('tripsOverview.tiles.budgetEmpty') };
    if (budget.target) {
      const pct = Math.min(Math.round((budget.spent / budget.target) * 100), 999);
      return {
        value: money(budget.spent, budget.currency),
        sub: t('tripsOverview.tiles.budgetOf', { target: money(budget.target, budget.currency), pct }),
        pct: Math.min(pct, 100),
        over: budget.spent > budget.target,
      };
    }
    return { value: money(budget.spent, budget.currency), sub: t('tripsOverview.tiles.budgetTotal') };
  })();

  // ── Settle up ──
  // Částka i počet lidí se berou ze stejného zdroje — z protistran (kdo komu
  // po zjednodušení dluhů skutečně platí). Souhrnné owedToMe/iOwe ze serveru
  // jsou čisté zůstatky po výletech a nemusí sedět s protistranami: když
  // podíly výdaje nedají dohromady celou částku (třeba po odchodu člena),
  // vyjde kladný zůstatek, který nikdo nedluží — odtud „176 Kč · Dluží vám
  // 0 lidí“. Bez protistran ukážeme částku bez počtu.
  const balanceTile = (() => {
    if (!balances) return { value: '—', sub: t('tripsOverview.tiles.balanceUnknown'), to: '/dashboard/budget' };
    const { owedToMe = 0, iOwe = 0, counterparties = [], trips: balanceTrips = [] } = balances;
    const sum = (list) => list.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
    const owedPeople = counterparties.filter((c) => c.direction === 'owedToMe');
    const owingPeople = counterparties.filter((c) => c.direction === 'iOwe');
    const known = counterparties.length > 0;
    const owedTotal = known ? sum(owedPeople) : owedToMe;
    const owingTotal = known ? sum(owingPeople) : iOwe;

    if (owedTotal === 0 && owingTotal === 0) {
      return { value: t('tripsOverview.tiles.balanceSettled'), sub: t('tripsOverview.tiles.balanceSettledSub'), to: '/dashboard/budget' };
    }
    // Lead with whichever side is bigger — that's the one that needs action.
    const owing = owingTotal >= owedTotal;
    const people = (owing ? owingPeople : owedPeople).length;
    // Rovnou do rozpočtu výletu, kde dluh je (největší zůstatek daného směru).
    const debtTrip = balanceTrips.find((tr) => (owing ? tr.net < 0 : tr.net > 0));
    return {
      value: money(owing ? owingTotal : owedTotal, balances.currency || currency),
      sub: people > 0
        ? t(owing ? 'tripsOverview.tiles.balanceIOwe' : 'tripsOverview.tiles.balanceOwedToMe', { count: people })
        : t(owing ? 'tripsOverview.tiles.balanceIOweNoCount' : 'tripsOverview.tiles.balanceOwedToMeNoCount'),
      accent: owing ? 'var(--color-icon-tone-red)' : 'var(--color-icon-tone-emerald)',
      to: debtTrip ? `/dashboard/trip/${debtTrip.tripId}?from=dashboard&view=budget` : '/dashboard/budget',
      action: t(owing ? 'tripsOverview.tiles.balanceActionIOwe' : 'tripsOverview.tiles.balanceActionOwedToMe'),
    };
  })();

  // ── Geography ──
  const geoTile = (() => {
    if (!places?.length) return { value: '—', sub: t('tripsOverview.tiles.countriesEmpty') };
    // Jen navštívené země — stejně jako pas v profilu a Statistiky; vysněná
    // místa se počítají jen do „X z Y míst“.
    const visitedPlaces = places.filter((p) => p.status === 'visited');
    const visited = visitedPlaces.length;
    const countries = [...new Set(visitedPlaces.map((p) => p.countryCode).filter(Boolean))];
    if (countries.length === 0) {
      return { value: '—', sub: t('tripsOverview.tiles.placesVisited', { visited, count: places.length }) };
    }
    return {
      value: countries.length,
      sub: t('tripsOverview.tiles.placesVisited', { visited, count: places.length }),
      flags: countries.slice(0, 5),
      extra: Math.max(countries.length - 5, 0),
    };
  })();

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
      <Tile
        icon={Wallet}
        accent="var(--color-icon-tone-blue)"
        label={t('tripsOverview.tiles.budget')}
        value={budgetTile.value}
        sub={budgetTile.sub}
        to="/dashboard/budget"
        delay={0}
      >
        {typeof budgetTile.pct === 'number' && (
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-gray-100 dark:bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full ${budgetTile.over ? 'bg-red-500' : 'bg-blue-500'}`}
              style={{ width: `${budgetTile.pct}%` }}
            />
          </div>
        )}
      </Tile>

      <Tile
        icon={Scale}
        accent={balanceTile.accent || 'var(--color-icon-tone-violet)'}
        label={t('tripsOverview.tiles.balance')}
        value={balanceTile.value}
        sub={balanceTile.sub}
        to={balanceTile.to}
        action={balanceTile.action}
        delay={0.05}
      />

      <Tile
        icon={Globe2}
        accent="var(--color-icon-tone-emerald)"
        label={t('tripsOverview.tiles.countries')}
        value={geoTile.value}
        sub={geoTile.sub}
        to="/dashboard/map"
        delay={0.1}
      >
        {geoTile.flags && (
          <p className="mt-2 text-[15px] leading-none tracking-wide" aria-hidden="true">
            {geoTile.flags.map(countryFlag).join(' ')}
            {geoTile.extra > 0 && (
              <span className="ml-1 text-[11px] font-semibold text-gray-400 align-middle">+{geoTile.extra}</span>
            )}
          </p>
        )}
      </Tile>

      <Tile
        icon={Plane}
        accent="var(--color-icon-tone-amber)"
        label={t('tripsOverview.tiles.trips')}
        value={tripCounts.total}
        sub={t('tripsOverview.tiles.tripsUpcoming', { count: tripCounts.upcoming })}
        to="/dashboard/all-trips"
        delay={0.15}
      />
    </div>
  );
};

/**
 * Pending friend requests. Rendered only when there actually are some — a
 * permanently empty tile is worse than no tile, so this lives as a contextual
 * row instead of taking a slot in the grid.
 */
export const FriendRequestsRow = ({ count }) => {
  const { t } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  if (!count) return null;

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.4, ease: EASE }}
    >
      <Link
        to="/dashboard/friends"
        className="flex items-center gap-3 rounded-2xl bg-active px-4 min-h-[48px] py-2.5 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/[0.16] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
      >
        <span className="flex items-center justify-center w-6 h-6 shrink-0 rounded-full bg-accent text-white text-[12px] font-bold">
          {count}
        </span>
        <span className="text-[14px] font-semibold flex-1 min-w-0 truncate">
          {t('tripsOverview.friendRequests', { count })}
        </span>
        <ArrowRight size={16} strokeWidth={2.5} aria-hidden="true" />
      </Link>
    </motion.div>
  );
};

export default OverviewTiles;
