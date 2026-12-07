import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Check, ImagePlus, Lock, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COVER_PRESETS, presetThumbSrc } from '../../../utils/media';

/**
 * Výběr obálky výletu: nahrát vlastní fotku, nebo jednu z ilustrací.
 * Na telefonu bottom sheet, na desktopu okno uprostřed. Ilustrace se
 * použije hned po klepnutí (bez potvrzování), fotku jde i přetáhnout.
 * Host vidí nahrání zamčené (fotky až po registraci), ilustrace smí.
 */
const CoverPicker = ({ open, onClose, currentPreset, onPickPreset, onPickFile, onDropFile, isGuest }) => {
  const { t } = useTranslation();
  const titleId = useId();
  const reduceMotion = useReducedMotion();
  const firstRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    requestAnimationFrame(() => firstRef.current?.focus());
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const dropProps = isGuest ? {} : {
    onDragOver: (e) => {
      if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
      e.preventDefault();
      setDragOver(true);
    },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); },
    onDrop: (e) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      setDragOver(false);
      onDropFile(e.dataTransfer.files[0]);
    },
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-black/30 dark:bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: '100%' }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 260 }}
            className="relative z-10 w-full sm:max-w-[640px] max-h-[92dvh] flex flex-col bg-page border border-subtle rounded-t-[1.75rem] sm:rounded-[1.75rem] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
            {...dropProps}
          >
            <div className="sm:hidden mx-auto mt-2.5 h-1 w-10 rounded-full bg-gray-300 dark:bg-white/20" aria-hidden="true" />
            <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 shrink-0">
              <div className="min-w-0">
                <h2 id={titleId} className="text-primary font-bold text-[20px] leading-tight tracking-tight">
                  {t('media.cover.pickerTitle')}
                </h2>
                <p className="text-secondary text-[13px] font-medium mt-1">{t('media.cover.pickerHint')}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                className="w-11 h-11 -mr-2 -mt-1 shrink-0 flex items-center justify-center rounded-2xl text-muted hover:text-primary hover:bg-field transition-colors cursor-pointer"
              >
                <X size={20} strokeWidth={2.25} aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain px-6 pb-6">
              {/* Vlastní fotka */}
              <button
                ref={firstRef}
                type="button"
                onClick={onPickFile}
                className={`w-full flex items-center gap-4 rounded-[1.25rem] border-2 border-dashed px-4 py-4 text-left transition-colors cursor-pointer ${
                  dragOver
                    ? 'border-blue-500 bg-active'
                    : 'border-subtle hover:border-blue-400/70 hover:bg-field'
                }`}
              >
                <span className="w-12 h-12 shrink-0 rounded-2xl bg-field flex items-center justify-center text-accent">
                  {isGuest ? <Lock size={20} strokeWidth={2.25} aria-hidden="true" /> : <ImagePlus size={22} strokeWidth={2.25} aria-hidden="true" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-primary">
                    {dragOver ? t('media.dropHere') : t('media.cover.uploadOwn')}
                  </span>
                  <span className="block text-[13px] font-medium text-muted mt-0.5">
                    {isGuest ? t('media.cover.uploadGuest') : t('media.cover.uploadHint')}
                  </span>
                </span>
              </button>

              {/* Ilustrace */}
              <h3 className="mt-6 mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
                {t('media.cover.illustrations')}
              </h3>
              <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3" role="list">
                {COVER_PRESETS.map((id) => {
                  const selected = currentPreset === id;
                  const label = t(`media.cover.presets.${id}`);
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => onPickPreset(id)}
                        aria-pressed={selected}
                        className="group w-full text-left cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-page"
                      >
                        <span
                          className={`relative block aspect-[2/1] rounded-2xl overflow-hidden bg-subtle transition-shadow ${
                            selected ? 'ring-[3px] ring-blue-500 ring-offset-2 ring-offset-page' : ''
                          }`}
                        >
                          <img
                            src={presetThumbSrc(id)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                          />
                          {selected && (
                            <span className="absolute right-2 top-2 w-6 h-6 rounded-full bg-accent text-white flex items-center justify-center shadow-md" aria-hidden="true">
                              <Check size={14} strokeWidth={3} />
                            </span>
                          )}
                        </span>
                        <span className={`block mt-1.5 px-0.5 text-[13px] font-semibold ${selected ? 'text-accent' : 'text-secondary group-hover:text-primary'}`}>
                          {label}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

export default CoverPicker;
