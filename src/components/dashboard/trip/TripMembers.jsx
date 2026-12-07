import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
// eslint-disable-next-line no-unused-vars
import { AnimatePresence, motion } from 'framer-motion';
import { Settings2 } from 'lucide-react';
import UserAvatar from '../../ui/UserAvatar';

const MAX_FACES = 4;

// Kdo jede: překrývající se profilovky + počet. Po kliknutí seznam členů
// s rolemi; vlastník má navíc odkaz do sdílecího dialogu.
const TripMembers = ({ members, currentUserId, onManage }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const rootRef = useRef(null);
  const panelRef = useRef(null);

  // Řádek s metadaty výletu má overflow-hidden, proto panel leží v portálu
  // s pevnou pozicí pod tlačítkem.
  const toggle = () => {
    if (!open) {
      const r = rootRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 8, left: Math.max(12, Math.min(r.left, window.innerWidth - 300)) });
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target) && !panelRef.current?.contains(e.target)) setOpen(false);
    };
    const onScroll = () => setOpen(false);
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open]);

  const faces = members.slice(0, MAX_FACES);
  const extra = members.length - faces.length;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={t('tripDetail.members.open')}
        className="group inline-flex items-center gap-2 -mx-1.5 px-1.5 py-0.5 rounded-full hover:bg-gray-100/70 dark:hover:bg-white/5 transition-colors cursor-pointer"
      >
        <span className="flex -space-x-1.5" aria-hidden="true">
          {faces.map((m) => (
            <UserAvatar key={m.id} user={m} size="xs" className="ring-2 ring-[var(--color-bg-desk)]" />
          ))}
          {extra > 0 && (
            <span className="w-6 h-6 rounded-full bg-subtle ring-2 ring-[var(--color-bg-desk)] flex items-center justify-center text-[9px] font-bold text-muted tabular-nums">
              +{extra}
            </span>
          )}
        </span>
        <span className="text-[13px] font-semibold text-secondary group-hover:text-primary tabular-nums">
          {t('tripDetail.members.count', { count: members.length })}
        </span>
      </button>

      {createPortal(
      <AnimatePresence>
        {open && pos && (
          <motion.div
            ref={panelRef}
            style={{ top: pos.top, left: pos.left }}
            role="dialog"
            aria-label={t('tripDetail.members.title')}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="fixed z-[60] w-72 max-w-[calc(100vw-2.5rem)] rounded-2xl bg-white dark:bg-[#1c1c1e] border border-default shadow-[0_12px_32px_-12px_rgba(17,24,39,0.25)] p-2"
          >
            <p className="px-2.5 pt-1.5 pb-2 text-[12px] font-semibold text-muted">
              {t('tripDetail.members.title')} · <span className="tabular-nums">{members.length}</span>
            </p>
            <ul>
              {members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-2.5 py-2">
                  <UserAvatar user={m} size="sm" />
                  <p className="flex-1 min-w-0 truncate text-[14px] font-semibold text-primary">
                    {m.first_name} {m.last_name}
                    {m.id === currentUserId && <span className="font-medium text-muted"> · {t('tripDetail.members.you')}</span>}
                  </p>
                  <span className="shrink-0 text-[12px] font-semibold text-muted">{t(`tripDetail.roles.${m.role}`)}</span>
                </li>
              ))}
            </ul>
            {onManage && (
              <button
                type="button"
                onClick={() => { setOpen(false); onManage(); }}
                className="mt-1 w-full flex items-center gap-2 px-2.5 py-2.5 rounded-xl border-t border-subtle text-[13px] font-semibold text-accent hover:bg-subtle transition-colors cursor-pointer"
              >
                <Settings2 size={15} strokeWidth={2.25} aria-hidden="true" />
                {t('tripDetail.members.manage')}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}
    </div>
  );
};

export default TripMembers;
