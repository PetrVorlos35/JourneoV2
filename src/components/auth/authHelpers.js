// Jednoduchá kontrola tvaru e-mailu (stejná jako na serveru) — přesnou
// adresu stejně ověří až kód v e-mailu.
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isValidEmail = (value) => EMAIL_RE.test(String(value || '').trim());

// „0:45“ pro odpočet do dalšího kódu.
export const formatCountdown = (seconds) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Sekundy z 429 (retryAfter) → celé minuty pro hlášku „zkuste to za 15 minut“.
export const retryMinutes = (seconds) => Math.max(1, Math.ceil((Number(seconds) || 15 * 60) / 60));
