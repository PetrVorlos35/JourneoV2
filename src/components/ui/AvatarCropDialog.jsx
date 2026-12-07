import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Minus, Plus, Loader2 } from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Cropper from 'react-easy-crop';
import api from '../../services/api';
import { mediaErrorKey } from '../../utils/media';

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

/**
 * Ořez profilovky před nahráním: kruhový výřez, posun tažením (myš, prst,
 * šipky na klávesnici) a zoom (posuvník, tlačítka, kolečko, sevření prstů).
 * Na mobilu bottom sheet, na desktopu dialog. Nahrává sám a po úspěchu
 * vrátí klíč nové profilovky přes onUploaded.
 */
const AvatarCropDialog = ({ file, onClose, onUploaded }) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const titleId = useId();
  const zoomId = useId();
  const saveRef = useRef(null);
  const [src, setSrc] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setSrc(url);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setError('');
    setProgress(0);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!file) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !uploading) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, uploading, onClose]);

  useEffect(() => {
    if (file) requestAnimationFrame(() => saveRef.current?.focus());
  }, [file]);

  const handleSave = async () => {
    if (!area || uploading) return;
    setUploading(true);
    setError('');
    setProgress(0);
    try {
      const data = await api.profile.uploadAvatar(
        file,
        { cropX: area.x.toFixed(3), cropY: area.y.toFixed(3), cropWidth: area.width.toFixed(3) },
        { onProgress: setProgress },
      );
      onUploaded(data.avatar_image);
    } catch (err) {
      setError(t(mediaErrorKey(err)));
      setUploading(false);
    }
  };

  const nudgeZoom = (delta) => setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((z + delta) * 10) / 10)));

  return createPortal(
    <AnimatePresence>
      {file && (
        <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-black/30 dark:bg-black/60 backdrop-blur-sm"
            onClick={() => { if (!uploading) onClose(); }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: '100%' }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 260 }}
            className="relative z-10 w-full sm:max-w-[460px] bg-page border border-subtle rounded-t-[1.75rem] sm:rounded-[1.75rem] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
          >
            <div className="sm:hidden mx-auto mt-2.5 h-1 w-10 rounded-full bg-gray-300 dark:bg-white/20" aria-hidden="true" />
            <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
              <div className="min-w-0">
                <h2 id={titleId} className="text-primary font-bold text-[20px] leading-tight tracking-tight">
                  {t('media.avatar.cropTitle')}
                </h2>
                <p className="text-secondary text-[13px] font-medium mt-1">{t('media.avatar.cropHint')}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={uploading}
                aria-label={t('common.close')}
                className="w-11 h-11 -mr-2 -mt-1 shrink-0 flex items-center justify-center rounded-2xl text-muted hover:text-primary hover:bg-field transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
              >
                <X size={20} strokeWidth={2.25} />
              </button>
            </div>

            <div className="relative mx-6 aspect-square rounded-[1.25rem] overflow-hidden bg-gray-900">
              {src && (
                <Cropper
                  image={src}
                  crop={crop}
                  zoom={zoom}
                  minZoom={MIN_ZOOM}
                  maxZoom={MAX_ZOOM}
                  aspect={1}
                  cropShape="round"
                  showGrid={false}
                  zoomSpeed={0.4}
                  keyboardStep={8}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={(croppedArea) => setArea(croppedArea)}
                  cropperProps={{ 'aria-label': t('media.avatar.cropAria') }}
                  style={{ cropAreaStyle: { border: '2px solid rgba(255,255,255,0.9)', boxShadow: '0 0 0 9999em rgba(17,24,39,0.55)' } }}
                />
              )}
              {uploading && (
                <div className="absolute inset-0 flex items-end bg-black/20" aria-hidden="true">
                  <div className="h-1 bg-accent transition-[width] duration-200" style={{ width: `${Math.max(6, progress)}%` }} />
                </div>
              )}
            </div>

            <div className="mx-6 mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => nudgeZoom(-0.25)}
                disabled={zoom <= MIN_ZOOM || uploading}
                aria-label={t('media.avatar.zoomOut')}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-2xl text-secondary hover:text-primary hover:bg-field disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-default"
              >
                <Minus size={18} strokeWidth={2.25} />
              </button>
              <label htmlFor={zoomId} className="sr-only">{t('media.avatar.zoom')}</label>
              <input
                id={zoomId}
                type="range"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.05}
                value={zoom}
                disabled={uploading}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 accent-blue-600 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => nudgeZoom(0.25)}
                disabled={zoom >= MAX_ZOOM || uploading}
                aria-label={t('media.avatar.zoomIn')}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-2xl text-secondary hover:text-primary hover:bg-field disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-default"
              >
                <Plus size={18} strokeWidth={2.25} />
              </button>
            </div>

            <p role="alert" aria-live="assertive" className="mx-6 min-h-[1.25rem] mt-1 text-[13px] font-medium text-danger">
              {error}
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 px-6 pt-2 pb-6">
              <button
                type="button"
                onClick={onClose}
                disabled={uploading}
                className="h-11 px-5 rounded-2xl text-[14px] font-semibold text-primary bg-field hover:bg-subtle transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
              >
                {t('common.cancel')}
              </button>
              <button
                ref={saveRef}
                type="button"
                onClick={handleSave}
                disabled={!area || uploading}
                aria-busy={uploading}
                className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold text-white bg-accent hover:bg-accent-hover shadow-[0_6px_16px_-8px_rgba(37,99,235,0.7)] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default"
              >
                {uploading && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                {uploading ? t('media.saving') : t('media.avatar.save')}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

export default AvatarCropDialog;
