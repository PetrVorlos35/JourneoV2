// Vestavěné prohlížeče aplikací (Instagram, Facebook, TikTok…). Google v nich
// přihlášení blokuje (disallowed_useragent) a vyskakovací okna často nejdou,
// takže uživatele posíláme do Safari / Chrome.

const IN_APP_RE = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Messenger|musical_ly|BytedanceWebview|TikTok|Snapchat|LinkedInApp|Twitter|Line\/|MicroMessenger|Pinterest/i;

const ua = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent || '');

export const isInAppBrowser = () => IN_APP_RE.test(ua());

export const isIOS = () =>
  /iPhone|iPad|iPod/i.test(ua()) ||
  (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isAndroid = () => /Android/i.test(ua());

// Pokus otevřít aktuální stránku v systémovém prohlížeči.
// iOS 17+: schéma x-safari-https:// otevře Safari. Android: intent do Chrome.
// Nemusí projít všude, proto UI vždy ukazuje i ruční návod a kopírování odkazu.
export const openInSystemBrowser = (url = window.location.href) => {
  const { host, pathname, search, hash } = new URL(url);
  const rest = `${host}${pathname}${search}${hash}`;
  if (isIOS()) {
    window.location.href = `x-safari-https://${rest}`;
  } else if (isAndroid()) {
    window.location.href = `intent://${rest}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  } else {
    window.open(url, '_blank', 'noopener');
  }
};
