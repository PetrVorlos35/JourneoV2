import { Sun, Moon, Monitor, Eye, EyeOff, Check, Circle, AlertCircle, Loader2, ImagePlus } from 'lucide-react';
import { useState, useEffect, useRef, useId } from 'react';
import { useNavigate } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars -- motion.div v JSX
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useUnsavedChanges } from '../../contexts/UnsavedChangesContext';
import { useDialog } from '../ui/DialogModal';
import UserAvatar from '../ui/UserAvatar';
import { Group, Row } from '../ui/GroupedList';
import { avatarPresets } from '../ui/avatarPresets';
import api from '../../services/api';
import usePwaInstall from '../../hooks/usePwaInstall';
import { startInstall } from '../../utils/pwaInstall';
import { useGuestClock, useStartUpgrade, formatRemaining } from '../guest/guestUi';
import EmailChangeDialog from './EmailChangeDialog';
import AvatarCropDialog from '../ui/AvatarCropDialog';
import { ACCEPT_IMAGES, avatarSrc, getAvatarImage, mediaErrorKey, prepareImage } from '../../utils/media';

// Nastavení podle patternu Profil: nahoře účet, pod ním přehled údajů.
// Každá skupina (jméno, o mně, obrázek, číslo účtu) se upravuje zvlášť
// tlačítkem „Upravit“ a ukládá explicitně („Uložit“ / „Zrušit“).

const EASE_OUT = [0.16, 1, 0.3, 1];

const profileFromUser = (user) => ({
  first_name: user?.first_name || '',
  last_name: user?.last_name || '',
  avatar_url: user?.avatar_url || '',
  // Jen pro editor: 'photo' = nahraná fotka, jinak ikonka/iniciály.
  avatar_source: getAvatarImage(user) ? 'photo' : 'preset',
  bio: user?.bio || '',
  bank_account: user?.bank_account || '',
});

// Které pole patří ke které upravitelné skupině.
const GROUP_FIELDS = {
  name: ['first_name', 'last_name'],
  bio: ['bio'],
  avatar: ['avatar_url', 'avatar_source'],
  bank: ['bank_account'],
};

const getPasswordChecks = (password) => [
  { key: 'length', met: password.length >= 8 },
  { key: 'uppercase', met: /[A-Z]/.test(password) },
  { key: 'digit', met: /[0-9]/.test(password) },
];

// Počítadlo se ukáže až u limitu — „4 / 100“ u jména nikoho nezajímá.
const CharsLeft = ({ value, max, t }) => {
  const left = max - value.length;
  if (value.length < max * 0.8) return null;
  return (
    <p aria-live="polite" className={`mt-1 text-[12px] font-medium tabular-nums ${left <= max * 0.05 ? 'text-danger' : 'text-secondary'}`}>
      {t('settings.profile.charsLeft', { count: left })}
    </p>
  );
};

// Radio skupina jako segmentový přepínač; šipky přesouvají fokus,
// mezerník / Enter vybírá (výběr měny otevírá dialog, proto ne „select on focus“).
const Segmented = ({ labelledBy, value, options, onChange }) => {
  const refs = useRef([]);
  const handleKeyDown = (e, index) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    refs.current[(index + step + options.length) % options.length]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="grid grid-flow-col auto-cols-fr gap-1 p-1 rounded-soft bg-recess w-full sm:w-auto"
    >
      {options.map(({ id, label, Icon }, index) => {
        const checked = id === value;
        return (
          <button
            key={id}
            ref={(el) => { refs.current[index] = el; }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`inline-flex items-center justify-center gap-1.5 h-11 sm:h-9 px-3 rounded-control text-[14px] sm:text-[13px] font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
              checked
                ? 'bg-page dark:bg-white/[0.16] text-primary shadow-[0_1px_2px_rgba(17,24,39,0.08),0_2px_8px_-4px_rgba(17,24,39,0.12)]'
                : 'text-secondary hover:text-primary'
            }`}
          >
            {Icon && <Icon size={15} strokeWidth={2.25} className="hidden sm:block shrink-0" aria-hidden="true" />}
            {label}
          </button>
        );
      })}
    </div>
  );
};

// Přepínač pro e-mailová upozornění; popisek nese řádek (aria-labelledby).
const Switch = ({ checked, onChange, labelledBy, describedBy, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-labelledby={labelledBy}
    aria-describedby={describedBy}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2 ${
      checked ? 'bg-accent' : 'bg-gray-300 dark:bg-white/20'
    } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
  >
    <span
      aria-hidden="true"
      className={`inline-block h-6 w-6 rounded-full bg-white shadow-[0_1px_3px_rgba(17,24,39,0.2)] transition-transform duration-200 motion-reduce:transition-none ${
        checked ? 'translate-x-[22px]' : 'translate-x-0.5'
      }`}
    />
  </button>
);

const EMAIL_KINDS = ['tripReminders', 'friendRequests', 'settlements', 'tripTransfers'];

const fieldClass =
  'w-full rounded-control bg-page border border-default px-3.5 text-primary placeholder:text-placeholder transition-[background-color,border-color,box-shadow] duration-200 hover:border-strong focus:outline-none focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/25';

const secondaryButtonClass =
  'inline-flex items-center justify-center w-full sm:w-auto h-11 sm:h-10 px-4 rounded-soft bg-subtle hover:bg-recess text-primary text-[14px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';

const editButtonClass =
  'shrink-0 inline-flex items-center justify-center h-11 sm:h-9 px-4 rounded-soft bg-subtle hover:bg-recess text-primary text-[14px] sm:text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';

const primaryButtonClass =
  'inline-flex items-center justify-center gap-2 h-11 sm:h-10 px-5 rounded-soft bg-accent hover:bg-accent-hover text-on-accent text-[14px] font-semibold shadow-glow transition-colors cursor-pointer disabled:bg-disabled disabled:text-disabled disabled:shadow-none disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2';

const ghostButtonClass =
  'h-11 sm:h-10 px-4 rounded-soft text-[14px] font-semibold text-secondary hover:text-primary hover:bg-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';

const PasswordField = ({ id, label, value, onChange, autoComplete, autoFocus, invalid, describedBy, t }) => {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="block mb-1.5 text-[13px] font-semibold text-secondary">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={`${fieldClass} h-12 pr-12 bg-field focus:bg-page text-base sm:text-[14px] font-medium`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t('auth.password.hide') : t('auth.password.show')}
          className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-control text-icon-muted hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
        >
          {visible ? <EyeOff size={16} strokeWidth={2.25} /> : <Eye size={16} strokeWidth={2.25} />}
        </button>
      </div>
    </div>
  );
};

