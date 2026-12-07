import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  ArrowRight, Map, Wallet, Plane, Plus, Mail, Share2, Smartphone, NotebookText, PackageOpen,
  MapPinned, Signal, Wifi, BatteryFull, ChevronLeft,
  CalendarDays, CheckSquare, FileText, Link2, MapPin, Check, ChevronDown, Sun,
} from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Navbar from './Navbar';
import VersionBadge from './ui/VersionBadge';
import ChangelogModal from './ui/ChangelogModal';
import useForceLightTheme from '../hooks/useForceLightTheme';
import { CHANGELOG } from '../config/changelog';
import { openCookieSettings, MARKETING_ENABLED } from '../utils/consent';
import { track } from '../utils/analytics';
import { useStartTrial } from './guest/guestUi';

const EASE = [0.16, 1, 0.3, 1];

// Scroll-triggered reveal used by every section below the hero.
const Reveal = ({ children, delay = 0, className = '' }) => {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.7, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
};

// Jedna primární akce napříč stránkou: „Naplánovat výlet“ (hero, funkce,
// závěr). Dělá totéž co formulář v hero bez cíle: nepřihlášený dostane
// zkušební režim, přihlášený jde rovnou do aplikace.
const PlanTripButton = ({ placement, variant = 'accent', className = '' }) => {
  const { t } = useTranslation();
  const { start, busy } = useStartTrial();
  const styles = variant === 'light'
    ? 'bg-white text-blue-700 shadow-lg hover:scale-[1.03]'
    : 'bg-accent text-white shadow-md shadow-blue-600/25 hover:bg-accent-hover';
  return (
    <button
      type="button"
      onClick={() => {
        track('landing_plan_clicked', { placement });
        start(placement);
      }}
      disabled={busy}
      aria-busy={busy}
      className={`group inline-flex items-center justify-center gap-2.5 min-h-12 rounded-full text-base font-bold px-9 py-4 active:scale-[0.98] transition-all duration-300 disabled:opacity-70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${styles} ${className}`}
    >
      {t('landing.planTrip')}
      <ArrowRight size={17} strokeWidth={2.5} className="transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
    </button>
  );
};

// Hero začíná otázkou místo tlačítka: napsaná destinace vede rovnou do
// aplikace — nepřihlášený dostane zkušební režim (bez registrace) a
// onboarding z destinace hned založí výlet (/dashboard?plan=…).
const HeroPlanForm = () => {
  const { t } = useTranslation();
  const [destination, setDestination] = useState('');
  const { start, busy } = useStartTrial();

  const handleSubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    const plan = destination.trim().slice(0, 255);
    track('landing_plan_submitted', { hasDestination: Boolean(plan) });
    start('landing_plan', plan);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-md flex flex-col sm:flex-row items-stretch gap-1.5 sm:gap-0 p-1.5 bg-white border border-gray-200 rounded-[1.75rem] sm:rounded-full shadow-lg shadow-blue-600/10 focus-within:border-blue-300 focus-within:ring-4 focus-within:ring-blue-500/10 transition-[border-color,box-shadow] duration-300"
    >
      <label htmlFor="hero-destination" className="sr-only">{t('landing.hero.planLabel')}</label>
      {/* Pozor: flex-1 jen od sm — ve sloupcovém flexu by flex-basis 0
          srazil výšku inputu na pár pixelů. */}
      <div className="relative shrink-0 sm:flex-1 min-w-0 flex items-center">
        <MapPin
          size={19}
          strokeWidth={2.25}
          className="absolute left-4 text-accent pointer-events-none"
          aria-hidden="true"
        />
        <input
          id="hero-destination"
          type="text"
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          placeholder={t('landing.hero.planPlaceholder')}
          maxLength={255}
          autoComplete="off"
          enterKeyHint="go"
          className="w-full h-14 sm:h-12 pl-11 pr-4 bg-transparent text-[17px] sm:text-[16px] font-medium text-gray-900 placeholder:text-placeholder focus:outline-none"
        />
      </div>
      <button
        type="submit"
        disabled={busy}
        aria-busy={busy}
        className="group shrink-0 disabled:opacity-70 inline-flex items-center justify-center gap-2 h-14 sm:h-12 bg-accent text-white font-semibold rounded-[1.375rem] sm:rounded-full px-7 shadow-md shadow-blue-600/25 sm:shadow-none hover:bg-accent-hover active:scale-[0.98] transition-all duration-300 cursor-pointer"
      >
        {t('landing.planTrip')}
        <ArrowRight
          size={17}
          strokeWidth={2.5}
          className="transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none"
        />
      </button>
    </form>
  );
};

// ── Hand-drawn margin doodles, desktop only ──────────────────────────────────
// Sketches scattered through the page margins, like notes in a travel journal.
// Solid strokes draw themselves in when scrolled into view; dotted trails fade.
const DOODLE_VIEWPORT = { once: true, margin: '-40px' };

const DoodleStroke = ({ d, delay = 0, dotted = false, ...rest }) => {
  const reduce = useReducedMotion();
  const common = {
    d,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2.25,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    ...(dotted ? { strokeDasharray: '0.5 7.5' } : {}),
    ...rest,
  };
  if (reduce) return <path {...common} />;
  if (dotted) {
    return (
      <motion.path
        {...common}
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={DOODLE_VIEWPORT}
        transition={{ duration: 0.9, delay, ease: EASE }}
      />
    );
  }
  return (
    <motion.path
      {...common}
      initial={{ pathLength: 0, opacity: 0 }}
      whileInView={{ pathLength: 1, opacity: 1 }}
      viewport={DOODLE_VIEWPORT}
      transition={{
        pathLength: { duration: 0.9, delay, ease: EASE },
        opacity: { duration: 0.2, delay },
      }}
    />
  );
};

// Each doodle: viewBox + a list of strokes ({ d, dt: extra delay, dotted })
// and optional Caveat text labels ({ text, x, y, size }).
const DOODLES = {
  plane: {
    viewBox: '0 0 140 96',
    parts: [
      { d: 'M8 84 C34 84 48 66 58 50', dotted: true, dt: 0.35 },
      { d: 'M112 14 C95 21 81 29 66 38 C73 40 80 42 88 44 Z' },
      { d: 'M112 14 C104 25 97 34 89 44', dt: 0.15 },
      { d: 'M88 44 C88 49 89 53 90 57 C93 53 96 50 99 46', dt: 0.3 },
    ],
  },
  sun: {
    viewBox: '0 0 96 96',
    parts: [
      { d: 'M48 26 C60 25 71 35 70 48 C69 61 59 70 47 69 C35 68 26 58 27 46 C28 35 37 27 48 26' },
      { d: 'M48 15 C48 12 48 9 47 6', dt: 0.25 },
      { d: 'M64 21 C66 18 68 16 70 13', dt: 0.3 },
      { d: 'M80 47 C83 47 86 47 89 46', dt: 0.35 },
      { d: 'M73 66 C75 68 77 71 79 73', dt: 0.4 },
      { d: 'M47 81 C47 84 47 87 47 90', dt: 0.45 },
      { d: 'M29 68 C27 70 24 73 22 75', dt: 0.5 },
      { d: 'M16 45 C13 45 10 46 7 46', dt: 0.55 },
      { d: 'M30 22 C28 19 25 17 23 14', dt: 0.6 },
    ],
  },
  compass: {
    viewBox: '0 0 96 108',
    parts: [
      { text: 'N', x: 48, y: 18, size: 22 },
      { d: 'M48 30 C64 31 76 43 75 59 C74 74 62 86 47 85 C32 84 21 72 22 57 C23 43 34 30 48 30' },
      { d: 'M49 38 L56 58 L48 78 L42 58 Z', dt: 0.25 },
      { d: 'M74 58 L69 58', dt: 0.4 },
      { d: 'M27 57 L32 57', dt: 0.45 },
      { dot: { cx: 49, cy: 58, r: 2 } },
    ],
  },
  scribble: {
    viewBox: '0 0 130 80',
    parts: [
      { d: 'M10 58 C20 30 42 18 52 30 C62 42 40 58 32 46 C24 34 44 22 62 26 C80 30 90 40 102 38', dt: 0 },
      { text: '?!', x: 114, y: 30, size: 26 },
    ],
  },
  suitcase: {
    viewBox: '0 0 96 96',
    parts: [
      { d: 'M16 36 C15 58 15 68 18 76 C40 79 60 79 78 76 C81 60 81 48 79 36 C58 32 37 32 16 36 Z' },
      { d: 'M38 34 C38 26 41 22 48 22 C55 22 58 26 58 34', dt: 0.2 },
      { d: 'M33 35 C32 48 32 62 33 77', dt: 0.35 },
      { d: 'M63 35 C64 48 64 62 63 77', dt: 0.45 },
    ],
  },
  mountains: {
    viewBox: '0 0 110 76',
    parts: [
      { d: 'M6 68 C20 46 30 32 40 20 C46 30 50 38 55 46 C61 36 66 30 72 24 C82 40 90 54 102 68' },
      { d: 'M33 30 C35 33 37 35 40 37 C43 34 45 32 47 30', dt: 0.3 },
    ],
  },
  stars: {
    viewBox: '0 0 96 72',
    parts: [
      { d: 'M24 14 L24 30 M16 22 L32 22' },
      { d: 'M62 32 L62 44 M56 38 L68 38', dt: 0.2 },
      { d: 'M38 52 L38 60 M34 56 L42 56', dt: 0.35 },
    ],
  },
  pin: {
    viewBox: '0 0 72 88',
    parts: [
      { d: 'M36 12 C48 12 58 22 58 34 C58 48 36 74 36 74 C36 74 14 48 14 34 C14 22 24 12 36 12 Z' },
      { d: 'M36 26 C41 26 44 30 44 34 C44 39 40 42 36 42 C31 42 28 39 28 34 C28 30 31 26 36 26', dt: 0.3 },
    ],
  },
  qmark: {
    viewBox: '0 0 72 96',
    parts: [
      { d: 'M22 26 C22 12 50 8 56 22 C61 34 48 40 42 47 C39 51 38 56 38 62' },
      { dot: { cx: 38, cy: 76, r: 2.5 } },
    ],
  },
  arrow: {
    viewBox: '0 0 100 76',
    parts: [
      { d: 'M14 8 C36 16 62 32 80 54' },
      { d: 'M70 50 L84 58 L68 64', dt: 0.3 },
    ],
  },
  heart: {
    viewBox: '0 0 96 88',
    parts: [
      { d: 'M48 74 C22 54 12 36 22 26 C32 17 45 24 48 34 C51 24 64 17 74 26 C84 36 74 54 48 74 Z' },
    ],
  },
  ticket: {
    viewBox: '0 0 110 58',
    parts: [
      {
        d: 'M6 12 C6 8 9 6 13 6 L97 6 C101 6 104 8 104 12 L104 18 C100 18 98 21 98 24 C98 27 100 30 104 30 L104 46 C104 50 101 52 97 52 L13 52 C9 52 6 50 6 46 L6 30 C10 30 12 27 12 24 C12 21 10 18 6 18 Z',
      },
      { d: 'M60 10 L60 48', dotted: true, dt: 0.25 },
    ],
  },
};

