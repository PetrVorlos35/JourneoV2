import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
// eslint-disable-next-line no-unused-vars -- motion.div v JSX
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Eye, EyeOff, Loader2, Mail, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import useSlideOverA11y from '../../hooks/useSlideOverA11y';
import OtpInput from '../auth/OtpInput';
import FieldError from '../auth/FieldError';
import { isValidEmail, formatCountdown, retryMinutes } from '../auth/authHelpers';

// Změna e-mailu ve dvou krocích: 1) nová adresa (+ současné heslo, pokud
// ho účet má), 2) kód poslaný na novou adresu. Na mobilu spodní panel,
// na počítači dialog — stejně jako DialogModal.

const fieldClass =
  'w-full h-12 rounded-control bg-field border px-3.5 text-primary placeholder:text-placeholder text-base sm:text-[14px] font-medium transition-[background-color,border-color,box-shadow] duration-200 hover:border-strong focus:bg-page focus:outline-none focus:ring-2';
const fieldState = (invalid) =>
  invalid
    ? 'border-red-500 focus:border-red-500 focus:ring-red-500/25'
    : 'border-default focus:border-blue-500/50 focus:ring-blue-500/25';

const primaryButtonClass =
  'inline-flex items-center justify-center gap-2 w-full sm:w-auto h-11 px-5 rounded-soft bg-accent hover:bg-accent-hover text-on-accent text-[14px] font-semibold shadow-glow transition-colors cursor-pointer disabled:bg-disabled disabled:text-disabled disabled:shadow-none disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2';
const ghostButtonClass =
  'inline-flex items-center justify-center w-full sm:w-auto h-11 px-4 rounded-soft text-[14px] font-semibold text-secondary hover:text-primary hover:bg-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';