// Řádek přehledu: název, uložená hodnota a „Upravit“. Po kliknutí se pod
// ním rozbalí úprava jen téhle skupiny.
const EditableRow = ({ title, titleId, value, emptyLabel, editing, onEdit, editLabel, editAriaLabel, buttonRef, leading, opensDialog = false, children }) => {
  const reduceMotion = useReducedMotion();
  return (
    <div>
      <div className="px-5 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4">
        <div className="min-w-0 flex items-center gap-3.5">
          {leading}
          <div className="min-w-0">
            <p id={titleId} className="text-[13px] font-semibold text-muted">{title}</p>
            {!editing && (
              <div className="mt-0.5 text-[15px] font-medium text-primary break-words">
                {value || <span className="text-muted">{emptyLabel}</span>}
              </div>
            )}
          </div>
        </div>
        {!editing && (
          <button
            ref={buttonRef}
            type="button"
            onClick={onEdit}
            aria-label={editAriaLabel}
            aria-expanded={opensDialog ? undefined : false}
            aria-haspopup={opensDialog ? 'dialog' : undefined}
            className={editButtonClass}
          >
            {editLabel}
          </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {editing && (
          <motion.div
            key="editor"
            initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.12 : 0.28, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// Formulář jedné skupiny: pole + chyba + Zrušit / Uložit. Escape zruší.
const GroupEditor = ({ onSubmit, onCancel, saving, canSave, error, errorId, t, children }) => (
  <form
    onSubmit={onSubmit}
    onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}
    className="px-5 sm:px-6 pb-5 sm:pb-6 space-y-4"
    noValidate
  >
    {children}
    {error && (
      <p id={errorId} role="alert" className="flex items-start gap-1.5 text-[13px] font-semibold text-danger">
        <AlertCircle size={15} strokeWidth={2.5} className="mt-px shrink-0" aria-hidden="true" />
        {error}
      </p>
    )}
    <div className="flex flex-col-reverse sm:flex-row gap-2">
      <button type="button" onClick={onCancel} disabled={saving} className={ghostButtonClass}>
        {t('settings.profile.cancel')}
      </button>
      <button type="submit" disabled={saving || !canSave} className={primaryButtonClass}>
        {saving && <Loader2 size={15} strokeWidth={2.5} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        {saving ? t('settings.profile.saving') : t('settings.profile.save')}
      </button>
    </div>
  </form>
);

const Settings = () => {
  const { currency, setCurrency } = useCurrency();
  const { theme, setTheme } = useTheme();
  const { user, updateProfile, setAvatarImage, changePassword, deleteAccount, logout, isGuest } = useAuth();
  const { setHasUnsavedChanges } = useUnsavedChanges();
  const guestClock = useGuestClock();
  const startUpgrade = useStartUpgrade();
  const navigate = useNavigate();
  const { promptDialog, confirmDialog, ModalPortal } = useDialog();
  const { t, i18n } = useTranslation();
  const reduceMotion = useReducedMotion();
  const ids = { first: useId(), last: useId(), bio: useId(), bank: useId(), bankHint: useId(), avatar: useId(), groupError: useId(), nameTitle: useId(), bioTitle: useId(), avatarTitle: useId(), bankTitle: useId(), emailTitle: useId(), currency: useId(), theme: useId(), language: useId(), pwdError: useId(), pwdReqs: useId(), tripReminders: useId(), tripRemindersHint: useId(), friendRequests: useId(), settlements: useId(), tripTransfers: useId(), friendRequestsHint: useId(), settlementsHint: useId(), tripTransfersHint: useId() };

  // ── Profil: přehled + úprava po skupinách ────────────────────
  const saved = profileFromUser(user);
  const [editing, setEditing] = useState(null); // name | bio | avatar | bank | null
  const [draft, setDraft] = useState({});
  const [savingGroup, setSavingGroup] = useState(false);
  const [groupError, setGroupError] = useState('');
  const editButtons = useRef({});

  const isDirty = Boolean(editing) && GROUP_FIELDS[editing].some((f) => (draft[f] ?? '') !== saved[f]);

  // Rozpracovaná skupina = neuložené změny: odchod přes navigaci hlídá
  // DashboardLayout, zavření / obnovení stránky prohlížeč.
  useEffect(() => {
    setHasUnsavedChanges(isDirty);
  }, [isDirty, setHasUnsavedChanges]);
  useEffect(() => () => setHasUnsavedChanges(false), [setHasUnsavedChanges]);
  useEffect(() => {
    if (!isDirty) return undefined;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const confirmDiscard = async () => {
    if (!isDirty) return true;
    const ok = await confirmDialog({
      title: t('dashboardLayout.dialogs.unsaved.title'),
      message: t('settings.profile.discardMessage'),
      confirmLabel: t('settings.profile.discardConfirm'),
      variant: 'danger',
    });
    return Boolean(ok);
  };

  const startEdit = async (group) => {
    if (editing === group) return;
    if (!(await confirmDiscard())) return;
    const next = {};
    GROUP_FIELDS[group].forEach((f) => { next[f] = saved[f]; });
    setDraft(next);
    setGroupError('');
    setEditing(group);
  };

  const finishEdit = (group) => {
    setEditing(null);
    setDraft({});
    setGroupError('');
    // Fokus zpátky na „Upravit“, ať klávesnice nezačíná od začátku stránky.
    requestAnimationFrame(() => editButtons.current[group]?.focus());
  };

  const cancelEdit = () => finishEdit(editing);

  const setDraftField = (field, value) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    if (groupError) setGroupError('');
  };

  const saveEdit = async (e) => {
    e?.preventDefault();
    const group = editing;
    if (!group) return;
    const patch = {};
    GROUP_FIELDS[group].forEach((f) => {
      patch[f] = f === 'avatar_url' || f === 'avatar_source' ? draft[f] : String(draft[f] ?? '').trim();
    });
    setSavingGroup(true);
    setGroupError('');
    try {
      // Výběr ikonky nebo iniciál místo nahrané fotky = fotku odebrat.
      if (group === 'avatar' && saved.avatar_source === 'photo' && patch.avatar_source !== 'photo') {
        await api.profile.removeAvatar();
        setAvatarImage(null);
      }
      // PUT /auth/profile přepisuje jméno, obrázek i „o mně“ najednou —
      // posíláme proto celý uložený profil se změnami jen v téhle skupině.
      // eslint-disable-next-line no-unused-vars -- avatar_source zná jen editor
      const { avatar_source, ...profile } = { ...saved, ...patch };
      await updateProfile(profile);
      toast.success(t(`settings.profile.saved.${group}`), { id: 'settings-profile-save' });
      finishEdit(group);
    } catch (err) {
      setGroupError(err.message || t('settings.profile.saveError'));
    } finally {
      setSavingGroup(false);
    }
  };

  // ── Profilovka: nahraná fotka (pokud je) + ikonky + iniciály ──
  const photoKey = getAvatarImage(user);
  const avatarOptions = [
    ...(photoKey ? [{ id: '__photo', photo: true }] : []),
    { id: '', Icon: null },
    ...Object.entries(avatarPresets).map(([id, Icon]) => ({ id, Icon })),
  ];
  const isAvatarChecked = (option) => (option.photo
    ? draft.avatar_source === 'photo'
    : draft.avatar_source !== 'photo' && (draft.avatar_url ?? '') === option.id);
  const pickAvatarOption = (option) => {
    if (option.photo) {
      setDraftField('avatar_source', 'photo');
    } else {
      setDraft((prev) => ({ ...prev, avatar_source: 'preset', avatar_url: option.id }));
      if (groupError) setGroupError('');
    }
  };
  const avatarRefs = useRef([]);
  const handleAvatarKeyDown = (e, index) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const nextIndex = (index + step + avatarOptions.length) % avatarOptions.length;
    avatarRefs.current[nextIndex]?.focus();
    pickAvatarOption(avatarOptions[nextIndex]);
  };

  // Nahrání: výběr souboru (nebo přetažení) → příprava → ořez v dialogu,
  // který nahrává sám. Uložení je okamžité, nečeká na „Uložit“ skupiny.
  const fileInputRef = useRef(null);
  const [cropFile, setCropFile] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [importingGoogle, setImportingGoogle] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const openPhoto = async (file) => {
    if (!file) return;
    setGroupError('');
    setPreparing(true);
    try {
      const prepared = await prepareImage(file);
      setCropFile(prepared.file);
    } catch (err) {
      setGroupError(t(mediaErrorKey(err)));
    } finally {
      setPreparing(false);
    }
  };

  const handleAvatarUploaded = (key) => {
    setCropFile(null);
    setAvatarImage(key);
    toast.success(t('media.avatar.saved'), { id: 'settings-profile-save' });
    finishEdit('avatar');
  };

  const importGoogleAvatar = async () => {
    setImportingGoogle(true);
    setGroupError('');
    try {
      const data = await api.profile.importGoogleAvatar();
      setAvatarImage(data.avatar_image);
      toast.success(t('media.avatar.saved'), { id: 'settings-profile-save' });
      finishEdit('avatar');
    } catch (err) {
      setGroupError(t(mediaErrorKey(err)));
    } finally {
      setImportingGoogle(false);
    }
  };

  const dropHandlers = {
    onDragOver: (e) => {
      if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
      e.preventDefault();
      setDragOver(true);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
    },
    onDrop: (e) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      setDragOver(false);
      openPhoto(e.dataTransfer.files[0]);
    },
  };
  const initials = (() => {
    const first = saved.first_name.trim();
    const last = saved.last_name.trim();
    if (first && last) return `${first[0]}${last[0]}`.toUpperCase();
    if (first) return first[0].toUpperCase();
    return (user?.email || '??').slice(0, 2).toUpperCase();
  })();

  const fullName = [saved.first_name, saved.last_name].map((s) => s.trim()).filter(Boolean).join(' ');
  const avatarLabel = photoKey
    ? t('media.avatar.photoLabel')
    : t(`settings.profile.avatars.${avatarPresets[saved.avatar_url] ? saved.avatar_url : 'none'}`);
  const previewUser = {
    ...user,
    ...saved,
    ...(editing === 'avatar'
      ? { avatar_url: draft.avatar_url, avatar_image: draft.avatar_source === 'photo' ? photoKey : null }
      : {}),
  };

  // ── Souhrn účtu: počet výletů (jen kontext, chyba nevadí) ─────
  const [tripCount, setTripCount] = useState(null); // null = načítá se, -1 = nepovedlo se
  useEffect(() => {
    let cancelled = false;
    api.trips.getAll()
      .then((data) => { if (!cancelled) setTripCount(Array.isArray(data?.trips) ? data.trips.length : -1); })
      .catch(() => { if (!cancelled) setTripCount(-1); });
    return () => { cancelled = true; };
  }, []);

  // ── Předvolby ────────────────────────────────────────────────
  // Hlavní měna jen určuje měnu nových výletů a souhrnů. Částky stávajících
  // výletů jsou v jejich vlastní měně a nemění se (měna výletu se mění
  // v jeho rozpočtu).
  const handleCurrencyChange = (newCurr) => {
    if (newCurr === currency) return;
    setCurrency(newCurr);
    toast.success(t('settings.currency.changed', { currency: newCurr }));
  };

  const language = i18n.language?.slice(0, 2) || 'cs';
  const handleLanguageChange = async (code) => {
    if (code === language) return;
    i18n.changeLanguage(code);
    localStorage.setItem('journeo_lang', code);
    try {
      await api.settings.update({ language: code });
    } catch {
      // Language is already changed locally; DB sync is best-effort
    }
  };

  // Na počítači bez instalace (Safari, Firefox) se řádek „Aplikace“ neukazuje.
  const installMode = usePwaInstall();

  // ── E-mailová upozornění ─────────────────────────────────────
  // Přepínač se uloží hned (optimisticky); při chybě se vrátí zpět.
  const [emails, setEmails] = useState(null);
  useEffect(() => {
    let cancelled = false;
    api.settings.get()
      .then((data) => { if (!cancelled) setEmails(data.settings?.emails ?? null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const handleEmailToggle = async (kind, enabled) => {
    setEmails((prev) => ({ ...prev, [kind]: enabled }));
    try {
      await api.settings.update({ emails: { [kind]: enabled } });
    } catch {
      setEmails((prev) => ({ ...prev, [kind]: !enabled }));
      toast.error(t('settings.emails.error'));
    }
  };

  const currencyOptions = [
    { id: 'CZK', label: 'Kč' },
    { id: 'EUR', label: '€' },
    { id: 'USD', label: '$' },
    { id: 'GBP', label: '£' },
  ].map((o) => ({ ...o, label: `${o.id} ${o.label}` }));

  const themeOptions = [
    { id: 'light', label: t('settings.theme.light'), Icon: Sun },
    { id: 'dark', label: t('settings.theme.dark'), Icon: Moon },
    { id: 'system', label: t('settings.theme.system'), Icon: Monitor },
  ];

  const languageOptions = [
    { id: 'cs', label: t('settings.language.cs') },
    { id: 'en', label: t('settings.language.en') },
  ];

  // ── E-mail účtu ──────────────────────────────────────────────
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);

  // ── Heslo ────────────────────────────────────────────────────
  const emptyPwd = { oldPassword: '', newPassword: '', confirmPassword: '' };
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdForm, setPwdForm] = useState(emptyPwd);
  const [pwdError, setPwdError] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const pwdChecks = getPasswordChecks(pwdForm.newPassword);
  const pwdMismatch = pwdForm.confirmPassword.length > 0 && pwdForm.newPassword !== pwdForm.confirmPassword;

  const handlePwdChange = (field, value) => {
    setPwdForm((prev) => ({ ...prev, [field]: value }));
    setPwdError('');
  };

  const closePassword = () => {
    setPwdOpen(false);
    setPwdForm(emptyPwd);
    setPwdError('');
  };

  const handlePwdSave = async (e) => {
    e.preventDefault();
    setPwdError('');
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdError(t('settings.password.mismatch'));
      return;
    }
    if (!pwdChecks.every((c) => c.met)) {
      setPwdError(t('settings.password.weak'));
      return;
    }
    setSavingPwd(true);
    try {
      await changePassword(pwdForm.oldPassword, pwdForm.newPassword);
      toast.success(t('settings.password.changed'));
      closePassword();
    } catch (err) {
      setPwdError(err.code === 'WRONG_PASSWORD' ? t('settings.password.wrongCurrent') : (err.message || t('auth.errors.resetError')));
    } finally {
      setSavingPwd(false);
    }
  };

  // ── Účet ─────────────────────────────────────────────────────
  const handleLogout = async () => {
    if (!(await confirmDiscard())) return;
    const ok = await confirmDialog({
      title: t('dashboardLayout.dialogs.logout.title'),
      message: t('dashboardLayout.dialogs.logout.message'),
      variant: 'danger',
      confirmLabel: t('dashboardLayout.dialogs.logout.confirm'),
    });
    if (!ok) return;
    setHasUnsavedChanges(false);
    logout();
    navigate('/');
  };

  // Host: zkušební data smaže bez opisování e-mailu (žádný nemá).
  const handleDeleteGuest = async () => {
    const ok = await confirmDialog({
      title: t('guest.settings.deleteConfirmTitle'),
      message: t('guest.settings.deleteConfirmMessage'),
      variant: 'danger',
      confirmLabel: t('guest.settings.deleteConfirmButton'),
    });
    if (!ok) return;
    try {
      await deleteAccount(user.email);
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(err.message || t('settings.delete.error'));
    }
  };

  const handleDeleteAccount = async () => {
    const value = await promptDialog({
      title: t('settings.delete.confirmTitle'),
      message: t('settings.delete.confirmMessage'),
      inputLabel: t('settings.delete.confirmLabel'),
      placeholder: user.email,
      requiredPhrase: user.email,
      variant: 'danger',
      confirmLabel: t('settings.delete.confirmBtn'),
      cancelLabel: t('settings.delete.keepAccount'),
    });

    if (value !== user.email) return;

    try {
      await deleteAccount(value);
      toast.success(t('settings.delete.successMessage'));
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(err.message || t('settings.delete.error'));
    }
  };

  // ── Navigace po sekcích ──────────────────────────────────────
  const sections = [
    isGuest && { id: 'guest', label: t('guest.settings.group') },
    { id: 'profile', label: t('settings.nav.profile') },
    !isGuest && { id: 'settle', label: t('settings.nav.settle') },
    { id: 'preferences', label: t('settings.nav.preferences') },
    !isGuest && installMode !== 'unsupported' && { id: 'app', label: t('settings.nav.app') },
    !isGuest && { id: 'emails', label: t('settings.nav.emails') },
    !isGuest && { id: 'account', label: t('settings.nav.account') },
  ].filter(Boolean);
  const sectionKey = sections.map((s) => s.id).join(',');
  const [activeSection, setActiveSection] = useState('profile');

  // Zvýrazní sekci, která je právě nahoře v okně.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const nodes = sectionKey.split(',').map((id) => document.getElementById(`settings-${id}`)).filter(Boolean);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActiveSection(visible[0].target.id.replace('settings-', ''));
      },
      { rootMargin: '0px 0px -65% 0px', threshold: 0 }
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [sectionKey]);

  const jumpTo = (e, id) => {
    e.preventDefault();
    const target = document.getElementById(`settings-${id}`);
    if (!target) return;
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    setActiveSection(id);
    // Fokus na nadpis sekce, ať čtečka i Tab pokračují odtud.
    target.querySelector('h2')?.setAttribute('tabindex', '-1');
    target.querySelector('h2')?.focus({ preventScroll: true });
  };

  const navLink = ({ id, label }, variant) => {
    const active = activeSection === id;
    return (
      <a
        key={id}
        href={`#settings-${id}`}
        onClick={(e) => jumpTo(e, id)}
        aria-current={active ? 'true' : undefined}
        className={variant === 'chip'
          ? `shrink-0 inline-flex items-center h-11 px-4 rounded-full text-[14px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
              active ? 'bg-accent text-on-accent' : 'bg-subtle text-secondary hover:text-primary'
            }`
          : `block px-3 py-2 rounded-control text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
              active ? 'bg-active text-active' : 'text-secondary hover:text-primary hover:bg-subtle'
            }`}
      >
        {label}
      </a>
    );
  };

  const emptyLabel = t('settings.profile.empty');
  const editLabel = t('settings.profile.edit');

  return (
    <div className="w-full max-w-5xl pb-16">
      {ModalPortal}
      <EmailChangeDialog isOpen={emailDialogOpen} onClose={() => setEmailDialogOpen(false)} />

      <header className="mb-6 sm:mb-8">
        <h1 className="text-3xl sm:text-4xl text-primary tracking-tight font-bold" style={{ textWrap: 'balance' }}>
          {t('settings.title')}
        </h1>
      </header>

      {/* Pod jakým účtem jsem přihlášený */}
      <section aria-label={t('settings.summary.label')} className="mb-6 sm:mb-8 bg-passport border border-default rounded-page shadow-card p-5 sm:p-6 flex items-center gap-4 sm:gap-5">
        <UserAvatar user={previewUser} size="lg" />
        <div className="min-w-0">
          <p className="text-[19px] sm:text-[21px] font-bold tracking-tight text-primary truncate">
            {isGuest ? t('guest.settings.group') : (fullName || user?.email)}
          </p>
          {!isGuest && <p className="text-[14px] font-medium text-secondary break-all">{user?.email}</p>}
          <p className="mt-1 text-[13px] font-medium text-muted min-h-5">
            {tripCount === null ? (
              <span aria-hidden="true" className="inline-block align-middle h-3.5 w-20 rounded bg-subtle animate-pulse motion-reduce:animate-none" />
            ) : tripCount >= 0 ? (
              t('settings.summary.trips', { count: tripCount })
            ) : null}
          </p>
        </div>
      </section>

      {/* Mobil: vodorovná lišta s kotvami */}
      <nav aria-label={t('settings.nav.label')} className="lg:hidden mb-8">
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sections.map((s) => navLink(s, 'chip'))}
        </div>
      </nav>

      <div className="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10 xl:gap-12 lg:items-start">
        {/* Počítač: obsah stránky přilepený vlevo */}
        <nav aria-label={t('settings.nav.label')} className="hidden lg:block lg:sticky lg:top-6">
          <div className="space-y-0.5">
            {sections.map((s) => navLink(s, 'list'))}
          </div>
        </nav>

        <div className="space-y-10 min-w-0">
        {isGuest && (
          <div id="settings-guest" className="scroll-mt-6">
          <Group title={t('guest.settings.group')}>
            <Row
              title={t('guest.settings.title')}
              hint={guestClock?.expired
                ? t('guest.settings.expiredHint', { time: formatRemaining(t, guestClock.graceMsLeft) })
                : t('guest.settings.hint', { time: formatRemaining(t, guestClock?.msLeft || 0) })}
            >
              <button
                type="button"
                onClick={() => startUpgrade('settings')}
                className="inline-flex items-center justify-center w-full sm:w-auto h-11 sm:h-10 px-4 rounded-soft bg-accent hover:bg-accent-hover text-white text-[14px] font-semibold transition-colors cursor-pointer"
              >
                {t('guest.banner.save')}
              </button>
            </Row>
            <Row title={t('guest.settings.deleteTitle')} hint={t('guest.settings.deleteHint')}>
              <button
                type="button"
                onClick={handleDeleteGuest}
                className="inline-flex items-center justify-center w-full sm:w-auto h-11 sm:h-10 px-4 rounded-soft border border-danger text-danger hover:bg-danger hover:text-on-accent text-[14px] font-semibold whitespace-nowrap transition-colors cursor-pointer"
              >
                {t('guest.settings.deleteButton')}
              </button>
            </Row>
          </Group>
          </div>
        )}

        {/* Profil: přehled, úprava po skupinách */}
        <div id="settings-profile" className="scroll-mt-6">
          <Group title={t('settings.profile.title')} description={t('settings.profile.description')}>
            <EditableRow
              title={t('settings.profile.avatarLabel')}
              titleId={ids.avatarTitle}
              value={avatarLabel}
              leading={editing === 'avatar' ? null : <UserAvatar user={previewUser} size="md" />}
              editing={editing === 'avatar'}
              onEdit={() => startEdit('avatar')}
              editLabel={editLabel}
              editAriaLabel={t('settings.profile.editAria', { what: t('settings.profile.avatarLabel') })}
              buttonRef={(el) => { editButtons.current.avatar = el; }}
            >
              <GroupEditor
                onSubmit={saveEdit}
                onCancel={cancelEdit}
                saving={savingGroup}
                canSave={isDirty}
                error={groupError}
                errorId={ids.groupError}
                t={t}
              >
                <div
                  {...dropHandlers}
                  className={`relative flex flex-col sm:flex-row sm:items-start gap-5 rounded-2xl transition-colors ${dragOver ? 'bg-active/60 ring-2 ring-blue-500/40 ring-offset-4 ring-offset-page' : ''}`}
                >
                  {/* Náhled: jak vás uvidí ostatní */}
                  <div className="flex items-center gap-3">
                    <UserAvatar user={previewUser} size="xl" />
                    <p className="text-[13px] font-medium text-muted sm:hidden">{t('settings.profile.avatarPreview')}</p>
                  </div>
                  <div className="min-w-0">
                    <p id={ids.avatar} className="mb-2.5 text-[13px] font-medium text-muted">{t('media.avatar.pick')}</p>
                    <div role="radiogroup" aria-labelledby={ids.avatar} className="flex flex-wrap gap-2.5">
                      {avatarOptions.map((option, index) => {
                        const { id, Icon, photo } = option;
                        const checked = isAvatarChecked(option);
                        const label = photo ? t('media.avatar.photoLabel') : t(`settings.profile.avatars.${id || 'none'}`);
                        return (
                          <button
                            key={photo ? 'photo' : id || 'initials'}
                            ref={(el) => { avatarRefs.current[index] = el; }}
                            type="button"
                            role="radio"
                            aria-checked={checked}
                            aria-label={label}
                            title={label}
                            tabIndex={checked ? 0 : -1}
                            autoFocus={checked}
                            onClick={() => pickAvatarOption(option)}
                            onKeyDown={(e) => handleAvatarKeyDown(e, index)}
                            className={`w-11 h-11 rounded-full border-2 flex items-center justify-center overflow-hidden transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2 ${
                              checked
                                ? 'border-focus bg-active text-active'
                                : 'border-default bg-page text-secondary hover:text-primary hover:border-strong'
                            }`}
                          >
                            {photo
                              ? <img src={avatarSrc(photoKey)} alt="" className="w-full h-full object-cover" draggable={false} />
                              : Icon
                                ? <Icon size={19} strokeWidth={2} aria-hidden="true" />
                                : <span className="text-[13px] font-bold" aria-hidden="true">{initials}</span>}
                          </button>
                        );
                      })}
                    </div>

                    {/* Vlastní fotka: nahrání (i přetažením) a import z Google účtu */}
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={ACCEPT_IMAGES}
                        className="sr-only"
                        tabIndex={-1}
                        aria-hidden="true"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          openPhoto(file);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={preparing || importingGoogle}
                        aria-busy={preparing}
                        className="h-11 px-4 inline-flex items-center gap-2 rounded-2xl text-[14px] font-semibold text-primary bg-field hover:bg-subtle border border-default transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default"
                      >
                        {preparing
                          ? <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                          : <ImagePlus size={16} strokeWidth={2.25} aria-hidden="true" />}
                        {photoKey ? t('media.avatar.change') : t('media.avatar.upload')}
                      </button>
                      {user?.has_google_picture && (
                        <button
                          type="button"
                          onClick={importGoogleAvatar}
                          disabled={preparing || importingGoogle}
                          aria-busy={importingGoogle}
                          className="h-11 px-4 inline-flex items-center gap-2 rounded-2xl text-[14px] font-semibold text-secondary hover:text-primary hover:bg-field transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default"
                        >
                          {importingGoogle && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                          {t('media.avatar.useGoogle')}
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-[12px] font-medium text-muted">
                      {photoKey ? t('media.avatar.replaceHint') : t('media.avatar.uploadHint')}
                    </p>
                  </div>
                  {dragOver && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl" aria-hidden="true">
                      <span className="rounded-full bg-page px-4 py-2 text-[13px] font-semibold text-active shadow-md">{t('media.dropHere')}</span>
                    </div>
                  )}
                </div>
                <AvatarCropDialog file={cropFile} onClose={() => setCropFile(null)} onUploaded={handleAvatarUploaded} />
              </GroupEditor>
            </EditableRow>

            <EditableRow
              title={t('settings.profile.nameLabel')}
              titleId={ids.nameTitle}
              value={fullName}
              emptyLabel={emptyLabel}
              editing={editing === 'name'}
              onEdit={() => startEdit('name')}
              editLabel={editLabel}
              editAriaLabel={t('settings.profile.editAria', { what: t('settings.profile.nameLabel') })}
              buttonRef={(el) => { editButtons.current.name = el; }}
            >
              <GroupEditor
                onSubmit={saveEdit}
                onCancel={cancelEdit}
                saving={savingGroup}
                canSave={isDirty}
                error={groupError}
                errorId={ids.groupError}
                t={t}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor={ids.first} className="block mb-1.5 text-[13px] font-semibold text-secondary">{t('settings.profile.firstName')}</label>
                    <input
                      id={ids.first}
                      type="text"
                      maxLength={100}
                      autoComplete="given-name"
                      autoFocus
                      placeholder={t('settings.profile.firstNamePlaceholder')}
                      value={draft.first_name ?? ''}
                      onChange={(e) => setDraftField('first_name', e.target.value)}
                      aria-describedby={groupError ? ids.groupError : undefined}
                      className={`${fieldClass} h-12 bg-field focus:bg-page text-base sm:text-[14px] font-medium`}
                    />
                    <CharsLeft value={draft.first_name ?? ''} max={100} t={t} />
                  </div>
                  <div>
                    <label htmlFor={ids.last} className="block mb-1.5 text-[13px] font-semibold text-secondary">{t('settings.profile.lastName')}</label>
                    <input
                      id={ids.last}
                      type="text"
                      maxLength={100}
                      autoComplete="family-name"
                      placeholder={t('settings.profile.lastNamePlaceholder')}
                      value={draft.last_name ?? ''}
                      onChange={(e) => setDraftField('last_name', e.target.value)}
                      aria-describedby={groupError ? ids.groupError : undefined}
                      className={`${fieldClass} h-12 bg-field focus:bg-page text-base sm:text-[14px] font-medium`}
                    />
                    <CharsLeft value={draft.last_name ?? ''} max={100} t={t} />
                  </div>
                </div>
              </GroupEditor>
            </EditableRow>

            <EditableRow
              title={t('settings.profile.bio')}
              titleId={ids.bioTitle}
              value={saved.bio.trim() && <span className="whitespace-pre-line">{saved.bio}</span>}
              emptyLabel={emptyLabel}
              editing={editing === 'bio'}
              onEdit={() => startEdit('bio')}
              editLabel={editLabel}
              editAriaLabel={t('settings.profile.editAria', { what: t('settings.profile.bio') })}
              buttonRef={(el) => { editButtons.current.bio = el; }}
            >
              <GroupEditor
                onSubmit={saveEdit}
                onCancel={cancelEdit}
                saving={savingGroup}
                canSave={isDirty}
                error={groupError}
                errorId={ids.groupError}
                t={t}
              >
                <div>
                  <label htmlFor={ids.bio} className="sr-only">{t('settings.profile.bio')}</label>
                  <textarea
                    id={ids.bio}
                    rows={3}
                    maxLength={300}
                    autoFocus
                    placeholder={t('settings.profile.bioPlaceholder')}
                    value={draft.bio ?? ''}
                    onChange={(e) => setDraftField('bio', e.target.value)}
                    aria-describedby={groupError ? ids.groupError : undefined}
                    className={`${fieldClass} py-3 resize-none bg-field focus:bg-page text-base sm:text-[14px] font-medium leading-relaxed`}
                  />
                  <CharsLeft value={draft.bio ?? ''} max={300} t={t} />
                </div>
              </GroupEditor>
            </EditableRow>
          </Group>
        </div>

        {!isGuest && (
        <div id="settings-settle" className="scroll-mt-6">
        <Group title={t('settings.settle.title')} description={t('settings.settle.bankAccountHint')}>
          <EditableRow
            title={t('settings.settle.bankAccount')}
            titleId={ids.bankTitle}
            value={saved.bank_account && <span className="tabular-nums">{saved.bank_account}</span>}
            emptyLabel={t('settings.settle.empty')}
            editing={editing === 'bank'}
            onEdit={() => startEdit('bank')}
            editLabel={editLabel}
            editAriaLabel={t('settings.profile.editAria', { what: t('settings.settle.bankAccount') })}
            buttonRef={(el) => { editButtons.current.bank = el; }}
          >
            <GroupEditor
              onSubmit={saveEdit}
              onCancel={cancelEdit}
              saving={savingGroup}
              canSave={isDirty}
              error={groupError}
              errorId={ids.groupError}
              t={t}
            >
              <div>
                <label htmlFor={ids.bank} className="sr-only">{t('settings.settle.bankAccount')}</label>
                <input
                  id={ids.bank}
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  autoFocus
                  spellCheck={false}
                  maxLength={64}
                  placeholder={t('settings.settle.bankAccountPlaceholder')}
                  value={draft.bank_account ?? ''}
                  onChange={(e) => setDraftField('bank_account', e.target.value)}
                  aria-describedby={groupError ? ids.groupError : undefined}
                  className={`${fieldClass} h-12 sm:max-w-sm bg-field focus:bg-page text-base sm:text-[14px] font-medium tabular-nums`}
                />
              </div>
            </GroupEditor>
          </EditableRow>
        </Group>
        </div>
        )}

        <div id="settings-preferences" className="scroll-mt-6">
        <Group title={t('settings.preferences.title')}>
          <Row title={t('settings.currency.title')} titleId={ids.currency} hint={t('settings.currency.subtitle')}>
            <Segmented labelledBy={ids.currency} value={currency} options={currencyOptions} onChange={handleCurrencyChange} />
          </Row>
          <Row title={t('settings.appearance.title')} titleId={ids.theme} hint={t('settings.appearance.subtitle')}>
            <Segmented labelledBy={ids.theme} value={theme} options={themeOptions} onChange={setTheme} />
          </Row>
          <Row title={t('settings.language.title')} titleId={ids.language} hint={t('settings.language.subtitle')}>
            <Segmented labelledBy={ids.language} value={language} options={languageOptions} onChange={handleLanguageChange} />
          </Row>
        </Group>
        </div>

        {!isGuest && installMode !== 'unsupported' && (
          <div id="settings-app" className="scroll-mt-6">
          <Group title={t('pwa.settings.group')}>
            <Row title={t('pwa.settings.title')} hint={installMode === 'installed' ? t('pwa.settings.installedHint') : t('pwa.settings.hint')}>
              {installMode === 'installed' ? (
                <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-success">
                  <Check size={15} strokeWidth={2.5} aria-hidden="true" /> {t('pwa.settings.installed')}
                </p>
              ) : (
                <button type="button" onClick={() => startInstall('settings')} className={secondaryButtonClass}>
                  {t('pwa.menu')}
                </button>
              )}
            </Row>
          </Group>
          </div>
        )}

        {!isGuest && (
        <div id="settings-emails" className="scroll-mt-6">
          <Group
            title={t('settings.emails.title')}
            description={t('settings.emails.sentTo', { email: user?.email })}
          >
            {EMAIL_KINDS.map((kind) => (
              <Row
                key={kind}
                title={t(`settings.emails.${kind}`)}
                titleId={ids[kind]}
                hint={t(`settings.emails.${kind}Hint`)}
                hintId={ids[`${kind}Hint`]}
              >
                <Switch
                  checked={emails?.[kind] ?? true}
                  disabled={!emails}
                  onChange={(enabled) => handleEmailToggle(kind, enabled)}
                  labelledBy={ids[kind]}
                  describedBy={ids[`${kind}Hint`]}
                />
              </Row>
            ))}
          </Group>
          <p className="mt-2 px-1 text-[12px] font-medium text-muted">{t('settings.emails.note')}</p>
        </div>
        )}

        {!isGuest && (
        <div id="settings-account" className="scroll-mt-6">
        <Group title={t('settings.account.title')}>
          <EditableRow
            title={t('settings.account.email')}
            titleId={ids.emailTitle}
            value={<span className="break-all">{user?.email}</span>}
            editing={false}
            onEdit={() => setEmailDialogOpen(true)}
            editLabel={editLabel}
            editAriaLabel={t('settings.account.editEmail')}
            opensDialog
          />

          <div>
            <Row title={t('settings.password.title')} hint={t('settings.password.subtitle')}>
              {!pwdOpen && (
                <button type="button" onClick={() => setPwdOpen(true)} aria-expanded={false} className={secondaryButtonClass}>
                  {t('settings.password.open')}
                </button>
              )}
            </Row>
            <AnimatePresence initial={false}>
              {pwdOpen && (
                <motion.div
                  key="password-form"
                  initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                  animate={reduceMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
                  exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                  transition={{ duration: reduceMotion ? 0.12 : 0.32, ease: EASE_OUT }}
                  className="overflow-hidden"
                >
                  <form onSubmit={handlePwdSave} className="px-5 sm:px-6 pb-6 max-w-md space-y-4">
                    <PasswordField
                      id="settings-old-password"
                      label={t('settings.password.current')}
                      value={pwdForm.oldPassword}
                      onChange={(v) => handlePwdChange('oldPassword', v)}
                      autoComplete="current-password"
                      autoFocus
                      t={t}
                    />
                    <div>
                      <PasswordField
                        id="settings-new-password"
                        label={t('settings.password.new')}
                        value={pwdForm.newPassword}
                        onChange={(v) => handlePwdChange('newPassword', v)}
                        autoComplete="new-password"
                        describedBy={ids.pwdReqs}
                        t={t}
                      />
                      <ul id={ids.pwdReqs} aria-live="polite" className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
                        {pwdChecks.map(({ key, met }) => (
                          <li key={key} className={`inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors duration-200 ${met ? 'text-success' : 'text-secondary'}`}>
                            {met
                              ? <Check size={13} strokeWidth={3} aria-hidden="true" />
                              : <Circle size={11} strokeWidth={2.5} aria-hidden="true" />}
                            {t(`settings.password.req.${key}`)}
                            <span className="sr-only">: {t(met ? 'settings.password.reqMet' : 'settings.password.reqUnmet')}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <PasswordField
                      id="settings-confirm-password"
                      label={t('settings.password.confirm')}
                      value={pwdForm.confirmPassword}
                      onChange={(v) => handlePwdChange('confirmPassword', v)}
                      autoComplete="new-password"
                      invalid={pwdMismatch || Boolean(pwdError)}
                      describedBy={pwdError || pwdMismatch ? ids.pwdError : undefined}
                      t={t}
                    />

                    {(pwdError || pwdMismatch) && (
                      <p id={ids.pwdError} role="alert" className="flex items-start gap-1.5 text-[13px] font-semibold text-danger">
                        <AlertCircle size={15} strokeWidth={2.5} className="mt-px shrink-0" aria-hidden="true" />
                        {pwdError || t('settings.password.mismatch')}
                      </p>
                    )}

                    <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
                      <button type="button" onClick={closePassword} className={ghostButtonClass}>
                        {t('settings.password.cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={savingPwd || !pwdForm.oldPassword || !pwdForm.newPassword || !pwdForm.confirmPassword}
                        className={primaryButtonClass}
                      >
                        {savingPwd && <Loader2 size={15} strokeWidth={2.5} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                        {savingPwd ? t('settings.password.submitting') : t('settings.password.submit')}
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <Row title={t('settings.account.logout')} hint={t('settings.account.logoutHint')}>
            <button type="button" onClick={handleLogout} className={secondaryButtonClass}>
              {t('settings.account.logoutButton')}
            </button>
          </Row>

          <Row title={t('settings.delete.title')} hint={t('settings.delete.description')} align="start">
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="inline-flex items-center justify-center w-full sm:w-auto h-11 sm:h-10 px-4 rounded-soft border border-danger text-danger hover:bg-danger hover:text-on-accent text-[14px] font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
            >
              {t('settings.delete.button')}
            </button>
          </Row>
        </Group>
        </div>
        )}
        </div>
      </div>
    </div>
  );
};

export default Settings;
