export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:3001/api').replace(/\/$/, '');

function getToken() {
  return localStorage.getItem('journeo_token');
}

// Jazyk rozhraní pro nový účet (uloží se do nastavení při registraci).
const uiLanguage = () => ((localStorage.getItem('journeo_lang') || navigator.language || 'cs').slice(0, 2) === 'en' ? 'en' : 'cs');

// Zkušební režim: token hosta si držíme zvlášť, aby po registraci nebo
// přihlášení šly jeho výlety převést na skutečný účet (POST /auth/guest/claim).
export const GUEST_TOKEN_KEY = 'journeo_guest_token';
export const GUEST_UPSELL_EVENT = 'journeo:guest-upsell';
const GUEST_CODES = new Set(['GUEST_LOCKED', 'GUEST_TRIP_LIMIT', 'GUEST_EXPIRED']);

async function request(endpoint, options = {}) {
  const token = getToken();

  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  };

  const response = await fetch(`${API_BASE}${endpoint}`, config);

  // If 401 and not on auth endpoint, token is invalid – logout
  if (response.status === 401 && !endpoint.startsWith('/auth')) {
    const wasGuest = token && token === localStorage.getItem(GUEST_TOKEN_KEY);
    localStorage.removeItem('journeo_token');
    if (wasGuest) {
      // Zkouška i den na prohlížení skončily a účet je pryč.
      localStorage.removeItem(GUEST_TOKEN_KEY);
      window.location.href = '/?trial=ended';
    } else {
      window.location.href = '/auth';
    }
    throw new Error('Session expired');
  }

  const data = await response.json();

  // Host narazil na zamčenou funkci, limit výletů nebo konec zkoušky —
  // nabídku registrace ukáže GuestUpsellSheet, ať to řeší jedno místo.
  if (response.status === 403 && GUEST_CODES.has(data.code)) {
    window.dispatchEvent(new CustomEvent(GUEST_UPSELL_EVENT, { detail: { reason: data.code } }));
  }

  if (!response.ok) {
    const error = new Error(data.error || 'Něco se pokazilo.');
    error.status = response.status;
    // 429 = rate limit; preferuj retryAfter z těla, jinak hlavičku Retry-After
    const headerRetry = Number(response.headers.get('Retry-After')) || null;
    error.retryAfter = data.retryAfter ?? headerRetry;
    error.needsVerification = !!data.needsVerification;
    // 409 TRIP_CONFLICT nese aktuální stav výletu ze serveru
    error.code = data.code;
    // Pole formuláře, ke kterému se chyba vztahuje (newEmail, password…)
    error.field = data.field;
    error.trip = data.trip;
    throw error;
  }

  return data;
}