const EmailChangeDialog = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const { user, confirmEmailChange } = useAuth();
  const reduceMotion = useReducedMotion();
  const ids = { title: useId(), email: useId(), emailError: useId(), password: useId(), passwordError: useId(), codeError: useId(), codeHint: useId(), general: useId() };

  const [step, setStep] = useState('form'); // form | code
  const [status, setStatus] = useState(null); // { hasPassword, expiresInMinutes } | null = načítá se
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null); // { email, expiresInMinutes }
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef(null);

  const close = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);
  const panelRef = useSlideOverA11y(isOpen, close);

  // Při každém otevření začni od prvního kroku a zjisti, jestli chtít heslo.
  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    setStep('form');
    setNewEmail('');
    setPassword('');
    setCode('');
    setErrors({});
    setSent(null);
    setStatus(null);
    api.auth.emailChangeStatus()
      .then((data) => { if (!cancelled) setStatus(data); })
      // Když se stav nenačte, chtěj heslo — server rozhodne stejně.
      .catch(() => { if (!cancelled) setStatus({ hasPassword: true, expiresInMinutes: 15 }); });
    return () => { cancelled = true; };
  }, [isOpen]);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setInterval(() => setResendIn((s) => (s > 1 ? s - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  // Chyba ze serveru → text u správného pole (nebo obecná hláška nahoře).
  const applyError = (err) => {
    const minutes = retryMinutes(err.retryAfter);
    switch (err.code) {
      case 'INVALID_EMAIL':
        return setErrors({ newEmail: t('settings.emailChange.errors.invalidEmail') });
      case 'SAME_EMAIL':
        return setErrors({ newEmail: t('settings.emailChange.errors.sameEmail') });
      case 'EMAIL_UNAVAILABLE':
        if (step === 'code') {
          setStep('form');
        }
        return setErrors({ newEmail: t('settings.emailChange.errors.unavailable') });
      case 'PASSWORD_REQUIRED':
        return setErrors({ password: t('settings.emailChange.errors.passwordRequired') });
      case 'WRONG_PASSWORD':
        setPassword('');
        return setErrors({ password: t('settings.emailChange.errors.wrongPassword') });
      case 'RATE_LIMITED':
        return setErrors({ general: t('settings.emailChange.errors.rateLimited', { count: minutes }) });
      case 'CODE_COOLDOWN':
        setResendIn(err.retryAfter || 30);
        return setErrors({ general: t('settings.emailChange.errors.cooldown', { time: formatCountdown(err.retryAfter || 30) }) });
      case 'INVALID_CODE':
        setCode('');
        requestAnimationFrame(() => codeRef.current?.focus());
        return setErrors({ code: t('settings.emailChange.errors.wrongCode') });
      case 'CODE_EXPIRED':
        setCode('');
        return setErrors({ code: t('settings.emailChange.errors.expiredCode') });
      case 'OTP_LOCKED':
        setCode('');
        return setErrors({ code: t('settings.emailChange.errors.locked', { count: minutes }) });
      case 'EMAIL_CHANGE_EXPIRED':
        setStep('form');
        return setErrors({ general: t('settings.emailChange.errors.requestExpired') });
      default:
        return setErrors({ general: err.message || t('settings.emailChange.errors.generic') });
    }
  };

  const validateEmail = (value) => {
    if (!value.trim()) return t('settings.emailChange.errors.emailRequired');
    if (!isValidEmail(value)) return t('settings.emailChange.errors.invalidEmail');
    if (value.trim().toLowerCase() === user?.email?.toLowerCase()) return t('settings.emailChange.errors.sameEmail');
    return '';
  };

  const handleRequest = async (e) => {
    e.preventDefault();
    const emailError = validateEmail(newEmail);
    const passwordError = status?.hasPassword && !password ? t('settings.emailChange.errors.passwordRequired') : '';
    if (emailError || passwordError) {
      setErrors({ newEmail: emailError, password: passwordError });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const data = await api.auth.requestEmailChange(newEmail.trim(), status?.hasPassword ? password : undefined);
      setSent({ email: data.email, expiresInMinutes: data.expiresInMinutes });
      setResendIn(data.resendAfter || 30);
      setCode('');
      setPassword('');
      setStep('code');
    } catch (err) {
      applyError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (e) => {
    e?.preventDefault();
    if (code.length !== 6) {
      setErrors({ code: t('settings.emailChange.errors.codeLength') });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      await confirmEmailChange(code);
      toast.success(t('settings.emailChange.success'));
      onClose();
    } catch (err) {
      applyError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (resendIn > 0 || busy) return;
    setBusy(true);
    setErrors({});
    try {
      const data = await api.auth.resendEmailChange();
      setSent({ email: data.email, expiresInMinutes: data.expiresInMinutes });
      setResendIn(data.resendAfter || 30);
      setCode('');
      toast.success(t('settings.emailChange.resent'));
      requestAnimationFrame(() => codeRef.current?.focus());
    } catch (err) {
      applyError(err);
    } finally {
      setBusy(false);
    }
  };

  const generalError = errors.general && (
    <p id={ids.general} role="alert" className="mb-4 p-3 rounded-soft bg-danger-wash text-danger text-[13px] font-semibold">
      {errors.general}
    </p>
  );

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div data-dialog-open="true" className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
            className="absolute inset-0 bg-black/20 dark:bg-black/60 backdrop-blur-md cursor-pointer"
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={ids.title}
            tabIndex={-1}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: '100%' }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: '100%' }}
            transition={reduceMotion ? { duration: 0.12 } : { type: 'spring', damping: 25, stiffness: 200 }}
            className="relative z-10 bg-page border border-subtle rounded-t-[2rem] sm:rounded-[2rem] w-full max-w-md max-h-[90dvh] overflow-y-auto custom-scrollbar p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-8 shadow-2xl focus:outline-none"
          >
            <button
              type="button"
              onClick={close}
              aria-label={t('common.close')}
              className="absolute top-4 right-4 w-11 h-11 bg-subtle rounded-full flex items-center justify-center text-muted hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
            >
              <X size={20} strokeWidth={2.5} aria-hidden="true" />
            </button>

            <div className="inline-flex p-3.5 rounded-2xl mb-5 bg-active text-accent">
              <Mail size={24} strokeWidth={2.25} aria-hidden="true" />
            </div>

            {step === 'form' ? (
              <form onSubmit={handleRequest} noValidate>
                <h2 id={ids.title} className="font-bold text-2xl tracking-tight text-primary mb-2 pr-12">
                  {t('settings.emailChange.title')}
                </h2>
                <p className="text-[14px] text-muted font-medium leading-relaxed mb-6">
                  {t('settings.emailChange.intro', { email: user?.email })}
                </p>

                {generalError}

                <div className="space-y-4">
                  <div>
                    <label htmlFor={ids.email} className="block mb-1.5 text-[13px] font-semibold text-secondary">
                      {t('settings.emailChange.newEmail')}
                    </label>
                    <input
                      id={ids.email}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={254}
                      placeholder={t('settings.emailChange.newEmailPlaceholder')}
                      value={newEmail}
                      onChange={(e) => {
                        setNewEmail(e.target.value);
                        if (errors.newEmail || errors.general) setErrors((prev) => ({ ...prev, newEmail: '', general: '' }));
                      }}
                      // Formát kontrolujeme až po opuštění pole, ne během psaní.
                      onBlur={() => {
                        if (newEmail.trim()) setErrors((prev) => ({ ...prev, newEmail: validateEmail(newEmail) }));
                      }}
                      aria-invalid={Boolean(errors.newEmail) || undefined}
                      aria-describedby={errors.newEmail ? ids.emailError : undefined}
                      className={`${fieldClass} ${fieldState(errors.newEmail)}`}
                    />
                    <FieldError id={ids.emailError} message={errors.newEmail} />
                  </div>

                  {status === null ? (
                    <div aria-hidden="true" className="space-y-2">
                      <div className="h-4 w-28 rounded bg-subtle animate-pulse motion-reduce:animate-none" />
                      <div className="h-12 rounded-control bg-subtle animate-pulse motion-reduce:animate-none" />
                    </div>
                  ) : status.hasPassword ? (
                    <div>
                      <label htmlFor={ids.password} className="block mb-1.5 text-[13px] font-semibold text-secondary">
                        {t('settings.emailChange.password')}
                      </label>
                      <div className="relative">
                        <input
                          id={ids.password}
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (errors.password) setErrors((prev) => ({ ...prev, password: '' }));
                          }}
                          aria-invalid={Boolean(errors.password) || undefined}
                          aria-describedby={errors.password ? ids.passwordError : undefined}
                          className={`${fieldClass} pr-12 ${fieldState(errors.password)}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? t('auth.password.hide') : t('auth.password.show')}
                          className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-control text-icon-muted hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
                        >
                          {showPassword ? <EyeOff size={16} strokeWidth={2.25} /> : <Eye size={16} strokeWidth={2.25} />}
                        </button>
                      </div>
                      <FieldError id={ids.passwordError} message={errors.password} />
                      {!errors.password && (
                        <p className="mt-1.5 text-[12px] font-medium text-muted">{t('settings.emailChange.passwordHint')}</p>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end pt-6">
                  <button type="button" onClick={close} className={ghostButtonClass}>
                    {t('settings.emailChange.cancel')}
                  </button>
                  <button type="submit" disabled={busy || status === null} className={primaryButtonClass}>
                    {busy && <Loader2 size={15} strokeWidth={2.5} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    {busy ? t('settings.emailChange.sending') : t('settings.emailChange.sendCode')}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirm} noValidate>
                <h2 id={ids.title} className="font-bold text-2xl tracking-tight text-primary mb-2 pr-12">
                  {t('settings.emailChange.codeTitle')}
                </h2>
                <p id={ids.codeHint} className="text-[14px] text-muted font-medium leading-relaxed mb-6">
                  {t('settings.emailChange.codeSentTo', { email: sent?.email, count: sent?.expiresInMinutes || 15 })}
                </p>

                {generalError}

                <OtpInput
                  value={code}
                  autoFocus
                  inputRef={codeRef}
                  disabled={busy}
                  invalid={Boolean(errors.code)}
                  describedBy={errors.code ? `${ids.codeError} ${ids.codeHint}` : ids.codeHint}
                  onChange={(val) => {
                    setCode(val);
                    if (errors.code || errors.general) setErrors({});
                  }}
                />
                <FieldError id={ids.codeError} message={errors.code} className="justify-center text-center" />

                <div className="mt-5 flex flex-col items-center gap-1">
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={busy || resendIn > 0}
                    className="min-h-11 px-3 text-[14px] font-semibold text-accent hover:underline underline-offset-2 disabled:text-muted disabled:no-underline disabled:cursor-not-allowed cursor-pointer tabular-nums"
                  >
                    {resendIn > 0
                      ? t('settings.emailChange.resendIn', { time: formatCountdown(resendIn) })
                      : t('settings.emailChange.resend')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setStep('form'); setErrors({}); setNewEmail(sent?.email || newEmail); }}
                    disabled={busy}
                    className="min-h-11 px-3 text-[13px] font-semibold text-secondary hover:text-primary cursor-pointer disabled:opacity-50"
                  >
                    {t('settings.emailChange.otherAddress')}
                  </button>
                </div>

                <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end pt-5">
                  <button type="button" onClick={close} className={ghostButtonClass}>
                    {t('settings.emailChange.cancel')}
                  </button>
                  <button type="submit" disabled={busy || code.length !== 6} className={primaryButtonClass}>
                    {busy && <Loader2 size={15} strokeWidth={2.5} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    {busy ? t('settings.emailChange.confirming') : t('settings.emailChange.confirm')}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default EmailChangeDialog;
