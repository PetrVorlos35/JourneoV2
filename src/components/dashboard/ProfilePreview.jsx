import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars -- motion.* v JSX
import { motion, useReducedMotion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, MapPin, Globe2, Route as RouteIcon, Users, Heart, Pencil, Share2,
  Grid3x3, List, Map as MapIcon, Bookmark, Eye, SlidersHorizontal, Check, Plus,
  Calendar, Pin, Lock, Sparkles,
} from 'lucide-react';

// ─────────────────────────────────────────────────────────────
// NÁHLED NÁPADU: přizpůsobitelný profil ve stylu Instagramu.
// Jen ukázková data, žádné API ani DB. Route /dashboard/profile-preview.
// ─────────────────────────────────────────────────────────────

const MOCK_USER = {
  name: 'Petr Vorlíček',
  handle: 'petr.cestuje',
  home: 'Praha',
  bio: 'Víkendy v horách, léto u moře. Plánuju všechno, pak to stejně jde jinak.',
  memberSince: '09/2026',
  initials: 'PV',
};

const MOCK_TRIPS = [
  { id: 1, title: 'Japonsko', range: 'dub 2026', cover: 'city', countries: ['🇯🇵'], days: 14, likes: 32, pinned: true },
  { id: 2, title: 'Dolomity', range: 'srp 2026', cover: 'mountains', countries: ['🇮🇹'], days: 6, likes: 18, pinned: true },
  { id: 3, title: 'Lisabon a Porto', range: 'kvě 2026', cover: 'sea', countries: ['🇵🇹'], days: 7, likes: 21 },
  { id: 4, title: 'Norsko autem', range: 'čvc 2025', cover: 'aurora', countries: ['🇳🇴'], days: 10, likes: 27, pinned: true },
  { id: 5, title: 'Šumava', range: 'říj 2026', cover: 'forest', countries: ['🇨🇿'], days: 3, likes: 9 },
  { id: 6, title: 'Maroko', range: 'bře 2025', cover: 'desert', countries: ['🇲🇦'], days: 9, likes: 15 },
  { id: 7, title: 'Rakouské Alpy', range: 'led 2026', cover: 'snow', countries: ['🇦🇹'], days: 5, likes: 11 },
  { id: 8, title: 'Bali', range: 'lis 2024', cover: 'tropic', countries: ['🇮🇩'], days: 12, likes: 24 },
  { id: 9, title: 'Toskánsko', range: 'zář 2025', cover: 'countryside', countries: ['🇮🇹'], days: 6, likes: 13 },
];