// ── Nahrávání souborů (profilovka, obálka) ──────────────────
// XHR místo fetch kvůli průběhu nahrávání (fetch upload progress neumí).
// Chyby mají stejný tvar jako u request(): { message, status, code }.
function upload(endpoint, formData, { onProgress } = {}) {
  const token = getToken();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${endpoint}`);
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.responseType = 'json';
    if (onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      };
    }
    xhr.onload = () => {
      const data = xhr.response || {};
      if (xhr.status === 403 && GUEST_CODES.has(data.code)) {
        window.dispatchEvent(new CustomEvent(GUEST_UPSELL_EVENT, { detail: { reason: data.code } }));
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      const error = new Error(data.error || 'Něco se pokazilo.');
      error.status = xhr.status;
      error.code = data.code || (xhr.status === 413 ? 'FILE_TOO_LARGE' : undefined);
      error.retryAfter = data.retryAfter ?? null;
      reject(error);
    };
    xhr.onerror = () => {
      const error = new Error('Nepodařilo se spojit se serverem.');
      error.code = 'NETWORK';
      reject(error);
    };
    xhr.send(formData);
  });
}

const imageForm = (file, fields = {}) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value != null) form.append(key, String(value));
  }
  form.append('file', file, file.name || 'photo.jpg');
  return form;
};

// ── Auth ────────────────────────────────────────────────────
export const api = {
  auth: {
    checkEmail: (email) =>
      request('/auth/check-email', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),

    register: (firstName, lastName, email, password) =>
      request('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ first_name: firstName, last_name: lastName, email, password, language: uiLanguage() }),
      }),

    verify: (email, code) =>
      request('/auth/verify', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      }),

    resendOtp: (email) =>
      request('/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),

    forgotPassword: (email) =>
      request('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),

    verifyResetCode: (email, code) =>
      request('/auth/verify-reset-code', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      }),

    resetPassword: (email, code, newPassword) =>
      request('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code, new_password: newPassword }),
      }),

    changePassword: (oldPassword, newPassword) =>
      request('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      }),

    deleteAccount: (confirmEmail) =>
      request('/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirm_email: confirmEmail }),
      }),

    login: (email, password) =>
      request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
      
    googleLogin: (accessToken) =>
      request('/auth/google', {
        method: 'POST',
        body: JSON.stringify({ access_token: accessToken, language: uiLanguage() }),
      }),

    me: () => request('/auth/me'),

    startGuest: (language, sample = true) =>
      request('/auth/guest', {
        method: 'POST',
        body: JSON.stringify({ language, sample }),
      }),

    claimGuest: (guestToken) =>
      request('/auth/guest/claim', {
        method: 'POST',
        body: JSON.stringify({ guestToken }),
      }),
    updateProfile: (profileData) =>
      request('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(profileData),
      }),

    // Změna e-mailu: kód chodí na novou adresu, potvrzení vrací nový token.
    emailChangeStatus: () => request('/auth/email-change'),

    requestEmailChange: (newEmail, password) =>
      request('/auth/email-change/request', {
        method: 'POST',
        body: JSON.stringify({ newEmail, password: password || undefined }),
      }),

    resendEmailChange: () =>
      request('/auth/email-change/resend', { method: 'POST', body: '{}' }),

    confirmEmailChange: (code) =>
      request('/auth/email-change/confirm', {
        method: 'POST',
        body: JSON.stringify({ code }),
      }),
  },

  // ── Trips ───────────────────────────────────────────────────
  trips: {
    getAll: () => request('/trips'),

    // focus = { focusX, focusY } v procentech (bod zaostření obálky)
    uploadCover: (tripId, file, focus, opts) => upload(`/trips/${tripId}/cover`, imageForm(file, focus), opts),

    setCoverFocus: (tripId, focus) =>
      request(`/trips/${tripId}/cover`, { method: 'PATCH', body: JSON.stringify(focus) }),

    setCoverPreset: (tripId, preset) =>
      request(`/trips/${tripId}/cover/preset`, { method: 'PUT', body: JSON.stringify({ preset }) }),
    removeCover: (tripId) => request(`/trips/${tripId}/cover`, { method: 'DELETE' }),

    create: (tripData) =>
      request('/trips', {
        method: 'POST',
        body: JSON.stringify(tripData),
      }),

    update: (id, tripData) =>
      request(`/trips/${id}`, {
        method: 'PUT',
        body: JSON.stringify(tripData),
      }),

    // Soft delete — the trip moves to the trash and can be restored for 30 days
    delete: (id) =>
      request(`/trips/${id}`, {
        method: 'DELETE',
      }),

    restore: (id) =>
      request(`/trips/${id}/restore`, { method: 'POST' }),

    getTrash: () => request('/trips/trash'),

    deleteForever: (id) =>
      request(`/trips/${id}/permanent`, { method: 'DELETE' }),

    emptyTrash: () => request('/trips/trash', { method: 'DELETE' }),

    getCollaborators: (id) => request(`/trips/${id}/collaborators`),

    getBalances: (id) => request(`/trips/${id}/balances`),

    // Settle-up rollup across every trip the user takes part in — used by
    // the dashboard overview. Can't be derived from getAll(), which doesn't
    // carry recorded settlements.
    balancesSummary: () => request('/trips/balances-summary'),

    settle: (id, payload) =>
      request(`/trips/${id}/settle`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    share: (id, userId, role) =>
      request(`/trips/${id}/share`, {
        method: 'POST',
        body: JSON.stringify({ userId, role }),
      }),

    updateShare: (id, userId, role) =>
      request(`/trips/${id}/share/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }),

    removeShare: (id, userId) =>
      request(`/trips/${id}/share/${userId}`, { method: 'DELETE' }),

    generateShareLink: (id) =>
      request(`/trips/${id}/share-link`, { method: 'POST' }),

    revokeShareLink: (id) =>
      request(`/trips/${id}/share-link`, { method: 'DELETE' }),

    // Zvací odkaz /join/:token: kdo ho přijme, je editor. POST vrátí
    // existující odkaz, nebo ho založí.
    getInviteLink: (id) =>
      request(`/trips/${id}/invite-link`, { method: 'POST' }),

    revokeInviteLink: (id) =>
      request(`/trips/${id}/invite-link`, { method: 'DELETE' }),

    join: (token) =>
      request(`/trips/join/${token}`, { method: 'POST' }),

    // Zkopíruje veřejně sdílený výlet do vlastního účtu.
    copyFromShare: (shareToken) =>
      request(`/trips/copy/${shareToken}`, { method: 'POST' }),

    // Změna měny výletu; s convert: true se přepočtou všechny částky.
    changeCurrency: (id, payload) =>
      request(`/trips/${id}/currency`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },

  // ── Places (mapa) ──────────────────────────────────────────
  places: {
    // filters: { tripId, status, category }
    getAll: (filters = {}) => {
      const params = new URLSearchParams(
        Object.entries(filters).filter(([, v]) => v != null && v !== '')
      );
      const query = params.toString();
      return request(`/places${query ? `?${query}` : ''}`);
    },

    create: (place) =>
      request('/places', {
        method: 'POST',
        body: JSON.stringify(place),
      }),

    update: (id, place) =>
      request(`/places/${id}`, {
        method: 'PUT',
        body: JSON.stringify(place),
      }),

    remove: (id) => request(`/places/${id}`, { method: 'DELETE' }),

    // Geokóduje textové lokace u dnů výletu a založí z nich místa.
    // Idempotentní; při dlouhém výletu vrací `remaining` > 0 a je
    // potřeba zavolat znovu.
    importItinerary: (tripId, lang) =>
      request(`/places/import-itinerary/${tripId}`, {
        method: 'POST',
        body: JSON.stringify({ lang }),
      }),

    stats: () => request('/places/stats'),
  },

  // ── Geo (proxy na Nominatim s cache) ───────────────────────
  geo: {
    search: (query, lang) =>
      request(`/geo/search?q=${encodeURIComponent(query)}&lang=${encodeURIComponent(lang || 'cs')}`),

    reverse: (lat, lng, lang) =>
      request(`/geo/reverse?lat=${lat}&lng=${lng}&lang=${encodeURIComponent(lang || 'cs')}`),
  },

  // ── Public (no auth) ───────────────────────────────────────
  public: {
    getTrip: async (token) => {
      const res = await fetch(`${API_BASE}/public/trips/${token}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Nepodařilo se načíst výlet.');
      return data;
    },

    getInvite: async (token) => {
      const res = await fetch(`${API_BASE}/public/invite/${token}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Nepodařilo se načíst pozvánku.');
      return data;
    },
  },

  // ── Settings ────────────────────────────────────────────────
  settings: {
    get: () => request('/settings'),

    // Kurz ECB k datu výdaje (bez data poslední vyhlášený).
    getExchangeRate: (from, to, date) =>
      request(`/settings/exchange-rate?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${date ? `&date=${encodeURIComponent(date)}` : ''}`),

    // Poslední kurzy všech měn vůči hlavní měně (souhrny napříč výlety).
    getExchangeRates: (base) =>
      request(`/settings/exchange-rates?base=${encodeURIComponent(base)}`),

    update: (settings) =>
      request('/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      }),
  },

  // ── Friends ────────────────────────────────────────────────
  friends: {
    getAll: () => request('/friends'),

    getRequests: () => request('/friends/requests'),

    sendRequest: (addresseeId) =>
      request('/friends/request', {
        method: 'POST',
        body: JSON.stringify({ addresseeId }),
      }),

    accept: (friendshipId) =>
      request(`/friends/${friendshipId}/accept`, { method: 'PUT' }),

    decline: (friendshipId) =>
      request(`/friends/${friendshipId}/decline`, { method: 'PUT' }),

    remove: (friendshipId) =>
      request(`/friends/${friendshipId}`, { method: 'DELETE' }),

    search: (query) => request(`/friends/search?q=${encodeURIComponent(query)}`),

    getStatus: (userId) => request(`/friends/status/${userId}`),

    getInviteLink: () => request('/friends/invite/me'),

    regenerateInviteLink: () =>
      request('/friends/invite/regenerate', { method: 'POST' }),

    getInvitePreview: (token) => request(`/friends/invite/${token}`),

    acceptInvite: (token) =>
      request(`/friends/invite/${token}/accept`, { method: 'POST' }),
  },

  // ── Profile (guarded) ─────────────────────────────────────
  profile: {
    get: (userId) => request(`/profile/${userId}`),

    // crop = { cropX, cropY, cropWidth } v procentech obrázku
    uploadAvatar: (file, crop, opts) => upload('/profile/avatar', imageForm(file, crop), opts),

    importGoogleAvatar: () => request('/profile/avatar/google', { method: 'POST' }),

    removeAvatar: () => request('/profile/avatar', { method: 'DELETE' }),

    getTrip: (userId, tripId) => request(`/profile/${userId}/trip/${tripId}`),
  },

  // ── Votes ──────────────────────────────────────────────────
  votes: {
    cast: (tripId, value) =>
      request('/votes', {
        method: 'POST',
        body: JSON.stringify({ tripId, value }),
      }),

    remove: (tripId) =>
      request(`/votes/${tripId}`, { method: 'DELETE' }),

    get: (tripId) => request(`/votes/${tripId}`),
  },

  // ── Notifications ──────────────────────────────────────────
  notifications: {
    getAll: () => request('/notifications'),

    markRead: (id) =>
      request(`/notifications/${id}/read`, { method: 'PUT' }),

    markAllRead: () =>
      request('/notifications/read-all', { method: 'PUT' }),

    getUnreadCount: () => request('/notifications/unread-count'),
  },

  // ── Stats (Analytics) ──────────────────────────────────────
  stats: {
    get: () => request('/stats'),
  },

  // ── Admin ──────────────────────────────────────────────────
  admin: {
    dashboard: () => request('/admin/dashboard'),

    getUsers: (params = {}) => request(`/admin/users?${new URLSearchParams(params)}`),

    getUser: (id) => request(`/admin/users/${id}`),

    updateUserRole: (id, role) =>
      request(`/admin/users/${id}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }),

    deleteUser: (id) =>
      request(`/admin/users/${id}`, { method: 'DELETE' }),

    getTrips: (params = {}) => request(`/admin/trips?${new URLSearchParams(params)}`),

    getTrip: (id) => request(`/admin/trips/${id}`),

    deleteTrip: (id) =>
      request(`/admin/trips/${id}`, { method: 'DELETE' }),

    analytics: (days = 30) => request(`/admin/analytics?days=${days}`),

    analyticsLive: () => request('/admin/analytics/live'),

    getUserActivity: (id) => request(`/admin/users/${id}/activity`),

    errors: (status = 'open') => request(`/admin/errors?status=${status}`),

    resolveError: (id, resolved) =>
      request(`/admin/errors/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ resolved }),
      }),
  },
};

export default api;