const Doodle = ({ name, className = '', delay = 0, inline = false }) => {
  const spec = DOODLES[name];
  return (
    <div
      className={`hidden xl:block pointer-events-none select-none text-blue-600 opacity-50 ${inline ? 'relative' : 'absolute'} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox={spec.viewBox} className="w-full h-auto">
        {spec.parts.map((part, i) => {
          if (part.text) {
            return (
              <text
                key={i}
                x={part.x}
                y={part.y}
                textAnchor="middle"
                fontSize={part.size}
                fill="currentColor"
                style={{ fontFamily: "'Caveat', cursive" }}
              >
                {part.text}
              </text>
            );
          }
          if (part.dot) {
            return <circle key={i} {...part.dot} fill="currentColor" />;
          }
          return <DoodleStroke key={i} d={part.d} dotted={part.dotted} delay={delay + (part.dt || 0)} />;
        })}
      </svg>
    </div>
  );
};

// ── Floating product fragments in the desktop margins ────────────────────────
// Real pieces of the app (packing list, boarding pass, sharing chip) drifting
// beside the hero, so the margins belong to the product instead of whitespace.
const FloatIn = ({ className = '', delay = 0, rotate = 0, drift = 8, children }) => {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={`hidden xl:block absolute z-10 pointer-events-none select-none ${className}`}
      initial={reduce ? false : { opacity: 0, y: 30, rotate: rotate + 5 }}
      animate={{ opacity: 1, y: 0, rotate }}
      transition={{ duration: 0.9, delay, ease: EASE }}
      aria-hidden="true"
    >
      <motion.div
        animate={reduce ? {} : { y: [0, -drift, 0] }}
        transition={{ duration: 6.5, delay: delay + 1, repeat: Infinity, ease: 'easeInOut' }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
};

const FLOAT_CARD =
  'rounded-2xl border border-gray-200/80 bg-white/90 backdrop-blur-sm shadow-[0_20px_48px_-20px_rgba(37,99,235,0.35)]';

const PackingCard = () => {
  const { t } = useTranslation();
  const items = t('landing.float.packing.items', { returnObjects: true });
  if (!Array.isArray(items)) return null;
  return (
    <div className={`w-48 p-4 ${FLOAT_CARD}`}>
      <div className="flex items-center gap-2 mb-3">
        <span className="w-6 h-6 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
          <CheckSquare size={12} strokeWidth={2.5} />
        </span>
        <span className="text-[12px] font-bold text-gray-900">
          {t('landing.features.everything.packing')}
        </span>
      </div>
      <div className="space-y-2">
        {items.map((label, i) => {
          const done = i < 2;
          return (
            <div key={i} className="flex items-center gap-2">
              <span
                className={`w-4 h-4 rounded-md flex items-center justify-center flex-shrink-0 ${
                  done ? 'bg-accent text-white' : 'border-[1.5px] border-gray-300'
                }`}
              >
                {done && <Check size={9} strokeWidth={3.5} />}
              </span>
              <span className={`text-[11px] font-medium truncate ${done ? 'text-gray-400 line-through' : 'text-gray-700'}`}>
                {label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3.5 h-1.5 rounded-full bg-gray-100 overflow-hidden">
        <div className="h-full w-[70%] rounded-full bg-blue-500" />
      </div>
      <p className="mt-1.5 text-[10px] font-semibold text-gray-500">
        {t('landing.float.packing.progress')}
      </p>
    </div>
  );
};

const TicketCard = () => {
  const { t } = useTranslation();
  return (
    <div className={`w-48 ${FLOAT_CARD}`}>
      <div className="px-4 pt-3.5 pb-3">
        <p className="text-[9px] font-bold uppercase tracking-widest text-blue-600 mb-2.5">
          {t('landing.float.ticket.label')}
        </p>
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold tracking-tight text-gray-900">PRG</span>
          <span className="relative flex-1 border-t-2 border-dotted border-gray-300">
            <span className="absolute left-1/2 -translate-x-1/2 -top-[9px] bg-white px-1 text-blue-600">
              <Plane size={12} strokeWidth={2.25} />
            </span>
          </span>
          <span className="text-lg font-bold tracking-tight text-gray-900">KIX</span>
        </div>
      </div>
      <div className="relative border-t border-dashed border-gray-300 rounded-b-2xl bg-gray-50/80 px-4 py-2.5 flex items-center justify-between">
        <span className="absolute -left-[7px] -top-[7px] w-3.5 h-3.5 rounded-full bg-[#fbfbfd] border border-gray-200/80" />
        <span className="absolute -right-[7px] -top-[7px] w-3.5 h-3.5 rounded-full bg-[#fbfbfd] border border-gray-200/80" />
        <span className="text-[10px] font-semibold text-gray-500">{t('landing.float.ticket.date')}</span>
        <span className="text-[10px] font-semibold text-gray-500">{t('landing.float.ticket.seat')}</span>
      </div>
    </div>
  );
};

const SharedChip = () => {
  const { t } = useTranslation();
  const avatars = [
    { initials: 'JN', bg: 'bg-blue-500' },
    { initials: 'MK', bg: 'bg-emerald-500' },
    { initials: 'AT', bg: 'bg-violet-500' },
  ];
  return (
    <div className="flex items-center gap-2.5 rounded-full border border-gray-200/80 bg-white/90 backdrop-blur-sm shadow-[0_16px_40px_-16px_rgba(37,99,235,0.3)] pl-2 pr-4 py-1.5">
      <div className="flex -space-x-2">
        {avatars.map((a) => (
          <div
            key={a.initials}
            className={`w-7 h-7 rounded-full ${a.bg} ring-2 ring-white flex items-center justify-center text-white text-[9px] font-bold`}
          >
            {a.initials}
          </div>
        ))}
      </div>
      <span className="text-[11px] font-semibold text-gray-700 whitespace-nowrap">
        {t('landing.features.together.shared')}
      </span>
    </div>
  );
};

const WeatherChip = () => {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 rounded-full border border-gray-200/80 bg-white/90 backdrop-blur-sm shadow-[0_16px_40px_-16px_rgba(37,99,235,0.3)] px-4 py-2">
      <Sun size={15} strokeWidth={2.25} className="text-amber-500" />
      <span className="text-[12px] font-semibold text-gray-700 whitespace-nowrap">
        {t('landing.float.weather')}
      </span>
    </div>
  );
};

// ── Destination marquee — a slow drift of places between hero and problem ────
const DestinationMarquee = () => {
  const { t } = useTranslation();
  const items = t('landing.marquee', { returnObjects: true });
  if (!Array.isArray(items)) return null;
  // Four copies so one animation cycle (-50%) always spans at least a full
  // viewport, even on ultrawide screens — no gap at the loop point.
  const row = [...items, ...items, ...items, ...items];
  const mask = 'linear-gradient(to right, transparent, black 12%, black 88%, transparent)';
  return (
    <section className="relative pb-20 sm:pb-28" aria-hidden="true">
      <div className="overflow-hidden" style={{ maskImage: mask, WebkitMaskImage: mask }}>
        <div className="flex w-max animate-marquee">
          {row.map((label, i) => (
            <span
              key={i}
              className="mr-3 whitespace-nowrap rounded-full border border-gray-200/80 bg-white/80 px-4 py-2 text-[13px] font-semibold text-gray-600"
            >
              {label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
};

// ── Ukázka skutečného detailu výletu (notebook) pod hero ─────────────────────
// Kopíruje rozložení TripDetail: hlavička, pás dnů, stránka dne na linkách
// a záložky přilepené k pravému okraji. Data jsou ukázková, ne z API.
const MOCK_START = Date.UTC(2026, 11, 12);
const mockDate = (offset) => new Date(MOCK_START + offset * 86400000);

const MOCK_PEOPLE = [
  { initials: 'PV', bg: 'bg-blue-500' },
  { initials: 'JN', bg: 'bg-emerald-500' },
  { initials: 'TS', bg: 'bg-violet-500' },
  { initials: 'EM', bg: 'bg-amber-500' },
];

const formatEur = (value, lng) =>
  new Intl.NumberFormat(lng, { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(value);

const AvatarStack = ({ size = 'w-8 h-8', ring = 'ring-white' }) => (
  <div className="flex -space-x-2">
    {MOCK_PEOPLE.map((p) => (
      <span
        key={p.initials}
        className={`${size} rounded-full ${p.bg} ring-2 ${ring} flex items-center justify-center text-white text-[10px] font-bold`}
      >
        {p.initials}
      </span>
    ))}
  </div>
);

const MockDayChip = ({ offset, place, selected, lng, compact = false }) => {
  const date = mockDate(offset);
  const weekday = date.toLocaleDateString(lng, { weekday: 'short', timeZone: 'UTC' });
  return (
    <div
      className={`rounded-2xl border ${compact ? 'px-2.5 pt-2 pb-2.5' : 'px-3 pt-2.5 pb-3'} ${
        selected
          ? 'bg-accent border-accent text-white shadow-[0_6px_16px_-8px_rgba(37,99,235,0.7)]'
          : 'bg-white border-gray-200/80 text-gray-900'
      }`}
    >
      <p className={`text-[11px] font-medium ${selected ? 'text-blue-100' : 'text-gray-500'}`}>{weekday}</p>
      <p className={`${compact ? 'text-xl' : 'text-2xl'} font-bold tracking-tight leading-none mt-1 tabular-nums`}>
        {date.getUTCDate()}.
      </p>
      <p className={`text-[11px] font-medium mt-1.5 truncate ${selected ? 'text-white' : 'text-gray-500'}`}>{place}</p>
    </div>
  );
};

const TripNotebookMock = () => {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const places = t('landing.mock.chipPlaces', { returnObjects: true });
  const plan = t('landing.mock.plan', { returnObjects: true });
  // Česky jako v appce „12.–18. 12. 2026“; formatRange by vrátil celé dva datumy.
  const range = lng.startsWith('cs')
    ? `${mockDate(0).getUTCDate()}.–${mockDate(6).getUTCDate()}. ${mockDate(0).getUTCMonth() + 1}. ${mockDate(0).getUTCFullYear()}`
    : new Intl.DateTimeFormat(lng, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .formatRange(mockDate(0), mockDate(6));
  const longDate = mockDate(0).toLocaleDateString(lng, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const tabs = [
    { Icon: NotebookText, label: t('tripDetail.notebook.program'), status: t('tripDetail.notebook.programStatus', { n: 1, total: 7 }), active: true },
    { Icon: PackageOpen, label: t('tripDetail.notebook.packing'), status: '3/8' },
    { Icon: Link2, label: t('tripDetail.tools.documents'), status: '2' },
    { Icon: MapPinned, label: t('tripDetail.tools.map'), status: t('tripDetail.notebook.mapStatus') },
    { Icon: Wallet, label: t('tripDetail.tools.budget'), status: formatEur(1091.2, lng) },
  ];

  return (
    <div className="rounded-[2rem] border border-gray-200/70 bg-[#fbfbfd] overflow-hidden text-left p-5 sm:p-8 shadow-[0_32px_80px_-32px_rgba(37,99,235,0.3),0_8px_32px_rgba(17,24,39,0.06)]">
      {/* Hlavička výletu */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight truncate">{t('landing.mock.trip')}</p>
          <p className="mt-2 flex items-center gap-2 text-[12px] sm:text-[13px] font-semibold text-gray-700">
            <CalendarDays size={14} strokeWidth={2.25} className="text-gray-500" aria-hidden="true" />
            <span className="tabular-nums">{range}</span>
            <span className="text-gray-300" aria-hidden="true">·</span>
            <span className="font-medium text-gray-500">{t('landing.mock.days')}</span>
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2">
            <AvatarStack ring="ring-[#fbfbfd]" />
            <span className="text-[12px] font-semibold text-gray-600">{t('landing.mock.people')}</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-[13px] font-semibold text-gray-800">
            <Share2 size={14} strokeWidth={2.25} aria-hidden="true" />
            <span className="hidden sm:inline">{t('landing.mock.share')}</span>
          </span>
        </div>
      </div>

      {/* Pás dnů */}
      <div className="mt-6 grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-2.5">
        {Array.isArray(places) && places.map((place, i) => (
          <div key={i} className={i >= 3 ? 'hidden sm:block' : ''}>
            <MockDayChip offset={i} place={place} selected={i === 0} lng={lng} />
          </div>
        ))}
      </div>

      {/* Stránka dne + záložky */}
      <div className="mt-5 flex items-start">
        <div className="relative z-10 flex-1 min-w-0 rounded-[1.75rem] bg-white border border-gray-200/80 p-5 sm:p-8 shadow-[0_1px_2px_rgba(17,24,39,0.04),0_12px_32px_-16px_rgba(17,24,39,0.12)]">
          <p className="text-xl sm:text-3xl font-bold tracking-tight">{t('landing.mock.dayTitle')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-[12px] sm:text-[13px] text-gray-500">
            <span>{t('landing.mock.dayMeta')}</span>
            <span className="text-gray-300" aria-hidden="true">·</span>
            <span>{longDate}</span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-gray-50 px-2.5 py-1 font-semibold text-gray-900">
              <MapPin size={13} strokeWidth={2.5} className="text-accent" aria-hidden="true" />
              {t('landing.mock.place')}
            </span>
          </div>
          <div className="mt-5">
            {Array.isArray(plan) && plan.map((line, i) => (
              <p key={i} className="border-b border-gray-100 py-[7px] text-[14px] sm:text-[15px] text-gray-800 truncate">
                {line}
              </p>
            ))}
            <div className="h-9 border-b border-gray-100" />
            <div className="h-9 border-b border-gray-100 hidden sm:block" />
          </div>
        </div>

        <div className="hidden lg:flex flex-col w-44 shrink-0 pt-5">
          {/* eslint-disable-next-line no-unused-vars */}
          {tabs.map(({ Icon, label, status, active }) => (
            <div
              key={label}
              className={`-ml-px mb-1.5 rounded-r-xl px-3.5 py-2.5 flex items-start gap-2.5 ${
                active ? 'bg-white shadow-[6px_4px_14px_-8px_rgba(17,24,39,0.16)]' : 'bg-[#f1f1f4]'
              }`}
            >
              <Icon size={15} strokeWidth={2.25} className={`mt-0.5 shrink-0 ${active ? 'text-accent' : 'text-gray-500'}`} aria-hidden="true" />
              <div className="min-w-0">
                <p className={`text-[13px] font-semibold leading-snug ${active ? 'text-gray-900' : 'text-gray-700'}`}>{label}</p>
                <p className="text-[11px] text-gray-500 mt-0.5 truncate tabular-nums">{status}</p>
              </div>
            </div>
          ))}
          <span className="mt-2 ml-1 inline-flex items-center justify-center gap-1.5 h-11 rounded-xl bg-accent text-white text-[13px] font-semibold shadow-[0_6px_16px_-8px_rgba(37,99,235,0.7)]">
            <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
            {t('landing.mock.addExpense')}
          </span>
        </div>
      </div>
    </div>
  );
};

// ── Fotky z výletů — polaroidy místo pásu destinací ──────────────────────────
// Stačí nahrát fotky do src/assets/landing/photos (třeba 01-lisabon.webp);
// popisek se vezme z názvu souboru. Pod tři fotky zůstává pás destinací.
const PHOTO_FILES = import.meta.glob('../assets/landing/photos/*.{jpg,jpeg,png,webp,avif}', { eager: true, import: 'default' });
const PHOTOS = Object.entries(PHOTO_FILES)
  .sort(([a], [b]) => a.localeCompare(b))
  .slice(0, 6)
  .map(([path, src]) => ({
    src,
    caption: path.split('/').pop().replace(/\.[^.]+$/, '').replace(/^\d+[-_ ]*/, '').replace(/[-_]+/g, ' '),
  }));
const PHOTO_TILT = [-5, 3, -2, 4, -3, 2];

const PhotoStrip = () => {
  const { t } = useTranslation();
  return (
    <section className="relative pb-20 sm:pb-28">
      <p
        className="text-center text-blue-600 text-xl sm:text-2xl rotate-[-2deg] mb-6 select-none"
        style={{ fontFamily: "'Caveat', cursive" }}
      >
        {t('landing.photos.note')} ↴
      </p>
      <div className="flex gap-4 sm:gap-0 sm:justify-center overflow-x-auto sm:overflow-visible snap-x snap-mandatory px-6 pb-6 sm:pb-0 [scrollbar-width:none]">
        {PHOTOS.map((photo, i) => (
          <figure
            key={photo.src}
            className="group shrink-0 snap-center sm:-mx-3 bg-white p-2.5 pb-11 rounded-[4px] border border-gray-100 shadow-[0_18px_40px_-20px_rgba(17,24,39,0.4)] w-[200px] sm:w-[210px] lg:w-[230px] transition-transform duration-500 motion-reduce:transition-none xl:hover:!rotate-0 xl:hover:-translate-y-2 relative hover:z-10"
            style={{ transform: `rotate(${PHOTO_TILT[i % PHOTO_TILT.length]}deg)` }}
          >
            <img
              src={photo.src}
              alt={photo.caption}
              loading="lazy"
              decoding="async"
              className="w-full aspect-[4/5] object-cover rounded-[2px] bg-gray-100"
            />
            <figcaption
              className="absolute inset-x-0 bottom-2.5 text-center text-[22px] text-gray-700 capitalize truncate px-3"
              style={{ fontFamily: "'Caveat', cursive" }}
            >
              {photo.caption}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
};

// ── Vyrovnání — jediná tmavá sekce na stránce, nejsilnější funkce ─────────────
const SettleAvatar = ({ initials }) => (
  <span className="w-8 h-8 shrink-0 rounded-full bg-blue-50 ring-1 ring-blue-200 text-blue-700 flex items-center justify-center text-[10px] font-bold">
    {initials}
  </span>
);

const SettleCard = () => {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const c = (key) => t(`landing.settle.card.${key}`);
  const balances = [
    { initials: 'PV', name: c('you'), sub: c('youBack'), amount: formatEur(68.6, lng), tone: 'text-emerald-700' },
    { initials: 'JN', name: c('people.jana'), sub: c('back'), amount: formatEur(171.4, lng), tone: 'text-emerald-700' },
    { initials: 'TS', name: c('people.tomas'), sub: c('owes'), amount: formatEur(240, lng), tone: 'text-red-600' },
    { initials: 'EM', name: c('people.eva'), sub: c('settled'), amount: '—', tone: 'text-gray-400' },
  ];
  const payments = [
    { from: 'TS', fromName: c('people.tomas'), to: 'JN', toName: c('people.jana'), amount: formatEur(171.4, lng) },
    { from: 'TS', fromName: c('people.tomas'), to: 'PV', toName: c('you'), amount: formatEur(68.6, lng) },
  ];

  return (
    <div className="relative">
      {/* Právě přidaný výdaj — odkud se čísla vzala */}
      <div className="hidden sm:flex absolute -top-9 -left-6 z-10 items-center gap-3 rounded-2xl bg-white border border-gray-200 px-4 py-3 shadow-[0_18px_40px_-16px_rgba(0,0,0,0.45)] rotate-[-3deg]">
        <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
          <Wallet size={16} strokeWidth={2.25} aria-hidden="true" />
        </span>
        <div>
          <p className="text-[13px] font-semibold text-gray-900">
            {c('expense')} <span className="tabular-nums">· {formatEur(86, lng)}</span>
          </p>
          <p className="text-[11px] text-gray-500">{c('paidBy')}</p>
        </div>
      </div>

      <div className="rounded-[1.75rem] bg-white text-gray-900 p-6 sm:p-8 shadow-[0_40px_80px_-32px_rgba(0,0,0,0.6)]">
        <p className="text-xl font-bold tracking-tight">{c('title')}</p>
        <p className="text-[13px] text-gray-500 mt-0.5">{c('subtitle')}</p>
        <div className="mt-4 grid sm:grid-cols-2 gap-x-8">
          {balances.map((b) => (
            <div key={b.initials} className="flex items-center gap-3 py-3 border-b border-gray-100">
              <SettleAvatar initials={b.initials} />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold leading-tight truncate">{b.name}</p>
                <p className="text-[12px] text-gray-500">{b.sub}</p>
              </div>
              <span className={`ml-auto text-[14px] font-semibold tabular-nums ${b.tone}`}>{b.amount}</span>
            </div>
          ))}
        </div>
        <p className="mt-6 text-[13px] font-semibold text-gray-500">{c('suggested')}</p>
        <div className="mt-1">
          {payments.map((p, i) => (
            <div key={i} className="flex items-center gap-2.5 py-3 border-b border-gray-100 last:border-b-0">
              <SettleAvatar initials={p.from} />
              <span className="text-[13px] font-semibold text-gray-800">{p.fromName}</span>
              <ArrowRight size={14} strokeWidth={2.25} className="text-gray-400 shrink-0" aria-hidden="true" />
              <SettleAvatar initials={p.to} />
              <span className="text-[13px] font-semibold text-gray-800 truncate">{p.toName}</span>
              <span className="ml-auto text-[15px] font-bold tabular-nums">{p.amount}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const SettleSection = () => {
  const { t } = useTranslation();
  const points = t('landing.settle.points', { returnObjects: true });
  return (
    <section className="relative overflow-hidden bg-[#0b1020] text-white px-6 py-24 sm:py-32">
      <div
        className="absolute -top-40 right-[-10%] w-[640px] h-[640px] rounded-full bg-blue-600/25 blur-[140px] pointer-events-none"
        aria-hidden="true"
      />
      <div className="relative max-w-6xl mx-auto grid lg:grid-cols-[1fr_1.05fr] gap-16 lg:gap-20 items-center">
        <Reveal>
          <h2
            className="font-bold tracking-tight leading-[1.05]"
            style={{ fontSize: 'clamp(2.25rem, 4.6vw, 3.75rem)', textWrap: 'balance' }}
          >
            {t('landing.settle.title')}
          </h2>
          <p className="mt-6 text-gray-300 leading-relaxed text-base sm:text-lg max-w-lg" style={{ textWrap: 'pretty' }}>
            {t('landing.settle.body')}
          </p>
          {Array.isArray(points) && (
            <ul className="mt-8 space-y-3.5">
              {points.map((point, i) => (
                <li key={i} className="flex items-start gap-3 text-[15px] text-gray-100">
                  <span className="mt-0.5 w-5 h-5 shrink-0 rounded-full bg-white/10 text-blue-300 flex items-center justify-center">
                    <Check size={12} strokeWidth={3} aria-hidden="true" />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-8 text-[13px] text-gray-400">{t('landing.settle.note')}</p>
        </Reveal>
        <Reveal delay={0.15} className="pt-6 sm:pt-10 lg:pt-0">
          <SettleCard />
        </Reveal>
      </div>
    </section>
  );
};

// ── Telefon — Journeo na cestě ────────────────────────────────────────────────
const PhoneMock = () => {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const places = t('landing.mock.chipPlaces', { returnObjects: true });
  const plan = t('landing.mock.mobilePlan', { returnObjects: true });
  const longDate = mockDate(1).toLocaleDateString(lng, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const slots = [
    { Icon: NotebookText, label: t('tripDetail.notebook.program'), active: true },
    { Icon: PackageOpen, label: t('tripDetail.notebook.packing') },
    null,
    { Icon: Link2, label: t('tripDetail.mobile.links') },
    { Icon: Wallet, label: t('tripDetail.mobile.budget') },
  ];

  return (
    <div className="relative mx-auto w-[292px] sm:w-[310px] rounded-[3.1rem] bg-gray-900 p-[10px] shadow-[0_50px_90px_-36px_rgba(17,24,39,0.55)]">
      <div className="relative h-[610px] rounded-[2.6rem] bg-[#fbfbfd] overflow-hidden flex flex-col">
        {/* Stavový řádek */}
        <div className="relative flex items-center justify-between px-7 pt-3.5 text-[12px] font-semibold text-gray-900">
          <span className="tabular-nums">9:41</span>
          <span className="absolute left-1/2 top-2.5 -translate-x-1/2 w-[92px] h-[26px] rounded-full bg-gray-900" />
          <span className="flex items-center gap-1">
            <Signal size={13} strokeWidth={2.5} aria-hidden="true" />
            <Wifi size={13} strokeWidth={2.5} aria-hidden="true" />
            <BatteryFull size={16} strokeWidth={2} aria-hidden="true" />
          </span>
        </div>

        <div className="px-5 pt-6">
          <p className="flex items-center gap-1 text-[12px] font-semibold text-gray-500">
            <ChevronLeft size={14} strokeWidth={2.5} aria-hidden="true" />
            {t('landing.mock.trip')}
          </p>
        </div>
        <div className="mt-3 flex gap-2 px-4">
          {Array.isArray(places) && places.slice(0, 4).map((place, i) => (
            <div key={i} className="w-[64px] shrink-0">
              <MockDayChip offset={i} place={place} selected={i === 1} lng={lng} compact />
            </div>
          ))}
        </div>

        <div className="mx-3 mt-3 flex-1 rounded-t-[1.5rem] bg-white border border-b-0 border-gray-200/80 px-5 pt-5 shadow-[0_1px_2px_rgba(17,24,39,0.04),0_12px_32px_-16px_rgba(17,24,39,0.12)]">
          <p className="text-[24px] font-bold tracking-tight leading-tight">{t('landing.mock.mobileDayTitle')}</p>
          <p className="mt-1.5 text-[12px] text-gray-500">
            {t('landing.mock.mobileDayMeta')} · {longDate}
          </p>
          <div className="mt-4">
            {Array.isArray(plan) && plan.map((line, i) => (
              <p key={i} className="border-b border-gray-100 py-[7px] text-[14px] text-gray-800 truncate">{line}</p>
            ))}
            <div className="h-8 border-b border-gray-100" />
          </div>
        </div>

        {/* Spodní lišta jako v appce: Program · Balení · [+ Výdaj] · Odkazy · Rozpočet */}
        <div className="absolute inset-x-0 bottom-0 bg-white/95 border-t border-gray-200/80 pb-6 pt-1.5 px-1.5 grid grid-cols-5 items-end">
          {slots.map((slot, i) => (slot ? (
            <span key={i} className={`flex flex-col items-center gap-1 py-1.5 ${slot.active ? 'text-accent' : 'text-gray-600'}`}>
              <slot.Icon size={20} strokeWidth={slot.active ? 2.5 : 2} aria-hidden="true" />
              <span className="text-[10px] font-semibold truncate max-w-full">{slot.label}</span>
            </span>
          ) : (
            <span key={i} className="flex flex-col items-center gap-1 pb-1.5">
              <span className="-mt-5 w-12 h-12 rounded-2xl bg-accent text-white flex items-center justify-center shadow-[0_8px_20px_-8px_rgba(37,99,235,0.7)]">
                <Plus size={22} strokeWidth={2.5} aria-hidden="true" />
              </span>
              <span className="text-[10px] font-semibold text-blue-700">{t('landing.mock.addExpense')}</span>
            </span>
          )))}
        </div>
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 w-28 h-1 rounded-full bg-gray-900" aria-hidden="true" />
      </div>
    </div>
  );
};

const MobileSection = () => {
  const { t } = useTranslation();
  const points = t('landing.mobile.points', { returnObjects: true });
  const icons = [Smartphone, Map, FileText];
  return (
    <section className="relative px-6 py-24 sm:py-32">
      <Doodle name="plane" className="right-[6%] top-24 w-[96px] rotate-[6deg]" />
      <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-14 lg:gap-24 items-center">
        <Reveal className="order-2 lg:order-1">
          <PhoneMock />
        </Reveal>
        <Reveal delay={0.1} className="order-1 lg:order-2">
          <h2
            className="font-bold tracking-tight leading-[1.05]"
            style={{ fontSize: 'clamp(2.25rem, 4.6vw, 3.75rem)', textWrap: 'balance' }}
          >
            {t('landing.mobile.title')}
          </h2>
          <p className="mt-6 text-gray-600 leading-relaxed text-base sm:text-lg max-w-lg" style={{ textWrap: 'pretty' }}>
            {t('landing.mobile.body')}
          </p>
          {Array.isArray(points) && (
            <ul className="mt-8 space-y-4">
              {points.map((point, i) => {
                const Icon = icons[i] || Check;
                return (
                  <li key={i} className="flex items-start gap-3.5 text-[15px] text-gray-800">
                    <span className="w-9 h-9 shrink-0 rounded-xl bg-white border border-gray-200/80 text-accent flex items-center justify-center">
                      <Icon size={16} strokeWidth={2.25} aria-hidden="true" />
                    </span>
                    <span className="pt-1.5">{point}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Reveal>
      </div>
    </section>
  );
};

// ── Messy spreadsheet visual for the problem section ─────────────────────────
const SpreadsheetMock = () => {
  const { t } = useTranslation();

  const cols = [
    t('landing.problem.col1'),
    t('landing.problem.col2'),
    t('landing.problem.col3'),
    t('landing.problem.col4'),
  ];
  const rows = t('landing.problem.rows', { returnObjects: true });
  const rowMeta = [
    { bg: 'bg-red-50/80', expense: 'text-red-600 font-mono', status: 'text-red-600' },
    { bg: '', expense: 'text-emerald-600 font-mono', status: 'text-emerald-600' },
    { bg: 'bg-amber-50/80', expense: 'text-gray-500 font-mono', status: 'text-amber-600' },
    { bg: 'bg-red-50/60', expense: 'text-red-600 font-mono', status: 'text-red-600' },
    { bg: '', expense: 'text-gray-400 font-mono', status: 'text-gray-400' },
  ];

  return (
    <div className="relative">
      <div className="rounded-2xl border border-gray-200 bg-white shadow-[0_16px_48px_-16px_rgba(0,0,0,0.12)] overflow-hidden rotate-[-1deg]">
        <div className="flex items-center gap-2 px-4 py-3 bg-gray-50 border-b border-gray-100">
          <div className="w-3 h-3 rounded-full bg-red-400" />
          <div className="w-3 h-3 rounded-full bg-amber-400" />
          <div className="w-3 h-3 rounded-full bg-green-400" />
          <span className="ml-2 text-gray-400 text-[10px] font-mono truncate">
            {t('landing.problem.filename')}
          </span>
        </div>
        <div className="grid grid-cols-4 bg-gray-50/70 border-b border-gray-100">
          {cols.map((h, i) => (
            <div key={i} className="px-3 py-2 text-[9px] font-bold uppercase tracking-widest text-gray-400 border-r border-gray-100 last:border-r-0">
              {h}
            </div>
          ))}
        </div>
        {rows.map((row, i) => {
          const meta = rowMeta[i];
          const cells = [
            { text: row.dest, cls: 'text-gray-700 font-medium' },
            { text: row.date, cls: 'text-gray-500' },
            { text: row.expense, cls: meta.expense },
            { text: row.status, cls: meta.status },
          ];
          return (
            <div key={i} className={`grid grid-cols-4 border-b border-gray-100 last:border-b-0 ${meta.bg}`}>
              {cells.map((cell, j) => (
                <div key={j} className={`px-3 py-3 text-[11px] border-r border-gray-100/70 last:border-r-0 truncate ${cell.cls}`}>
                  {cell.text}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {/* Floating chat bubble */}
      <div className="absolute -right-3 sm:-right-8 -bottom-8 bg-white border border-gray-200 rounded-2xl p-3.5 w-52 shadow-xl rotate-[2deg]">
        <p className="text-gray-900 text-xs font-semibold">{t('landing.problem.chat.name')}</p>
        <p className="text-gray-600 text-[11px] mt-1 leading-snug">{t('landing.problem.chat.msg')}</p>
        <p className="text-gray-400 text-[10px] mt-2">{t('landing.problem.chat.ago')}</p>
      </div>
    </div>
  );
};

// ── Feature card vignettes ───────────────────────────────────────────────────
const EverythingVignette = () => {
  const { t } = useTranslation();
  const chips = [
    { icon: CalendarDays, key: 'itinerary' },
    { icon: Wallet, key: 'budget' },
    { icon: CheckSquare, key: 'packing' },
    { icon: Link2, key: 'documents' },
    { icon: FileText, key: 'pdf' },
  ];
  return (
    <div className="rounded-2xl bg-gray-50/80 border border-gray-100 p-4 sm:p-5">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center flex-shrink-0">
          <MapPin size={16} strokeWidth={2.25} />
        </div>
        <div className="min-w-0">
          <p className="text-gray-900 text-sm font-semibold truncate">{t('landing.solution.destination')}</p>
          <p className="text-gray-500 text-[11px] truncate">{t('landing.solution.dates')}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {/* eslint-disable-next-line no-unused-vars */}
        {chips.map(({ icon: Icon, key }) => (
          <span key={key} className="inline-flex items-center gap-1.5 rounded-full bg-white border border-gray-200 px-3 py-1.5 text-[11px] font-semibold text-gray-700">
            <Icon size={12} strokeWidth={2.25} className="text-blue-600" />
            {t(`landing.features.everything.${key}`)}
          </span>
        ))}
      </div>
    </div>
  );
};

const StatsVignette = () => {
  const { t } = useTranslation();
  return (
    <div className="flex gap-8">
      <div>
        <p className="text-4xl font-bold tracking-tighter text-gray-900">12</p>
        <p className="text-[11px] font-semibold text-gray-500 mt-1">{t('landing.features.stats.countries')}</p>
      </div>
      <div>
        <p className="text-4xl font-bold tracking-tighter text-gray-900">87</p>
        <p className="text-[11px] font-semibold text-gray-500 mt-1">{t('landing.features.stats.days')}</p>
      </div>
    </div>
  );
};

const CommunityVignette = () => {
  const { t } = useTranslation();
  const avatars = [
    { initials: 'JN', bg: 'bg-blue-500' },
    { initials: 'MK', bg: 'bg-emerald-500' },
    { initials: 'AT', bg: 'bg-violet-500' },
    { initials: 'PV', bg: 'bg-amber-500' },
  ];
  return (
    <div className="flex items-center gap-4">
      <div className="flex -space-x-2.5">
        {avatars.map((a) => (
          <div
            key={a.initials}
            className={`w-9 h-9 rounded-full ${a.bg} ring-2 ring-white flex items-center justify-center text-white text-[10px] font-bold`}
          >
            {a.initials}
          </div>
        ))}
      </div>
      <span className="text-[11px] font-semibold text-gray-600 bg-gray-100 rounded-full px-3 py-1.5">
        {t('landing.features.together.shared')}
      </span>
    </div>
  );
};

const MapVignette = () => {
  // Stylizovaná mini-mapa: jemná uliční mřížka, přerušovaná trasa a tři
  // špendlíky v barvách kategorií — evokuje mapu míst, ne reálný Leaflet.
  const pins = [
    { c: 'bg-accent', left: '15%', top: '78%' },
    { c: 'bg-emerald-500', left: '47%', top: '47%' },
    { c: 'bg-amber-500', left: '78%', top: '25%' },
  ];
  return (
    <div className="relative overflow-hidden rounded-2xl border border-gray-100 bg-[#eef1f6]">
      <div
        className="absolute inset-0 opacity-70"
        style={{
          backgroundImage:
            'linear-gradient(rgba(37,99,235,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(37,99,235,0.07) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
        }}
        aria-hidden="true"
      />
      <svg viewBox="0 0 320 176" className="relative w-full h-auto" aria-hidden="true">
        <path d="M-10 132 Q 70 112 140 130 T 330 122 L 330 190 L -10 190 Z" fill="rgba(37,99,235,0.05)" />
        <path
          d="M48 137 C 96 120 118 92 150 83 S 214 62 250 44"
          fill="none"
          stroke="#2563eb"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="4 8"
          opacity="0.8"
        />
      </svg>
      {pins.map((p, i) => (
        <span
          key={i}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: p.left, top: p.top }}
        >
          <span className={`flex w-6 h-6 items-center justify-center rounded-full ${p.c} text-white ring-2 ring-white shadow-md`}>
            <MapPin size={12} strokeWidth={2.5} />
          </span>
        </span>
      ))}
    </div>
  );
};

// ── What's new — inline changelog built from the same data as the modal ─────
const formatReleaseDate = (iso, lng) => {
  try {
    return new Date(iso).toLocaleDateString(lng, { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return iso;
  }
};

const ChangelogSection = () => {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const latest = CHANGELOG[0];
  return (
    <section id="changelog" className="relative px-6 pb-20 sm:pb-24 scroll-mt-28">
      <Reveal className="max-w-3xl mx-auto">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group w-full flex items-center gap-3 sm:gap-4 rounded-2xl border border-gray-200/80 bg-white/80 px-4 sm:px-5 py-3.5 text-left transition-colors hover:border-gray-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          <span className="shrink-0 rounded-lg bg-accent text-white text-[12px] font-bold tracking-wide px-2.5 py-1 tabular-nums">
            v{latest.version}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold text-gray-900 truncate">
              {t(`changelog.releases.${latest.key}.title`)}
            </span>
            <span className="block text-[12px] text-gray-500">
              {t('landing.changelog.compactLabel')} · {formatReleaseDate(latest.date, i18n.language)}
            </span>
          </span>
          <span className="hidden sm:inline shrink-0 text-[13px] font-semibold text-gray-600 group-hover:text-gray-900 transition-colors">
            {t('landing.changelog.viewFull')}
          </span>
          <ArrowRight size={16} strokeWidth={2.25} className="shrink-0 text-gray-400 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:text-gray-900 motion-reduce:transition-none" aria-hidden="true" />
        </button>
      </Reveal>
      <ChangelogModal isOpen={open} onClose={() => setOpen(false)} />
    </section>
  );
};

// ── FAQ ──────────────────────────────────────────────────────────────────────
const FaqItem = ({ item, index, open, onToggle }) => {
  const reduce = useReducedMotion();
  return (
    <div>
      <button
        type="button"
        id={`faq-question-${index}`}
        aria-expanded={open}
        aria-controls={`faq-answer-${index}`}
        onClick={onToggle}
        className="w-full flex items-center justify-between gap-4 py-5 text-left group"
      >
        <span className="text-gray-900 font-semibold text-[15px] sm:text-base group-hover:text-blue-700 transition-colors duration-300">
          {item.q}
        </span>
        <ChevronDown
          size={18}
          strokeWidth={2.5}
          className={`shrink-0 transition-transform duration-300 motion-reduce:transition-none ${
            open ? 'rotate-180 text-blue-600' : 'text-gray-400 group-hover:text-gray-600'
          }`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={`faq-answer-${index}`}
            role="region"
            aria-labelledby={`faq-question-${index}`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.45, ease: EASE }}
            className="overflow-hidden"
          >
            <p
              className="pb-6 pr-8 text-gray-600 leading-relaxed text-[15px] sm:text-base"
              style={{ textWrap: 'pretty' }}
            >
              {item.a}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const FaqSection = () => {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = React.useState(0);
  const items = t('landing.faq.items', { returnObjects: true });

  if (!Array.isArray(items)) return null;

  return (
    <section id="faq" className="relative px-6 pb-24 sm:pb-32 scroll-mt-24">
      <div className="max-w-6xl mx-auto lg:grid lg:grid-cols-[1fr_1.5fr] gap-10 lg:gap-20 items-start">
        <Reveal className="mb-10 lg:mb-0 lg:sticky lg:top-28">
          <h2
            className="font-bold tracking-tight leading-[1.08]"
            style={{ fontSize: 'clamp(1.9rem, 3.5vw, 2.75rem)', textWrap: 'balance' }}
          >
            {t('landing.faq.title')}
          </h2>
          <p className="mt-4 text-gray-600 leading-relaxed text-base sm:text-lg max-w-md" style={{ textWrap: 'pretty' }}>
            {t('landing.faq.subtitle')}
          </p>
          <Doodle name="qmark" inline className="w-[58px] mt-10 rotate-[-8deg]" />
        </Reveal>
        <Reveal delay={0.1}>
          <div className="divide-y divide-gray-200/80 border-y border-gray-200/80">
            {items.map((item, i) => (
              <FaqItem
                key={i}
                item={item}
                index={i}
                open={openIndex === i}
                onToggle={() => setOpenIndex(openIndex === i ? -1 : i)}
              />
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
};

// ── Page ─────────────────────────────────────────────────────────────────────
const LandingPage = () => {
  useForceLightTheme();
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const { user } = useAuth();
  // Sem vede konec zkušebního režimu (api.js po smazání hosta).
  const [searchParams] = useSearchParams();
  const trialEnded = searchParams.get('trial') === 'ended';

  const heroEntrance = (delay) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 26 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.8, delay, ease: EASE },
        };

  const scrollToId = (id) => (e) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({
      behavior: reduce ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const latestRelease = CHANGELOG[0];

  return (
    <div className="relative min-h-screen bg-[#fbfbfd] text-gray-900 font-sans selection:bg-blue-500/30 overflow-x-clip">
      <Navbar variant="light" />

      {/* Faint dot-grid, like graph paper in a travel journal */}
      <div
        className="absolute inset-0 z-0 pointer-events-none opacity-70"
        style={{
          backgroundImage: 'radial-gradient(rgba(37,99,235,0.16) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
          maskImage: 'linear-gradient(to bottom, transparent, black 320px, black calc(100% - 400px), transparent)',
          WebkitMaskImage: 'linear-gradient(to bottom, transparent, black 320px, black calc(100% - 400px), transparent)',
        }}
        aria-hidden="true"
      />

      {/* Ambient glow, same family as the dashboard background */}
      <div className="absolute inset-x-0 top-0 h-[900px] z-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="absolute -top-56 left-1/2 -translate-x-1/2 w-[900px] h-[900px] rounded-full bg-blue-500/10 blur-[120px]" />
        <div className="absolute -top-24 -right-40 w-[600px] h-[600px] rounded-full bg-purple-500/10 blur-[100px]" />
      </div>

      <main className="relative z-10">
        {/* ── Hero ── */}
        <section className="relative px-6 pt-[calc(9rem+var(--safe-top))] sm:pt-[calc(11rem+var(--safe-top))] pb-14 sm:pb-16 text-center">
          <Doodle name="plane" className="left-[8%] top-32 w-[120px] rotate-[-3deg]" delay={1.2} />
          <FloatIn className="left-[3%] top-64" delay={0.9} rotate={-5}>
            <PackingCard />
          </FloatIn>
          <FloatIn className="right-[3%] top-40" delay={1.05} rotate={4}>
            <TicketCard />
          </FloatIn>
          <FloatIn className="right-[6%] top-[24rem]" delay={1.2} rotate={-2} drift={6}>
            <SharedChip />
          </FloatIn>
          {trialEnded && (
            <p role="status" className="mx-auto mb-6 max-w-md px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-[14px] font-medium text-amber-900">
              {t('guest.endedNotice')}
            </p>
          )}
          <motion.div {...heroEntrance(0)} className="mb-6 sm:mb-7">
            <a
              href="#changelog"
              onClick={scrollToId('changelog')}
              className="inline-flex items-center gap-2 rounded-full bg-blue-50 border border-blue-100 pl-1.5 pr-3 py-1.5 text-[13px] font-semibold text-blue-700 hover:bg-blue-100 transition-colors max-w-full"
            >
              <span className="shrink-0 rounded-full bg-accent text-white text-[10px] font-bold uppercase tracking-wide px-2 py-0.5">
                {t('landing.hero.newBadge')} v{latestRelease.version}
              </span>
              <span className="truncate">{t(`changelog.releases.${latestRelease.key}.title`)}</span>
              <ChevronDown size={14} strokeWidth={2.5} className="shrink-0 text-blue-500" />
            </a>
          </motion.div>

          <motion.h1
            {...heroEntrance(0.1)}
            className="font-bold tracking-tight leading-[1.05] max-w-3xl mx-auto"
            style={{ fontSize: 'clamp(2.5rem, 5.5vw, 4.5rem)', textWrap: 'balance' }}
          >
            {t('landing.hero.title')}
          </motion.h1>

          <motion.p
            {...heroEntrance(0.25)}
            className="mt-5 sm:mt-6 text-gray-600 max-w-xl mx-auto leading-relaxed text-base sm:text-lg"
            style={{ textWrap: 'pretty' }}
          >
            {t('landing.hero.subtitle')}
          </motion.p>

          <motion.div {...heroEntrance(0.4)} className="mt-8 sm:mt-10 flex flex-col items-center gap-4">
            <HeroPlanForm />
            <p className="text-[13px] font-medium text-gray-500">
              {t('landing.hero.microcopy')}
              <span className="mx-2 text-gray-300" aria-hidden="true">·</span>
              <a href="#features" onClick={scrollToId('features')} className="font-semibold text-gray-700 hover:text-gray-900 underline-offset-4 hover:underline">
                {t('landing.hero.secondary')}
              </a>
            </p>
          </motion.div>
        </section>

        {/* ── Product mock ── */}
        <section className="relative px-6 pb-16 sm:pb-20">
          <Doodle name="compass" className="left-[7%] bottom-20 w-[72px] rotate-[-6deg]" />
          <FloatIn className="right-[5%] top-24" delay={0.8} rotate={3} drift={6}>
            <WeatherChip />
          </FloatIn>
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.55, ease: EASE }}
            className="relative max-w-4xl mx-auto"
          >
            {/* Handwritten note */}
            <div
              className="absolute -top-10 right-4 sm:right-10 rotate-[-4deg] text-blue-600 text-xl sm:text-2xl select-none pointer-events-none"
              style={{ fontFamily: "'Caveat', cursive" }}
              aria-hidden="true"
            >
              {t('landing.hero.note')} ↴
            </div>
            <TripNotebookMock />
          </motion.div>
        </section>

        {/* ── Fotky z výletů, dokud nejsou, pás destinací ── */}
        {PHOTOS.length >= 3 ? <PhotoStrip /> : <DestinationMarquee />}

        {/* ── Problem ── */}
        <section className="relative px-6 py-20 sm:py-28 bg-white border-y border-gray-100">
          <Doodle name="scribble" className="right-[4%] top-8 w-[110px] rotate-[4deg]" />
          <Doodle name="suitcase" className="left-[5%] bottom-14 w-[68px] rotate-[4deg]" />
          <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-14 lg:gap-20 items-center">
            <Reveal>
              <h2
                className="font-bold tracking-tight leading-[1.08]"
                style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)', textWrap: 'balance' }}
              >
                {t('landing.problem.title')}{' '}
                <span className="text-gray-400">{t('landing.problem.titleAlt')}</span>
              </h2>
              <p className="mt-6 text-gray-600 leading-relaxed text-base sm:text-lg max-w-lg" style={{ textWrap: 'pretty' }}>
                {t('landing.problem.body')}
              </p>
              <p className="mt-4 text-gray-900 font-medium leading-relaxed text-base sm:text-lg max-w-lg" style={{ textWrap: 'pretty' }}>
                {t('landing.problem.body2')}
              </p>
            </Reveal>
            <Reveal delay={0.15} className="pb-10 lg:pb-0">
              <SpreadsheetMock />
            </Reveal>
          </div>
        </section>

        {/* ── Features ── */}
        <section id="features" className="relative px-6 py-24 sm:py-32 scroll-mt-24">
          <Doodle name="suitcase" className="left-[6%] top-20 w-[82px] rotate-[-5deg]" />
          <Doodle name="mountains" className="right-[5%] top-48 w-[104px] rotate-[3deg]" delay={0.15} />
          <Doodle name="stars" className="left-[4%] bottom-16 w-[64px]" delay={0.1} />
          <Doodle name="ticket" className="right-[6%] bottom-20 w-[90px] rotate-[-3deg]" delay={0.2} />
          <div className="max-w-6xl mx-auto">
            <Reveal className="text-center max-w-2xl mx-auto mb-14 sm:mb-16">
              <h2
                className="font-bold tracking-tight leading-[1.08]"
                style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)', textWrap: 'balance' }}
              >
                {t('landing.features.title')}
              </h2>
              <p className="mt-5 text-gray-600 leading-relaxed text-base sm:text-lg" style={{ textWrap: 'pretty' }}>
                {t('landing.features.subtitle')}
              </p>
            </Reveal>

            <div className="grid lg:grid-cols-3 gap-5">
              {/* Everything in one place — wide */}
              <Reveal className="lg:col-span-2">
                <div className="h-full rounded-[2rem] border border-gray-200/70 bg-white/70 backdrop-blur-sm p-7 sm:p-9 transition-all duration-300 xl:hover:-translate-y-1 xl:hover:border-gray-300/80 xl:hover:shadow-[0_20px_48px_-24px_rgba(37,99,235,0.25)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 grid sm:grid-cols-2 gap-8 items-center">
                  <div>
                    <h3 className="text-xl font-bold tracking-tight mb-2.5">{t('landing.features.everything.title')}</h3>
                    <p className="text-gray-600 leading-relaxed text-[15px]">{t('landing.features.everything.description')}</p>
                  </div>
                  <EverythingVignette />
                </div>
              </Reveal>

              {/* Plánování spolu */}
              <Reveal delay={0.1}>
                <div className="h-full rounded-[2rem] border border-gray-200/70 bg-white/70 backdrop-blur-sm p-7 sm:p-9 transition-all duration-300 xl:hover:-translate-y-1 xl:hover:border-gray-300/80 xl:hover:shadow-[0_20px_48px_-24px_rgba(37,99,235,0.25)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 flex flex-col justify-between gap-8">
                  <div>
                    <h3 className="text-xl font-bold tracking-tight mb-2.5">{t('landing.features.together.title')}</h3>
                    <p className="text-gray-600 leading-relaxed text-[15px]">{t('landing.features.together.description')}</p>
                  </div>
                  <CommunityVignette />
                </div>
              </Reveal>

              {/* Statistics */}
              <Reveal>
                <div className="h-full rounded-[2rem] border border-gray-200/70 bg-white/70 backdrop-blur-sm p-7 sm:p-9 transition-all duration-300 xl:hover:-translate-y-1 xl:hover:border-gray-300/80 xl:hover:shadow-[0_20px_48px_-24px_rgba(37,99,235,0.25)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 flex flex-col justify-between gap-8">
                  <div>
                    <h3 className="text-xl font-bold tracking-tight mb-2.5">{t('landing.features.stats.title')}</h3>
                    <p className="text-gray-600 leading-relaxed text-[15px]">{t('landing.features.stats.description')}</p>
                  </div>
                  <StatsVignette />
                </div>
              </Reveal>

              {/* Map — wide */}
              <Reveal delay={0.1} className="lg:col-span-2">
                <div className="h-full rounded-[2rem] border border-gray-200/70 bg-white/70 backdrop-blur-sm p-7 sm:p-9 transition-all duration-300 xl:hover:-translate-y-1 xl:hover:border-gray-300/80 xl:hover:shadow-[0_20px_48px_-24px_rgba(37,99,235,0.25)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 grid sm:grid-cols-2 gap-8 lg:gap-12 items-center">
                  <div>
                    <h3 className="text-xl font-bold tracking-tight mb-2.5">{t('landing.features.map.title')}</h3>
                    <p className="text-gray-600 leading-relaxed text-[15px]">{t('landing.features.map.description')}</p>
                  </div>
                  <div className="w-full sm:max-w-md sm:ml-auto">
                    <MapVignette />
                  </div>
                </div>
              </Reveal>
            </div>

            {/* CTA tam, kde se lidé po přečtení funkcí rozhodují */}
            <Reveal className="mt-12 sm:mt-14 flex flex-col items-center gap-3 text-center">
              <PlanTripButton placement="landing_features" />
              <p className="text-[13px] font-medium text-gray-500">{t('landing.hero.microcopy')}</p>
            </Reveal>
          </div>
        </section>

        {/* ── Vyrovnání ── */}
        <SettleSection />

        {/* ── Na cestě v telefonu ── */}
        <MobileSection />

        {/* ── What's new ── */}
        <ChangelogSection />

        {/* ── FAQ ── */}
        <FaqSection />

        {/* ── CTA ── */}
        <section className="relative px-6 pb-24 sm:pb-32">
          <Doodle name="arrow" className="left-[3%] top-16 w-[80px]" />
          <Doodle name="plane" className="right-[5%] top-10 w-[86px] rotate-[8deg]" delay={0.15} />
          <Reveal className="max-w-5xl mx-auto">
            <div className="relative overflow-hidden rounded-[2.5rem] bg-accent px-6 py-16 sm:p-20 text-center shadow-[0_32px_80px_-32px_rgba(37,99,235,0.55)]">
              <div
                className="absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[560px] rounded-full bg-blue-400/30 blur-[100px] pointer-events-none"
                aria-hidden="true"
              />
              <div className="relative">
                <p
                  className="text-blue-100 text-2xl sm:text-3xl rotate-[-2deg] mb-4 select-none"
                  style={{ fontFamily: "'Caveat', cursive" }}
                >
                  {t('landing.cta.script')}
                </p>
                <h2
                  className="text-white font-bold tracking-tight leading-[1.05] mb-5"
                  style={{ fontSize: 'clamp(2.2rem, 5vw, 3.75rem)', textWrap: 'balance' }}
                >
                  {t('landing.cta.title')}
                </h2>
                <p className="text-blue-100 leading-relaxed max-w-md mx-auto text-base sm:text-lg mb-9" style={{ textWrap: 'pretty' }}>
                  {t('landing.cta.subtitle')}
                </p>
                <PlanTripButton placement="landing_cta" variant="light" />
                <p className="mt-5 text-[13px] font-medium text-blue-100">{t('landing.hero.microcopy')}</p>
                {!user && (
                  <p className="mt-2 text-[13px] font-medium text-blue-100">
                    {t('landing.cta.haveAccount')}{' '}
                    <Link to="/auth" className="inline-flex items-center min-h-11 font-semibold text-white underline-offset-4 hover:underline">
                      {t('landing.cta.signIn')}
                    </Link>
                  </p>
                )}
              </div>
            </div>
          </Reveal>
        </section>

        {/* ── Feedback ── */}
        <section className="relative px-6 pb-24 sm:pb-28">
          <Doodle name="heart" className="right-[17%] top-8 w-[52px] rotate-[8deg]" />
          <Doodle name="pin" className="left-[15%] top-4 w-[46px] rotate-[-6deg]" delay={0.1} />
          <Reveal className="max-w-xl mx-auto text-center">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mb-4" style={{ textWrap: 'balance' }}>
              {t('landing.feedback.title')}
            </h2>
            <p className="text-gray-600 leading-relaxed" style={{ textWrap: 'pretty' }}>
              {t('landing.feedback.subtitle')}
            </p>
            <div className="mt-5 mb-8">
              <p
                className="text-blue-600 text-2xl sm:text-3xl rotate-[-2deg] select-none"
                style={{ fontFamily: "'Caveat', cursive" }}
              >
                {t('landing.story.signature')}
              </p>
              <p className="text-gray-400 text-sm mt-0.5">{t('landing.story.role')}</p>
            </div>
            <a
              href="mailto:petr@vorlos.eu"
              className="inline-flex items-center gap-2.5 font-semibold text-gray-900 rounded-full px-7 py-3.5 border border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm transition-all duration-300"
            >
              <Mail size={16} strokeWidth={2.25} className="text-blue-600" />
              petr@vorlos.eu
            </a>
          </Reveal>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="relative z-10 py-8 px-6 text-sm font-medium text-gray-500 bg-white border-t border-gray-100">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>
            &copy; {new Date().getFullYear()}{' '}
            <a
              href="https://vorlos.eu"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-gray-900 transition-colors"
            >
              Petr Vorlíček
            </a>
            . {t('landing.footer.madeWith')}
          </p>
          <div className="flex items-center gap-6">
            <VersionBadge className="text-[11px] font-bold tracking-wide px-2 py-0.5 rounded-md bg-gray-100 border border-gray-200 text-gray-500 hover:text-gray-900 hover:bg-gray-200 transition-colors" />
            <Link to="/privacy" className="hover:text-gray-900 transition-colors">
              {t('landing.footer.privacy')}
            </Link>
            <Link to="/terms" className="hover:text-gray-900 transition-colors">
              {t('landing.footer.terms')}
            </Link>
            <button type="button" onClick={openCookieSettings} className="hover:text-gray-900 transition-colors">
              {t(MARKETING_ENABLED ? 'landing.footer.cookies' : 'landing.footer.privacySettings')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