const BUCKET_LIST = [
  { place: 'Island', flag: '🇮🇸', note: 'okruh kolem ostrova' },
  { place: 'Patagonie', flag: '🇦🇷', note: 'Torres del Paine' },
  { place: 'Vietnam', flag: '🇻🇳', note: 'sever na motorce' },
  { place: 'Skotsko', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', note: 'Highlands' },
];

const ACCENTS = [
  { id: 'blue', label: 'Modrá', ring: 'from-blue-500 to-cyan-400', solid: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400', soft: 'bg-blue-500/10' },
  { id: 'violet', label: 'Fialová', ring: 'from-violet-500 to-fuchsia-400', solid: 'bg-violet-500', text: 'text-violet-600 dark:text-violet-400', soft: 'bg-violet-500/10' },
  { id: 'emerald', label: 'Zelená', ring: 'from-emerald-500 to-lime-400', solid: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400', soft: 'bg-emerald-500/10' },
  { id: 'amber', label: 'Západ slunce', ring: 'from-amber-500 to-rose-500', solid: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400', soft: 'bg-amber-500/10' },
];

const COVERS = ['mountains', 'sea', 'aurora', 'sunset', 'city', 'forest'];

const STAT_DEFS = [
  { id: 'trips', label: 'výletů', value: 14, icon: MapPin },
  { id: 'countries', label: 'zemí', value: 9, icon: Globe2 },
  { id: 'km', label: 'km', value: '18 400', icon: RouteIcon },
  { id: 'friends', label: 'přátel', value: 42, icon: Users },
  { id: 'likes', label: 'srdíček', value: 170, icon: Heart },
];

const coverUrl = (id, size = 1200) => `/covers/${id}-${size}.webp`;

// ── Malé stavební kousky ────────────────────────────────────

const Toggle = ({ checked, onChange, label, hint }) => (
  <label className="flex items-start justify-between gap-4 py-2.5 cursor-pointer">
    <span className="min-w-0">
      <span className="block text-[14px] font-semibold text-primary">{label}</span>
      {hint && <span className="block text-[12px] text-muted mt-0.5">{hint}</span>}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 cursor-pointer ${checked ? 'bg-accent' : 'bg-gray-300 dark:bg-white/15'}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? 'translate-x-5' : ''}`} />
    </button>
  </label>
);

const Avatar = ({ accent, size = 'w-28 h-28 sm:w-32 sm:h-32' }) => (
  <div className={`${size} rounded-full p-[3px] bg-gradient-to-tr ${accent.ring} shrink-0`}>
    <div className="w-full h-full rounded-full p-[3px] bg-white dark:bg-[#1d1d1f]">
      <div className="w-full h-full rounded-full bg-active text-accent flex items-center justify-center text-3xl font-bold">
        {MOCK_USER.initials}
      </div>
    </div>
  </div>
);

const Highlight = ({ trip, accent }) => (
  <button type="button" className="flex flex-col items-center gap-2 w-[76px] shrink-0 group cursor-pointer">
    <span className={`w-[68px] h-[68px] rounded-full p-[2.5px] bg-gradient-to-tr ${accent.ring}`}>
      <span className="block w-full h-full rounded-full p-[2px] bg-white dark:bg-[#1d1d1f]">
        <img
          src={coverUrl(trip.cover, 480)}
          alt=""
          className="w-full h-full rounded-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
      </span>
    </span>
    <span className="text-[12px] font-medium text-primary truncate w-full text-center">{trip.title}</span>
  </button>
);

const TripTile = ({ trip, showLikes }) => (
  <div className="relative aspect-square overflow-hidden rounded-xl sm:rounded-2xl group cursor-pointer bg-subtle">
    <img src={coverUrl(trip.cover)} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
    {trip.pinned && (
      <span className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/40 backdrop-blur text-white flex items-center justify-center">
        <Pin size={13} strokeWidth={2.5} />
      </span>
    )}
    <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-4 text-white">
      <p className="text-[13px] sm:text-[17px] font-bold leading-tight truncate">{trip.countries.join(' ')} {trip.title}</p>
      <p className="hidden sm:flex items-center gap-3 text-[12px] font-medium text-white/80 mt-1">
        <span>{trip.range}</span>
        <span>{trip.days} dní</span>
        {showLikes && <span className="inline-flex items-center gap-1"><Heart size={12} fill="currentColor" /> {trip.likes}</span>}
      </p>
    </div>
  </div>
);

const TripRow = ({ trip, showLikes }) => (
  <div className="glass-card flex items-center gap-4 p-3 pr-5 rounded-2xl">
    <img src={coverUrl(trip.cover, 480)} alt="" className="w-20 h-20 rounded-xl object-cover shrink-0" />
    <div className="min-w-0 flex-1">
      <p className="text-[16px] font-bold text-primary truncate">{trip.countries.join(' ')} {trip.title}</p>
      <p className="flex items-center gap-3 text-[13px] text-muted mt-1">
        <span className="inline-flex items-center gap-1.5"><Calendar size={13} /> {trip.range}</span>
        <span>{trip.days} dní</span>
      </p>
    </div>
    {showLikes && (
      <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-rose-500"><Heart size={14} fill="currentColor" /> {trip.likes}</span>
    )}
  </div>
);

// ── Stránka ─────────────────────────────────────────────────

const ProfilePreview = () => {
  const reduce = useReducedMotion();
  const [viewer, setViewer] = useState('friend'); // friend | self
  const [tab, setTab] = useState('trips');
  const [layout, setLayout] = useState('grid');
  const [panelOpen, setPanelOpen] = useState(true);

  const [settings, setSettings] = useState({
    accent: 'blue',
    cover: 'mountains',
    showHighlights: true,
    showFlags: true,
    showBucket: true,
    showLikes: true,
    stats: { trips: true, countries: true, km: true, friends: true, likes: false },
  });
  const set = (patch) => setSettings((s) => ({ ...s, ...patch }));
  const toggleStat = (id) => setSettings((s) => ({ ...s, stats: { ...s.stats, [id]: !s.stats[id] } }));

  const accent = ACCENTS.find((a) => a.id === settings.accent);
  const pinned = useMemo(() => MOCK_TRIPS.filter((t) => t.pinned), []);
  const flags = useMemo(() => [...new Set(MOCK_TRIPS.flatMap((t) => t.countries))], []);
  const stats = STAT_DEFS.filter((s) => settings.stats[s.id]);
  const isSelf = viewer === 'self';

  const tabs = [
    { id: 'trips', label: 'Výlety', icon: Grid3x3 },
    { id: 'map', label: 'Mapa', icon: MapIcon },
    ...(settings.showBucket ? [{ id: 'bucket', label: 'Chci navštívit', icon: Bookmark }] : []),
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : 'trips';

  const fade = reduce ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } };

  return (
    <div className="w-full pb-16">
      {/* Lišta náhledu */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <Link to="/dashboard/friends" className="inline-flex items-center text-[13px] font-semibold text-muted hover:text-primary transition-colors py-2 -my-2">
          <ArrowLeft size={16} className="mr-2" strokeWidth={2.5} /> Přátelé
        </Link>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-600 bg-amber-500/10 px-2.5 py-1 rounded-full">
            <Sparkles size={12} /> Náhled nápadu
          </span>
          <div className="inline-flex p-1 rounded-xl bg-subtle text-[13px] font-semibold" role="tablist" aria-label="Pohled">
            {[{ id: 'friend', label: 'Jak mě vidí přítel', icon: Eye }, { id: 'self', label: 'Můj profil', icon: Pencil }].map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={viewer === v.id}
                onClick={() => setViewer(v.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${viewer === v.id ? 'bg-white dark:bg-white/10 text-primary shadow-sm' : 'text-muted hover:text-primary'}`}
              >
                <v.icon size={14} strokeWidth={2.5} /> {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={`grid gap-8 ${isSelf && panelOpen ? 'xl:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        {/* ── Profil ── */}
        <div className="min-w-0">
          <motion.section {...fade} className="glass-card rounded-[2rem] overflow-hidden">
            {/* Obálka */}
            <div className="relative h-40 sm:h-56">
              <img key={settings.cover} src={coverUrl(settings.cover, 2400)} alt="" className="absolute inset-0 w-full h-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
              {isSelf && (
                <button type="button" onClick={() => setPanelOpen(true)} className="absolute top-4 right-4 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/40 backdrop-blur text-white text-[12px] font-semibold hover:bg-black/55 transition-colors cursor-pointer">
                  <Pencil size={13} /> Změnit obálku
                </button>
              )}
            </div>

            <div className="px-6 sm:px-10 pb-8">
              {/* Avatar + akce */}
              <div className="flex items-end justify-between gap-4 -mt-14 sm:-mt-16">
                <Avatar accent={accent} />
                <div className="flex items-center gap-2 pb-2">
                  {isSelf ? (
                    <>
                      <button type="button" onClick={() => setPanelOpen((o) => !o)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-subtle text-primary text-[13px] font-bold hover:bg-gray-200 dark:hover:bg-white/15 transition-colors cursor-pointer">
                        <SlidersHorizontal size={15} strokeWidth={2.5} /> Přizpůsobit
                      </button>
                      <button type="button" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-subtle text-primary text-[13px] font-bold hover:bg-gray-200 dark:hover:bg-white/15 transition-colors cursor-pointer">
                        <Share2 size={15} strokeWidth={2.5} /> Sdílet
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-green-50 dark:bg-green-500/10 text-green-600 dark:text-green-400 text-[13px] font-bold">
                        <Check size={15} strokeWidth={2.5} /> Přátelé
                      </span>
                      <button type="button" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white text-[13px] font-bold hover:bg-accent-hover transition-colors cursor-pointer">
                        <Plus size={15} strokeWidth={2.5} /> Pozvat na výlet
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Jméno, bio */}
              <div className="mt-4">
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary">{MOCK_USER.name}</h1>
                <p className="text-[14px] text-muted font-medium mt-1">
                  @{MOCK_USER.handle} · <MapPin size={13} className="inline -mt-0.5" /> {MOCK_USER.home} · členem od {MOCK_USER.memberSince}
                </p>
                <p className="text-[15px] text-primary/90 mt-3 max-w-xl leading-relaxed">{MOCK_USER.bio}</p>
                {settings.showFlags && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-4" aria-label="Navštívené země">
                    {flags.map((f) => (
                      <span key={f} className="text-[20px] leading-none">{f}</span>
                    ))}
                    <span className={`ml-1 text-[12px] font-semibold ${accent.text}`}>+ 2 další</span>
                  </div>
                )}
              </div>

              {/* Statistiky */}
              {stats.length > 0 && (
                <div className="mt-6 grid gap-2" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
                  {stats.map((s) => (
                    <div key={s.id} className={`rounded-2xl ${accent.soft} px-3 py-3 sm:py-4 text-center`}>
                      <p className="text-xl sm:text-2xl font-bold text-primary tabular-nums">{s.value}</p>
                      <p className="text-[12px] font-medium text-muted">{s.label}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Highlights */}
              {settings.showHighlights && (
                <div className="mt-7 -mx-2 px-2 flex gap-3 overflow-x-auto pb-1">
                  {pinned.map((t) => <Highlight key={t.id} trip={t} accent={accent} />)}
                  {isSelf && (
                    <button type="button" className="flex flex-col items-center gap-2 w-[76px] shrink-0 cursor-pointer">
                      <span className="w-[68px] h-[68px] rounded-full border-2 border-dashed border-gray-300 dark:border-white/20 flex items-center justify-center text-muted">
                        <Plus size={22} />
                      </span>
                      <span className="text-[12px] font-medium text-muted">Připnout</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Záložky */}
            <div className="border-t border-subtle px-4 sm:px-10 flex items-center justify-between">
              <div className="flex" role="tablist">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.id}
                    onClick={() => setTab(t.id)}
                    className={`relative inline-flex items-center gap-2 px-3 sm:px-4 py-4 text-[13px] font-bold transition-colors cursor-pointer ${activeTab === t.id ? 'text-primary' : 'text-muted hover:text-primary'}`}
                  >
                    <t.icon size={15} strokeWidth={2.5} /> {t.label}
                    {activeTab === t.id && <motion.span layoutId="profile-tab" className={`absolute left-2 right-2 -top-px h-[2px] ${accent.solid}`} />}
                  </button>
                ))}
              </div>
              {activeTab === 'trips' && (
                <div className="flex p-1 rounded-lg bg-subtle">
                  {[{ id: 'grid', icon: Grid3x3, label: 'Mřížka' }, { id: 'list', icon: List, label: 'Seznam' }].map((l) => (
                    <button key={l.id} type="button" aria-label={l.label} aria-pressed={layout === l.id} onClick={() => setLayout(l.id)}
                      className={`p-1.5 rounded-md cursor-pointer ${layout === l.id ? 'bg-white dark:bg-white/10 text-primary shadow-sm' : 'text-muted'}`}>
                      <l.icon size={15} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.section>

          {/* Obsah záložky */}
          <div className="mt-6">
            <AnimatePresence mode="wait">
              <motion.div key={activeTab + layout} {...fade} exit={reduce ? undefined : { opacity: 0 }}>
                {activeTab === 'trips' && (layout === 'grid' ? (
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                    {[...pinned, ...MOCK_TRIPS.filter((t) => !t.pinned)].map((t) => <TripTile key={t.id} trip={t} showLikes={settings.showLikes} />)}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {[...pinned, ...MOCK_TRIPS.filter((t) => !t.pinned)].map((t) => <TripRow key={t.id} trip={t} showLikes={settings.showLikes} />)}
                  </div>
                ))}

                {activeTab === 'map' && (
                  <div className="glass-card rounded-[2rem] p-6 sm:p-8">
                    <div className="relative aspect-[2/1] rounded-2xl overflow-hidden bg-subtle">
                      <img src={coverUrl('lake')} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30 blur-sm" />
                      {[
                        { x: 50, y: 30, f: '🇨🇿' }, { x: 49, y: 40, f: '🇮🇹' }, { x: 42, y: 42, f: '🇵🇹' }, { x: 52, y: 18, f: '🇳🇴' },
                        { x: 45, y: 52, f: '🇲🇦' }, { x: 51, y: 33, f: '🇦🇹' }, { x: 86, y: 40, f: '🇯🇵' }, { x: 80, y: 68, f: '🇮🇩' },
                      ].map((p) => (
                        <span key={p.f + p.x} className="absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white dark:bg-[#1d1d1f] shadow-md flex items-center justify-center text-[18px]" style={{ left: `${p.x}%`, top: `${p.y}%` }}>{p.f}</span>
                      ))}
                    </div>
                    <p className="text-[13px] text-muted mt-4">Tady by byla skutečná mapa (MapCanvas) s piny ze všech veřejných výletů.</p>
                  </div>
                )}

                {activeTab === 'bucket' && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {BUCKET_LIST.map((b) => (
                      <div key={b.place} className="glass-card rounded-2xl p-5 flex items-center gap-4">
                        <span className="text-[32px] leading-none">{b.flag}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[16px] font-bold text-primary">{b.place}</p>
                          <p className="text-[13px] text-muted">{b.note}</p>
                        </div>
                        {!isSelf && (
                          <button type="button" className={`text-[12px] font-bold ${accent.text} cursor-pointer`}>Jedu taky</button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* ── Panel přizpůsobení ── */}
        {isSelf && panelOpen && (
          <motion.aside {...fade} className="glass-card rounded-[2rem] p-6 h-fit xl:sticky xl:top-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[18px] font-bold text-primary">Přizpůsobit profil</h2>
              <button type="button" onClick={() => setPanelOpen(false)} className="text-[13px] font-semibold text-muted hover:text-primary cursor-pointer">Hotovo</button>
            </div>

            <p className="text-[11px] font-bold uppercase tracking-wider text-muted mb-2">Barva profilu</p>
            <div className="flex gap-2 mb-5">
              {ACCENTS.map((a) => (
                <button key={a.id} type="button" aria-label={a.label} aria-pressed={settings.accent === a.id} onClick={() => set({ accent: a.id })}
                  className={`w-9 h-9 rounded-full bg-gradient-to-tr ${a.ring} flex items-center justify-center cursor-pointer ring-offset-2 ring-offset-white dark:ring-offset-[#1d1d1f] ${settings.accent === a.id ? 'ring-2 ring-gray-900 dark:ring-white' : ''}`}>
                  {settings.accent === a.id && <Check size={15} className="text-white" strokeWidth={3} />}
                </button>
              ))}
            </div>

            <p className="text-[11px] font-bold uppercase tracking-wider text-muted mb-2">Obálka</p>
            <div className="grid grid-cols-3 gap-2 mb-5">
              {COVERS.map((c) => (
                <button key={c} type="button" aria-pressed={settings.cover === c} onClick={() => set({ cover: c })}
                  className={`aspect-[3/2] rounded-lg overflow-hidden cursor-pointer ring-offset-2 ring-offset-white dark:ring-offset-[#1d1d1f] ${settings.cover === c ? 'ring-2 ring-accent' : 'opacity-80 hover:opacity-100'}`}>
                  <img src={coverUrl(c, 480)} alt={c} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>

            <p className="text-[11px] font-bold uppercase tracking-wider text-muted mb-1">Čísla v hlavičce</p>
            <div className="flex flex-wrap gap-1.5 mb-5">
              {STAT_DEFS.map((s) => (
                <button key={s.id} type="button" aria-pressed={settings.stats[s.id]} onClick={() => toggleStat(s.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${settings.stats[s.id] ? 'bg-accent text-white' : 'bg-subtle text-muted hover:text-primary'}`}>
                  <s.icon size={12} strokeWidth={2.5} /> {s.label}
                </button>
              ))}
            </div>

            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Co ukázat ostatním</p>
            <div className="divide-y divide-[var(--border-subtle,rgba(0,0,0,0.06))]">
              <Toggle label="Připnuté výlety" hint="Kolečka pod bio, jako highlights" checked={settings.showHighlights} onChange={(v) => set({ showHighlights: v })} />
              <Toggle label="Vlajky navštívených zemí" checked={settings.showFlags} onChange={(v) => set({ showFlags: v })} />
              <Toggle label="Chci navštívit" hint="Přátelé se můžou přidat" checked={settings.showBucket} onChange={(v) => set({ showBucket: v })} />
              <Toggle label="Srdíčka u výletů" checked={settings.showLikes} onChange={(v) => set({ showLikes: v })} />
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-subtle p-3 text-[12px] text-muted">
              <Lock size={14} className="shrink-0 mt-0.5" />
              Rozpočet, dokumenty a balení se na profilu neukazují nikdy. Každý výlet jde schovat zvlášť.
            </div>
          </motion.aside>
        )}
      </div>
    </div>
  );
};

export default ProfilePreview;
