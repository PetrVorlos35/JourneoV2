// Prázdný stav ve stylu stránky Přátelé: tři kruhy (dva tlumené po stranách,
// uprostřed modrý s ikonou sekce), nadpis, jedna věta proč a hlavní akce.
// Každá sekce si volí ikonu, barvy kruhů a akci, která ji „rozjede“.
//
// size:    page (celá stránka) | panel (karta / záložka) | compact (popover)
// surface: barva pod kruhy, kvůli prstenci kolem nich (desk = pozadí aplikace,
//          page = bílá karta)
// tone:    barvy bočních kruhů

const TONES = {
  sky: ['bg-sky-100 dark:bg-sky-500/15', 'bg-rose-100 dark:bg-rose-500/15'],
  amber: ['bg-amber-100 dark:bg-amber-500/15', 'bg-emerald-100 dark:bg-emerald-500/15'],
  violet: ['bg-violet-100 dark:bg-violet-500/15', 'bg-sky-100 dark:bg-sky-500/15'],
  emerald: ['bg-emerald-100 dark:bg-emerald-500/15', 'bg-amber-100 dark:bg-amber-500/15'],
  gray: ['bg-gray-100 dark:bg-white/10', 'bg-gray-100 dark:bg-white/10'],
};

const SIZES = {
  page: { side: 'w-16 h-16', center: 'w-20 h-20 -mt-2', icon: 30, gap: '-space-x-4', title: 'mt-5 text-[24px] sm:text-[28px]', text: 'text-[15px] max-w-[46ch]', actions: 'mt-6' },
  panel: { side: 'w-12 h-12', center: 'w-16 h-16 -mt-2', icon: 24, gap: '-space-x-3', title: 'mt-4 text-[20px]', text: 'text-[14px] max-w-[42ch]', actions: 'mt-5' },
  compact: { side: 'w-9 h-9', center: 'w-12 h-12 -mt-1.5', icon: 20, gap: '-space-x-2.5', title: 'mt-3 text-[15px]', text: 'text-[13px] max-w-[34ch]', actions: 'mt-4' },
};

const RINGS = {
  desk: 'ring-[var(--color-bg-desk)]',
  page: 'ring-[var(--color-bg-page)]',
};

export const emptyPrimaryButton = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-2xl bg-accent text-white text-[14px] font-semibold hover:bg-accent-hover shadow-md shadow-blue-500/20 active:scale-[0.97] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2';
export const emptySecondaryButton = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-2xl bg-page border border-default text-[14px] font-semibold text-primary hover:bg-field active:scale-[0.97] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';
// Rychlé volby (např. „Pas“, „Nabíječka“): jedním klepnutím přidají položku.
export const emptyChip = 'inline-flex items-center gap-1.5 min-h-9 px-3.5 rounded-full bg-page border border-default text-[13px] font-semibold text-secondary hover:text-primary hover:border-blue-500/40 hover:bg-active transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';

// eslint-disable-next-line no-unused-vars -- Icon v JSX
const EmptyState = ({ icon: Icon, title, description, children, size = 'page', surface = 'desk', tone = 'sky', titleId, className = '' }) => {
  const s = SIZES[size] || SIZES.page;
  const ring = `ring-4 ${RINGS[surface] || RINGS.desk}`;
  const [left, right] = TONES[tone] || TONES.sky;
  const TitleTag = size === 'compact' ? 'p' : 'h3';

  return (
    <div className={`w-full mx-auto flex flex-col items-center text-center ${className}`}>
      <span className={`flex ${s.gap}`} aria-hidden="true">
        <span className={`${s.side} rounded-full ${left} ${ring}`} />
        <span className={`relative z-10 ${s.center} rounded-full bg-accent text-white ${ring} flex items-center justify-center shadow-lg shadow-blue-500/25`}>
          <Icon size={s.icon} strokeWidth={2} />
        </span>
        <span className={`${s.side} rounded-full ${right} ${ring}`} />
      </span>
      <TitleTag id={titleId} className={`${s.title} font-bold tracking-tight text-primary`} style={{ textWrap: 'balance' }}>
        {title}
      </TitleTag>
      {description && (
        <p className={`mt-1.5 font-medium leading-relaxed text-muted ${s.text}`} style={{ textWrap: 'pretty' }}>
          {description}
        </p>
      )}
      {children && <div className={`${s.actions} w-full flex flex-col items-center`}>{children}</div>}
    </div>
  );
};

export default EmptyState;
