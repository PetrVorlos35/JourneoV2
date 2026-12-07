import { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Images, Move, Trash2, Loader2, Check, X, MoreHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import api, { GUEST_UPSELL_EVENT } from '../../../services/api';
import { useAuth } from '../../../contexts/AuthContext';
import {
  ACCEPT_IMAGES, coverPosition, coverPresetId, coverSrc, coverSrcSet, hasCover, mediaErrorKey, prepareImage,
} from '../../../utils/media';
import CoverPicker from './CoverPicker';

const clamp = (n) => Math.min(100, Math.max(0, Math.round(n)));

/**
 * Obálka výletu nad názvem.
 *  - bez obálky: tlumené „Přidat obálku“ (jen kdo smí upravovat)
 *  - „Přidat“ i „Změnit obálku“ otevřou CoverPicker: vlastní fotka, nebo
 *    jedna z ilustrací (ty smí vybrat i host, fotky nahrávat ne)
 *  - s obálkou: pruh s fotkou; „Upravit obálku“ → Změnit / Posunout / Odebrat
 *  - Posunout: tažení fotky (myš, prst) nebo šipky; ukládá bod zaostření,
 *    podle kterého se obálka ořezává všude (karty, přehled, sdílení)
 * Nová fotka se ukáže hned (náhled z prohlížeče) s průběhem nahrávání.
 */
const TripCover = ({ trip, canEdit, onChange, confirm }) => {
  const { t } = useTranslation();
  const { isGuest } = useAuth();
  const menuId = useId();
  const fileRef = useRef(null);
  const frameRef = useRef(null);
  const imgRef = useRef(null);
  const menuRef = useRef(null);
  const drag = useRef(null);

  const [preview, setPreview] = useState(null); // blob URL během nahrávání
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [repositioning, setRepositioning] = useState(false);
  const [focus, setFocus] = useState({ x: trip.coverFocusX ?? 50, y: trip.coverFocusY ?? 50 });
  const [loadedSrc, setLoadedSrc] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const shown = hasCover(trip) || preview;
  const src = preview || coverSrc(trip, 'large');

  useEffect(() => {
    if (!repositioning) setFocus({ x: trip.coverFocusX ?? 50, y: trip.coverFocusY ?? 50 });
  }, [trip.coverFocusX, trip.coverFocusY, repositioning]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const openPicker = () => {
    setMenuOpen(false);
    setPickerOpen(true);
  };

  const pickFile = () => {
    setMenuOpen(false);
    setPickerOpen(false);
    if (isGuest) {
      window.dispatchEvent(new CustomEvent(GUEST_UPSELL_EVENT, { detail: { reason: 'GUEST_LOCKED' } }));
      return;
    }
    fileRef.current?.click();
  };

  const upload = async (file) => {
    if (!file || busy) return;
    let prepared;
    try {
      prepared = await prepareImage(file);
    } catch (err) {
      toast.error(t(mediaErrorKey(err)));
      return;
    }
    const hadCover = hasCover(trip);
    setPreview(URL.createObjectURL(prepared.file));
    setProgress(0);
    setBusy(true);
    try {
      const data = await api.trips.uploadCover(trip.id, prepared.file, { focusX: 50, focusY: 50 }, { onProgress: setProgress });
      onChange(data);
      toast.success(t(hadCover ? 'media.cover.changed' : 'media.cover.added'), { id: `cover-${trip.id}` });
    } catch (err) {
      if (err.code !== 'GUEST_LOCKED') toast.error(t(mediaErrorKey(err)), { id: `cover-${trip.id}` });
    } finally {
      setPreview(null);
      setBusy(false);
    }
  };

  // Ilustrace: hned se ukáže (optimisticky), při chybě se vrátí původní.
  const choosePreset = async (preset) => {
    setPickerOpen(false);
    if (coverPresetId(trip) === preset) return;
    const before = { coverImage: trip.coverImage ?? null, coverFocusX: trip.coverFocusX ?? 50, coverFocusY: trip.coverFocusY ?? 50 };
    const hadCover = hasCover(trip);
    onChange({ coverImage: `preset:${preset}`, coverFocusX: 50, coverFocusY: 50 });
    try {
      const data = await api.trips.setCoverPreset(trip.id, preset);
      onChange(data);
      toast.success(t(hadCover ? 'media.cover.changed' : 'media.cover.added'), { id: `cover-${trip.id}` });
    } catch (err) {
      onChange(before);
      toast.error(t(mediaErrorKey(err)), { id: `cover-${trip.id}` });
    }
  };

  const remove = async () => {
    setMenuOpen(false);
    const ok = confirm
      ? await confirm({
        title: t('media.cover.removeTitle'),
        message: t('media.cover.removeMessage'),
        confirmLabel: t('media.cover.remove'),
        variant: 'danger',
      })
      : true;
    if (!ok) return;
    setBusy(true);
    try {
      const data = await api.trips.removeCover(trip.id);
      onChange(data);
      toast.success(t('media.cover.removed'), { id: `cover-${trip.id}` });
    } catch (err) {
      toast.error(t(mediaErrorKey(err)), { id: `cover-${trip.id}` });
    } finally {
      setBusy(false);
    }
  };

  // ── Posouvání výřezu ──────────────────────────────────────
  // Kolik fotka přečnívá rámeček (object-fit: cover) — o tolik jde posouvat.
  const overflow = () => {
    const frame = frameRef.current;
    const img = imgRef.current;
    if (!frame || !img?.naturalWidth) return { x: 0, y: 0 };
    const scale = Math.max(frame.clientWidth / img.naturalWidth, frame.clientHeight / img.naturalHeight);
    return {
      x: img.naturalWidth * scale - frame.clientWidth,
      y: img.naturalHeight * scale - frame.clientHeight,
    };
  };

  const onPointerDown = (e) => {
    if (!repositioning) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, start: focus, over: overflow() };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    setFocus({
      x: d.over.x > 1 ? clamp(d.start.x - ((e.clientX - d.x) / d.over.x) * 100) : d.start.x,
      y: d.over.y > 1 ? clamp(d.start.y - ((e.clientY - d.y) / d.over.y) * 100) : d.start.y,
    });
  };
  const onPointerUp = () => { drag.current = null; };

  const onFrameKeyDown = (e) => {
    if (!repositioning) return;
    const step = e.shiftKey ? 10 : 2;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (delta) {
      e.preventDefault();
      setFocus((f) => ({ x: clamp(f.x + delta[0]), y: clamp(f.y + delta[1]) }));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      saveFocus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelReposition();
    }
  };

  const startReposition = () => {
    setMenuOpen(false);
    setRepositioning(true);
    requestAnimationFrame(() => frameRef.current?.focus());
  };
  const cancelReposition = () => {
    setRepositioning(false);
    setFocus({ x: trip.coverFocusX ?? 50, y: trip.coverFocusY ?? 50 });
  };
  const saveFocus = async () => {
    setBusy(true);
    try {
      const data = await api.trips.setCoverFocus(trip.id, { focusX: focus.x, focusY: focus.y });
      onChange(data);
      setRepositioning(false);
      toast.success(t('media.cover.repositioned'), { id: `cover-${trip.id}` });
    } catch (err) {
      toast.error(t(mediaErrorKey(err)), { id: `cover-${trip.id}` });
    } finally {
      setBusy(false);
    }
  };

  const dropProps = canEdit && !repositioning ? {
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
      if (isGuest) pickFile();
      else upload(e.dataTransfer.files[0]);
    },
  } : {};

  const picker = canEdit && (
    <CoverPicker
      open={pickerOpen}
      onClose={() => setPickerOpen(false)}
      currentPreset={coverPresetId(trip)}
      onPickPreset={choosePreset}
      onPickFile={pickFile}
      onDropFile={(file) => { setPickerOpen(false); upload(file); }}
      isGuest={isGuest}
    />
  );

  const fileInput = canEdit && (
    <input
      ref={fileRef}
      type="file"
      accept={ACCEPT_IMAGES}
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        upload(file);
      }}
    />
  );

  // ── Bez obálky ────────────────────────────────────────────
  if (!shown) {
    if (!canEdit) return null;
    return (
      <div {...dropProps} className={`-mx-2 mb-1 rounded-xl transition-colors ${dragOver ? 'bg-active' : ''}`}>
        {fileInput}
        {picker}
        <button
          type="button"
          onClick={openPicker}
          className="inline-flex items-center gap-2 min-h-[44px] px-2 rounded-xl text-[13px] font-semibold text-muted hover:text-primary transition-colors cursor-pointer"
        >
          <ImagePlus size={16} strokeWidth={2.25} aria-hidden="true" />
          {dragOver ? t('media.dropHere') : t('media.cover.add')}
        </button>
      </div>
    );
  }

  // ── S obálkou ─────────────────────────────────────────────
  const loaded = loadedSrc === src;
  const position = repositioning ? `${focus.x}% ${focus.y}%` : coverPosition(trip);

  return (
    <div className="relative mb-5 sm:mb-7" {...dropProps}>
      {fileInput}
      {picker}
      <div
        ref={frameRef}
        tabIndex={repositioning ? 0 : -1}
        role={repositioning ? 'application' : undefined}
        aria-label={repositioning ? t('media.cover.repositionAria') : undefined}
        onKeyDown={onFrameKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`relative h-[150px] sm:h-[230px] rounded-[1.5rem] sm:rounded-[1.75rem] overflow-hidden bg-subtle outline-none ${
          loaded ? '' : 'animate-pulse'
        } ${repositioning ? 'cursor-grab active:cursor-grabbing touch-none ring-2 ring-blue-500/70 ring-offset-2 ring-offset-desk' : ''} ${
          dragOver ? 'ring-2 ring-blue-500/60 ring-offset-2 ring-offset-desk' : ''
        }`}
      >
        <img
          ref={imgRef}
          src={src}
          srcSet={preview ? undefined : coverSrcSet(trip)}
          sizes="(min-width: 1024px) 1100px, 100vw"
          alt=""
          draggable={false}
          onLoad={() => setLoadedSrc(src)}
          className={`w-full h-full object-cover select-none transition-opacity duration-500 motion-reduce:transition-none ${loaded ? 'opacity-100' : 'opacity-0'}`}
          style={{ objectPosition: position }}
        />

        {preview && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-black/15" aria-hidden="true">
            <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${Math.max(6, progress)}%` }} />
          </div>
        )}
        {preview && (
          <p role="status" className="absolute left-3 bottom-3 inline-flex items-center gap-2 rounded-full bg-black/55 backdrop-blur px-3 py-1.5 text-[12px] font-semibold text-white">
            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            {t('media.uploading', { progress })}
          </p>
        )}

        {repositioning && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <span className="inline-flex items-center gap-2 rounded-full bg-black/55 backdrop-blur px-4 py-2 text-[13px] font-semibold text-white">
              <Move size={15} strokeWidth={2.25} />
              {t('media.cover.dragHint')}
            </span>
          </p>
        )}
        {dragOver && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30" aria-hidden="true">
            <span className="rounded-full bg-page px-4 py-2 text-[13px] font-semibold text-active shadow-md">{t('media.dropHere')}</span>
          </p>
        )}
      </div>

      {/* Ovládání: při posouvání Uložit/Zrušit, jinak menu (na desktopu po najetí) */}
      {canEdit && repositioning && (
        <div className="absolute right-3 bottom-3 flex items-center gap-2">
          <button
            type="button"
            onClick={cancelReposition}
            disabled={busy}
            className="h-10 px-4 inline-flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-black/60 backdrop-blur text-[13px] font-semibold text-primary shadow-sm cursor-pointer"
          >
            <X size={15} strokeWidth={2.5} aria-hidden="true" />
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={saveFocus}
            disabled={busy}
            aria-busy={busy}
            className="h-10 px-4 inline-flex items-center gap-1.5 rounded-xl bg-accent hover:bg-accent-hover text-[13px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(37,99,235,0.7)] cursor-pointer disabled:opacity-70"
          >
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Check size={15} strokeWidth={2.5} aria-hidden="true" />}
            {t('media.cover.savePosition')}
          </button>
        </div>
      )}

      {canEdit && !repositioning && !preview && (
        <div ref={menuRef} className="absolute right-3 top-3 group/cover">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-haspopup="menu"
            disabled={busy}
            className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-black/60 backdrop-blur text-[13px] font-semibold text-primary shadow-sm hover:bg-white dark:hover:bg-black/75 transition-colors cursor-pointer"
          >
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <MoreHorizontal size={16} strokeWidth={2.5} aria-hidden="true" />}
            {t('media.cover.edit')}
          </button>
          {menuOpen && (
            <div
              id={menuId}
              role="menu"
              className="absolute right-0 top-full mt-2 z-30 w-56 rounded-2xl bg-page border border-subtle p-1.5 shadow-[0_12px_32px_-12px_rgba(17,24,39,0.25)]"
            >
              {[
                { key: 'change', Icon: Images, onClick: openPicker },
                { key: 'reposition', Icon: Move, onClick: startReposition },
                { key: 'remove', Icon: Trash2, onClick: remove, danger: true },
              // eslint-disable-next-line no-unused-vars -- Icon v JSX
              ].map(({ key, Icon, onClick, danger }) => (
                <button
                  key={key}
                  type="button"
                  role="menuitem"
                  onClick={onClick}
                  className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-xl text-[14px] font-semibold transition-colors cursor-pointer ${
                    danger ? 'text-danger hover:bg-danger-wash' : 'text-primary hover:bg-field'
                  }`}
                >
                  <Icon size={16} strokeWidth={2.25} aria-hidden="true" />
                  {t(`media.cover.${key}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TripCover;
