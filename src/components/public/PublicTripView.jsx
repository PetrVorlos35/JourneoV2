import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  MapPin, Calendar, PackageOpen, Link as LinkIcon,
  ExternalLink, Heart, Check, AlertCircle,
  Layout, Info, ArrowRight, Sun, Moon, CopyPlus, Loader2
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { startWelcome } from '../../utils/onboarding';
import { format, eachDayOfInterval } from 'date-fns';
import { cs, enUS } from 'date-fns/locale';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api';
import JourneoLogoWhite from '../../assets/Journeo_whitelogo.png';
import JourneoLogoBlack from '../../assets/Journeo_blacklogo.png';
import LandingLanguageSwitcher from '../LandingLanguageSwitcher';
import UserAvatar from '../ui/UserAvatar';
import CoverImage from '../ui/CoverImage';
import Skeleton from '../ui/Skeleton';
import useForceLightTheme from '../../hooks/useForceLightTheme';
import { track } from '../../utils/analytics';
import { formatTripRange } from '../../utils/tripFormat';

const PublicTripView = () => {
  const { token } = useParams();
  const { t, i18n } = useTranslation();
  const [trip, setTrip] = useState(null);
  const [owner, setOwner] = useState(null);
  const [likes, setLikes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeView, setActiveView] = useState(0);
  const [mobileView, setMobileView] = useState('itinerary');
  // Sdílený výlet je výchozí světlý; tmavý jen když si ho návštěvník sám přepne.
  // Light-lock drží `dark` z motivu aplikace mimo, o tmavý režim se stará wrapper níž.
  useForceLightTheme();
  const [isDark, setIsDark] = useState(() => localStorage.getItem('ptv-theme') === 'dark');

  const dateLocale = i18n.language?.startsWith('en') ? enUS : cs;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading, startGuest } = useAuth();
  const [copying, setCopying] = useState(false);
  const autoCopyRef = useRef(false);

  // „Zkopírovat si výlet“: bez účtu přes zkušební režim, v nouzi přes
  // registraci a zpět s ?copy=1, které kopii dokončí samo. Hotová kopie se pamatuje v sessionStorage, aby obnovení
  // stránky s ?copy=1 nezaložilo druhou.
  const copyKey = `journeo_copied_${token}`;
  const copyTrip = async () => {
    if (!user) {
      // Bez účtu: zkušební režim (bez ukázky, výlet má) a hned kopie.
      // Když se host nezaloží (limit, výpadek), jde se přes registraci.
      setCopying(true);
      track('guest_trial_clicked', { placement: 'share_copy' });
      try {
        await startGuest({ sample: false });
      } catch (err) {
        setCopying(false);
        navigate('/auth', { state: { from: `/share/${token}?copy=1`, trialError: err.message } });
        return;
      }
    }
    let existing = null;
    try { existing = sessionStorage.getItem(copyKey); } catch { /* bez úložiště */ }
    if (existing) {
      navigate(`/dashboard/trip/${existing}`);
      return;
    }
    setCopying(true);
    try {
      const { trip: copy } = await api.trips.copyFromShare(token);
      try { sessionStorage.setItem(copyKey, copy.id); } catch { /* bez úložiště */ }
      startWelcome(copy.id, 'copy');
      toast.success(t('publicTrip.copy.done'));
      navigate(`/dashboard/trip/${copy.id}`);
    } catch (err) {
      toast.error(err.message || t('publicTrip.copy.error'));
      setCopying(false);
    }
  };

  useEffect(() => {
    if (autoCopyRef.current || authLoading || !user || !trip) return;
    if (searchParams.get('copy') !== '1') return;
    autoCopyRef.current = true;
    copyTrip();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user, trip, searchParams]);

  const copyBusy = copying || (searchParams.get('copy') === '1' && !!user);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    localStorage.setItem('ptv-theme', next ? 'dark' : 'light');
  };

  useEffect(() => {
    api.public.getTrip(token)
      .then(data => {
        setTrip(data.trip);
        setOwner(data.owner);
        setLikes(data.likes);
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  const handleMobileNav = (view) => {
    setMobileView(view);
    if (view === 'packing') setActiveView('packing');
    else if (view === 'documents') setActiveView('documents');
    else if (view === 'itinerary' && typeof activeView !== 'number') setActiveView(0);
  };

  const ThemeToggle = () => (
    <button
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="w-8 h-8 flex items-center justify-center rounded-full text-gray-500 dark:text-white/50 hover:text-primary hover:bg-subtle transition-all duration-200 cursor-pointer"
    >
      {isDark ? <Sun size={16} strokeWidth={2} /> : <Moon size={16} strokeWidth={2} />}
    </button>
  );

  if (loading) {
    return (
      <div className={isDark ? 'dark' : ''}>
        <div className="min-h-screen bg-[#fbfbfd] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-[calc(6rem+var(--safe-top))] lg:pt-[calc(8rem+var(--safe-top))] pb-28 lg:pb-16 w-full">
            <div className="mb-6 lg:mb-12 space-y-4">
              <div className="flex items-center gap-2.5">
                <Skeleton className="w-9 h-9" rounded="rounded-full" />
                <Skeleton className="h-4 w-32" />
              </div>
              <Skeleton className="h-12 w-2/3" />
              <Skeleton className="h-5 w-48" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 rounded-[1.5rem]" />
                ))}
              </div>
              <div className="space-y-4">
                <Skeleton className="h-44 rounded-[2rem]" />
                <Skeleton className="h-32 rounded-[2rem]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className={isDark ? 'dark' : ''}>
        <div className="min-h-screen bg-[#fbfbfd] dark:bg-neutral-950 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-3xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-6">
            <AlertCircle size={28} className="text-red-400" strokeWidth={2} />
          </div>
          <h1 className="text-2xl font-bold text-primary mb-3 tracking-tight">
            {t('publicTrip.notFound.title')}
          </h1>
          <p className="text-gray-400 dark:text-white/40 text-[15px] mb-8 max-w-sm leading-relaxed">
            {error || t('publicTrip.notFound.desc')}
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-6 py-3.5 bg-accent hover:bg-accent-hover text-white font-bold rounded-2xl transition-colors duration-200 text-[14px] cursor-pointer"
          >
            {t('publicTrip.notFound.cta')}
            <ArrowRight size={16} strokeWidth={2.5} />
          </Link>
        </div>
      </div>
    );
  }

  const dailyPlans = (() => {
    try {
      const days = eachDayOfInterval({ start: new Date(trip.startDate), end: new Date(trip.endDate) });
      return days.map((date, index) => {
        const existing = trip.activities?.[index];
        return {
          date,
          title: existing?.title || `${t('publicTrip.day')} ${index + 1}`,
          plan: existing?.plan || '',
          location: existing?.location || '',
        };
      });
    } catch { return []; }
  })();

  const packingList = trip.packingList || [];
  const documents = trip.documents || [];
  const ownerName = owner ? `${owner.first_name || ''} ${owner.last_name || ''}`.trim() : '';

  const mobileNavItems = [
    { id: 'itinerary', icon: Layout,      label: t('publicTrip.tabs.itinerary') },
    { id: 'packing',   icon: PackageOpen, label: t('publicTrip.tabs.packing') },
    { id: 'documents', icon: LinkIcon,    label: t('publicTrip.tabs.documents') },
    { id: 'info',      icon: Info,        label: t('tripDetail.tabs.details') },
  ];

  return (
    <div className={isDark ? 'dark' : ''}>
      <div className="min-h-screen bg-[#fbfbfd] dark:bg-neutral-950 text-primary transition-colors duration-300">

        {/* ── Floating navbar ── */}
        <nav className="fixed top-[max(1.5rem,calc(var(--safe-top)+0.5rem))] left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-3xl rounded-full glass-nav px-2 py-2">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2 pl-4 group cursor-pointer">
              <img
                src={isDark ? JourneoLogoWhite : JourneoLogoBlack}
                alt="Journeo"
                className="h-8 w-auto object-contain transition-transform duration-300 group-hover:scale-105"
              />
              <span className="font-semibold text-lg tracking-tight text-primary">Journeo</span>
            </Link>
            <div className="flex items-center gap-1 pr-1">
              <ThemeToggle />
              <LandingLanguageSwitcher isDark={isDark} />
            </div>
          </div>
        </nav>

        {/* ── Mobile bottom nav ── */}
        <div className="lg:hidden fixed bottom-4 left-4 right-4 z-50">
          <div className="glass-panel rounded-[2rem] flex justify-around items-center px-1 py-2">
            {mobileNavItems.map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                onClick={() => handleMobileNav(id)}
                className={`flex flex-col items-center gap-1 flex-1 py-1.5 transition-all duration-200 cursor-pointer rounded-2xl ${
                  mobileView === id
                    ? 'text-accent'
                    : 'text-gray-400 dark:text-white/35 hover:text-gray-700 dark:hover:text-white/60'
                }`}
              >
                <Icon size={20} strokeWidth={mobileView === id ? 2.5 : 2} />
                <span className="text-[11px] font-semibold leading-none">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* ── Page wrapper ── */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-[calc(6rem+var(--safe-top))] lg:pt-[calc(8rem+var(--safe-top))] pb-28 lg:pb-16 w-full flex flex-col min-h-screen">

          {/* ── Header ── */}
          <div className="mb-6 lg:mb-12">
            <CoverImage trip={trip} eager sizes="(min-width: 1280px) 1216px, 100vw" className="h-[160px] sm:h-[260px] rounded-[1.75rem] mb-6 lg:mb-8" />
            {ownerName && (
              <div className="flex items-center gap-2.5 mb-4">
                <UserAvatar user={owner} size="sm" />
                <span className="text-[13px] font-semibold text-gray-500 dark:text-white/40">{ownerName}</span>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-gray-100 dark:bg-white/5 border border-default text-gray-400 dark:text-white/30 ml-1">
                  {t('publicTrip.readOnly')}
                </span>
              </div>
            )}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-3xl lg:text-5xl font-bold text-primary leading-tight tracking-tight mb-2 truncate" style={{ textWrap: 'balance' }}>
                  {trip.title}
                </h1>
                <p className="text-gray-400 dark:text-white/40 flex items-center gap-2 text-[13px] font-medium">
                  <Calendar size={14} strokeWidth={2.5} />
                  {formatTripRange(trip, i18n.language)}
                </p>
                <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <button
                    onClick={copyTrip}
                    disabled={copyBusy}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl px-5 min-h-[48px] bg-accent text-white text-[15px] font-semibold hover:bg-accent-hover shadow-[0_6px_16px_-8px_rgba(37,99,235,0.7)] active:scale-[0.97] transition-all cursor-pointer disabled:opacity-80 disabled:cursor-wait"
                  >
                    {copyBusy ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <CopyPlus size={17} strokeWidth={2.25} aria-hidden="true" />}
                    {copyBusy ? t('publicTrip.copy.busy') : t('publicTrip.copy.cta')}
                  </button>
                  <p className="text-[12px] font-medium text-gray-500 dark:text-white/40">{t('publicTrip.copy.hint')}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-gray-300 dark:text-white/25 select-none shrink-0 mt-1">
                <Heart size={15} strokeWidth={2} />
                <span className="text-[13px] font-semibold tabular-nums">{likes}</span>
              </div>
            </div>
          </div>

          {/* ── 12-col grid ── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 flex-1 min-h-0">

            {/* ── Desktop Sidebar ── */}
            <div className="hidden lg:block lg:col-span-3">
              <div className="sticky top-24 flex flex-col gap-6 max-h-[calc(100vh-7rem)]">

                {/* Tools */}
                <div className="glass-card p-6 space-y-2 shrink-0">
                  <h3 className="font-semibold text-gray-400 dark:text-white/40 text-[11px] mb-4 ml-2">
                    {t('tripDetail.tabs.tools')}
                  </h3>
                  <button
                    onClick={() => { setActiveView('packing'); setMobileView('packing'); }}
                    className={`w-full flex items-center gap-3 text-left px-4 py-3.5 rounded-xl transition-all duration-300 font-bold cursor-pointer ${
                      activeView === 'packing'
                        ? 'bg-active text-accent'
                        : 'text-gray-500 dark:text-white/50 hover:text-primary hover:bg-gray-100 dark:hover:bg-white/5'
                    }`}
                  >
                    <PackageOpen size={18} strokeWidth={2.5} /> {t('publicTrip.tabs.packing')}
                  </button>
                  <button
                    onClick={() => { setActiveView('documents'); setMobileView('documents'); }}
                    className={`w-full flex items-center gap-3 text-left px-4 py-3.5 rounded-xl transition-all duration-300 font-bold cursor-pointer ${
                      activeView === 'documents'
                        ? 'bg-active text-accent'
                        : 'text-gray-500 dark:text-white/50 hover:text-primary hover:bg-gray-100 dark:hover:bg-white/5'
                    }`}
                  >
                    <LinkIcon size={18} strokeWidth={2.5} /> {t('publicTrip.tabs.documents')}
                  </button>
                </div>

                {/* Day list */}
                <div className="glass-card p-6 flex flex-col min-h-0 flex-1 overflow-hidden">
                  <h3 className="font-semibold text-gray-400 dark:text-white/40 text-[11px] mb-4 ml-2 shrink-0">
                    {t('publicTrip.tabs.itinerary')}
                  </h3>
                  <div className="space-y-2 overflow-y-auto pr-2 custom-scrollbar flex-1">
                    {dailyPlans.map((day, index) => (
                      <button
                        key={index}
                        onClick={() => { setActiveView(index); setMobileView('itinerary'); }}
                        className={`w-full flex items-center justify-between text-left px-4 py-4 rounded-xl transition-all duration-300 cursor-pointer ${
                          activeView === index
                            ? 'bg-accent text-white shadow-md shadow-blue-500/20'
                            : 'text-primary bg-field hover:bg-subtle'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate text-[15px]">{day.title}</div>
                          <div className={`text-[11px] mt-1 font-medium ${activeView === index ? 'text-blue-200' : 'text-gray-400 dark:text-white/30'}`}>
                            {format(new Date(day.date), 'EEE, dd.MM.', { locale: dateLocale })}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

              </div>
            </div>

            {/* ── Main content ── */}
            <div className="lg:col-span-9 flex flex-col min-h-0">

              {/* ── Mobile Info tab ── */}
              <div className={`${mobileView === 'info' ? 'block' : 'hidden'} lg:hidden animate-in fade-in duration-300`}>
                <div className="glass-card p-6">
                  <h2 className="font-bold text-xl mb-6 flex items-center gap-3 text-primary tracking-tight">
                    <div className="w-9 h-9 bg-active text-accent rounded-xl flex items-center justify-center shrink-0">
                      <Info size={18} strokeWidth={2.5} />
                    </div>
                    {t('tripDetail.info.title')}
                  </h2>
                  <div className="space-y-5">
                    {ownerName && (
                      <div className="flex justify-between items-center pb-4 border-b border-subtle">
                        <span className="text-gray-400 dark:text-white/40 text-[12px] font-medium">{t('readOnlyTrip.info.author')}</span>
                        <div className="flex items-center gap-2">
                          <UserAvatar user={owner} size="sm" />
                          <span className="font-bold text-primary text-[14px]">{ownerName}</span>
                        </div>
                      </div>
                    )}
                    <div className="flex justify-between items-center pb-4 border-b border-subtle">
                      <span className="text-gray-400 dark:text-white/40 text-[12px] font-medium">{t('tripDetail.info.date')}</span>
                      <span className="font-bold text-primary text-[13px]">
                        {formatTripRange(trip, i18n.language)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pb-4 border-b border-subtle">
                      <span className="text-gray-400 dark:text-white/40 text-[12px] font-medium">{t('tripDetail.info.days')}</span>
                      <span className="font-bold text-primary text-[14px]">{dailyPlans.length} {t('tripDetail.info.daysValue')}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Mobile day pill scroller ── */}
              <div className={`${mobileView === 'itinerary' ? 'block' : 'hidden'} lg:hidden mb-4 shrink-0`}>
                <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar -mx-4 sm:-mx-6 px-4 sm:px-6">
                  {dailyPlans.map((day, index) => (
                    <button
                      key={index}
                      onClick={() => setActiveView(index)}
                      className={`flex-shrink-0 text-left p-3 rounded-2xl transition-all duration-200 border-2 cursor-pointer w-[88px] ${
                        activeView === index
                          ? 'border-blue-600 bg-active text-accent'
                          : 'border-transparent bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-white/50'
                      }`}
                    >
                      <div className="text-[10px] font-semibold mb-1 opacity-70">
                        {format(new Date(day.date), 'EEE', { locale: dateLocale })}
                      </div>
                      <div className="text-2xl font-bold tracking-tighter leading-none mb-1">
                        {format(new Date(day.date), 'd.')}
                      </div>
                      <div className="text-[10px] w-full truncate opacity-60 font-medium">{day.location || '—'}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* ── Packing list ── */}
              <div className={`flex-col flex-1 lg:min-h-0 ${mobileView === 'packing' ? 'flex' : 'hidden'} ${activeView === 'packing' ? 'lg:flex' : 'lg:hidden'}`}>
                <div className="glass-card flex flex-col flex-1 lg:min-h-0">
                  <div className="p-5 lg:p-10 border-b border-subtle shrink-0">
                    <h2 className="font-bold text-2xl lg:text-3xl tracking-tight text-primary flex items-center gap-3 lg:gap-4">
                      <div className="w-10 h-10 lg:w-12 lg:h-12 bg-active text-accent rounded-2xl flex items-center justify-center shrink-0">
                        <PackageOpen size={20} strokeWidth={2} />
                      </div>
                      {t('publicTrip.tabs.packing')}
                    </h2>
                  </div>
                  <div className="p-5 lg:p-10 flex-1 overflow-y-auto custom-scrollbar">
                    {packingList.length === 0 ? (
                      <p className="text-gray-400 dark:text-white/30 font-bold text-center py-12">{t('publicTrip.packing.empty')}</p>
                    ) : (
                      <div className="space-y-2 lg:space-y-3">
                        {packingList.map(item => (
                          <div key={item.id} className="flex items-center gap-3 lg:gap-4 py-3.5 lg:py-4 px-4 lg:px-5 bg-field rounded-2xl border border-gray-100 dark:border-white/5">
                            <div className={`w-6 h-6 shrink-0 rounded-md border-2 flex items-center justify-center transition-colors ${
                              !!item.checked ? 'border-blue-500 bg-blue-500' : 'border-check'
                            }`}>
                              {!!item.checked && <Check size={12} strokeWidth={2.5} className="text-white" />}
                            </div>
                            <span className={`flex-1 min-w-0 break-words text-[15px] font-bold transition-colors ${
                              !!item.checked ? 'text-gray-400 dark:text-white/30 line-through' : 'text-primary'
                            }`}>
                              {item.text}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ── Documents ── */}
              <div className={`flex-col flex-1 lg:min-h-0 ${mobileView === 'documents' ? 'flex' : 'hidden'} ${activeView === 'documents' ? 'lg:flex' : 'lg:hidden'}`}>
                <div className="glass-card flex flex-col flex-1 lg:min-h-0">
                  <div className="p-5 lg:p-10 border-b border-subtle shrink-0">
                    <h2 className="font-bold text-2xl lg:text-3xl tracking-tight text-primary flex items-center gap-3 lg:gap-4">
                      <div className="w-10 h-10 lg:w-12 lg:h-12 bg-active text-accent rounded-2xl flex items-center justify-center shrink-0">
                        <LinkIcon size={20} strokeWidth={2} />
                      </div>
                      {t('publicTrip.tabs.documents')}
                    </h2>
                  </div>
                  <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col p-5 lg:p-10 gap-4">
                    {documents.length === 0 ? (
                      <div className="py-12 text-center text-gray-400 dark:text-white/30 font-bold border-2 border-dashed border-default rounded-3xl">
                        {t('publicTrip.documents.empty')}
                      </div>
                    ) : (
                      documents.map(doc => {
                        const isUrl = doc.content.startsWith('http://') || doc.content.startsWith('https://');
                        return (
                          <div key={doc.id} className="bg-field border border-default p-5 lg:p-6 rounded-3xl">
                            <h4 className="font-bold text-base lg:text-lg text-primary mb-3 tracking-tight">{doc.title}</h4>
                            {isUrl ? (
                              <a
                                href={doc.content}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-black/40 text-[13px] font-bold text-accent hover:text-blue-500 transition-colors rounded-xl border border-gray-200 dark:border-white/5 cursor-pointer"
                              >
                                <ExternalLink size={16} strokeWidth={2} /> {t('publicTrip.documents.open')}
                              </a>
                            ) : (
                              <p className="text-[14px] text-gray-500 dark:text-white/40 whitespace-pre-wrap font-medium">{doc.content}</p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* ── Itinerary day view ── */}
              <div className={`flex-col flex-1 lg:min-h-0 ${mobileView === 'itinerary' ? 'flex' : 'hidden'} ${typeof activeView === 'number' ? 'lg:flex' : 'lg:hidden'}`}>
                {dailyPlans.map((day, idx) => {
                  if (activeView !== idx) return null;
                  return (
                    <div key={idx} className="glass-card flex flex-col flex-1 lg:min-h-0">
                      <div className="p-5 lg:p-10 border-b border-subtle shrink-0">
                        <div className="flex flex-col sm:flex-row sm:items-baseline gap-2 sm:gap-4 mb-4 lg:mb-8">
                          <h2 className="font-bold text-2xl lg:text-4xl tracking-tight text-primary">{day.title}</h2>
                          <span className="text-[12px] font-bold text-accent bg-active px-3 py-1 rounded-full w-fit">
                            {format(new Date(day.date), 'EEEE, d. M.', { locale: dateLocale })}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <p className="text-[12px] font-medium text-gray-400 dark:text-white/40 flex items-center gap-2">
                            <MapPin size={14} strokeWidth={2.5} /> {t('tripDetail.itinerary.locationLabel')}
                          </p>
                          <p className="py-2.5 lg:py-4 px-4 font-bold text-base lg:text-lg text-primary min-h-[44px] lg:min-h-[52px]">
                            {day.location || <span className="text-gray-400 dark:text-white/25 font-normal italic">{t('tripDetail.itinerary.noLocation')}</span>}
                          </p>
                        </div>
                      </div>

                      <div className="p-5 lg:p-10 flex-1 flex flex-col min-h-[240px] lg:min-h-0">
                        <p className="text-[12px] font-medium text-gray-400 dark:text-white/40 mb-3 lg:mb-4">
                          {t('readOnlyTrip.dayPlan')}
                        </p>
                        {day.plan ? (
                          <div className="flex-1 bg-field rounded-2xl border border-gray-100 dark:border-white/5 p-4 lg:p-6 overflow-y-auto custom-scrollbar">
                            <p className="text-gray-700 dark:text-white/80 whitespace-pre-wrap font-medium text-[15px] leading-relaxed">
                              {day.plan}
                            </p>
                          </div>
                        ) : (
                          <div className="flex-1 flex items-center justify-center bg-field rounded-2xl border-2 border-dashed border-default">
                            <p className="text-gray-300 dark:text-white/25 font-bold text-[15px]">{t('publicTrip.noDayNotes')}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

            </div>
          </div>

          {/* ── CTA ── */}
          <div className="hidden lg:block mt-16 pt-10 border-t border-default">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-left">
              <div>
                <h3 className="text-lg font-bold text-primary tracking-tight mb-1">{t('publicTrip.cta.title')}</h3>
                <p className="text-gray-400 dark:text-white/40 text-[14px]">{t('publicTrip.cta.desc')}</p>
              </div>
              <button
                onClick={copyTrip}
                disabled={copyBusy}
                className="shrink-0 inline-flex items-center gap-2 px-6 py-3.5 bg-ink hover:bg-gray-700 dark:hover:bg-white/90 active:scale-95 text-white dark:text-black font-bold rounded-2xl transition-all duration-200 text-[14px] cursor-pointer whitespace-nowrap disabled:opacity-80 disabled:cursor-wait"
              >
                {t('publicTrip.copy.cta')}
                <ArrowRight size={16} strokeWidth={2.5} />
              </button>
            </div>
            <p className="text-[11px] text-gray-300 dark:text-white/20 font-medium mt-8">
              © {new Date().getFullYear()} Journeo · {t('publicTrip.footer')}
            </p>
          </div>

        </div>
      </div>
    </div>
  );
};

export default PublicTripView;
