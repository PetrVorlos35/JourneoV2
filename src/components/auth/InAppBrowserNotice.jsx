import React, { useState } from 'react';
import { ExternalLink, Link2, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isIOS, openInSystemBrowser } from '../../utils/inAppBrowser';

/**
 * Místo tlačítka Google ve vestavěném prohlížeči (Instagram apod.).
 * Google tu přihlášení blokuje, tak nabídneme otevření v Safari / Chrome,
 * zkopírování odkazu a ruční návod pro případ, že otevření neprojde.
 */
const InAppBrowserNotice = () => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [tried, setTried] = useState(false);
  const browser = isIOS() ? 'Safari' : 'Chrome';

  const open = () => {
    setTried(true);
    openInSystemBrowser();
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* clipboard nedostupný – zbývá ruční návod */ }
  };

  return (
    <div className="rounded-2xl border border-gray-900/10 bg-gray-50 p-4 text-left" role="note">
      <p className="text-sm font-semibold text-gray-900">{t('auth.inApp.title')}</p>
      <p className="mt-1 text-[13px] leading-snug text-gray-600">{t('auth.inApp.body', { browser })}</p>

      <div className="mt-3 flex flex-col gap-2">
        <button
          type="button"
          onClick={open}
          className="w-full min-h-11 flex items-center justify-center gap-2 py-2.5 bg-white border border-gray-900/10 rounded-full text-sm font-semibold text-gray-900 hover:bg-gray-50 transition-all duration-300 shadow-sm active:scale-[0.98] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          <ExternalLink size={16} strokeWidth={2.25} aria-hidden="true" />
          <span>{t('auth.inApp.open', { browser })}</span>
        </button>
        <button
          type="button"
          onClick={copy}
          className="w-full min-h-11 flex items-center justify-center gap-2 py-2 text-[13px] font-semibold text-gray-600 hover:text-gray-900 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {copied ? <Check size={15} strokeWidth={2.5} aria-hidden="true" /> : <Link2 size={15} strokeWidth={2.25} aria-hidden="true" />}
          <span aria-live="polite">{copied ? t('auth.inApp.copied') : t('auth.inApp.copy')}</span>
        </button>
      </div>

      <p className={`mt-2 text-[12px] leading-snug ${tried ? 'text-gray-700 font-medium' : 'text-gray-500'}`}>
        {t('auth.inApp.manual', { browser })}
      </p>
    </div>
  );
};

export default InAppBrowserNotice;
