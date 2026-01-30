(() => {
  function registerServiceWorker() {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;
    if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => null);
    });
  }

  function ensureManifestLink() {
    try {
      if (typeof document === 'undefined') return;
      if (document.querySelector('link[rel="manifest"]')) return;
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/manifest.webmanifest';
      document.head.appendChild(link);
    } catch {
      // ignore
    }
  }

  registerServiceWorker();
  ensureManifestLink();

  function runtimeConfig() {
    const value = typeof window !== 'undefined' ? window.__WLM_CONFIG__ : null;
    return value && typeof value === 'object' ? value : {};
  }

  function apiBaseUrl() {
    const base = String(runtimeConfig().API_BASE_URL || '').trim().replace(/\/+$/, '');
    return base || '';
  }

  function toApiUrl(path) {
    const raw = String(path || '');
    if (!raw) return raw;
    if (/^https?:\/\//i.test(raw)) return raw;
    const base = apiBaseUrl();
    if (!base) return raw;
    if (raw.startsWith('/api/') || raw === '/api') return `${base}${raw}`;
    return raw;
  }

  const storageKeys = {
    accessToken: 'wlm.supabase.access_token',
    refreshToken: 'wlm.supabase.refresh_token',
    expiresAtMs: 'wlm.supabase.expires_at_ms',
    userEmail: 'wlm.supabase.user_email',
    cacheDbVersion: 'wlm.cache.db_version',
    deviceId: 'wlm.device_id',
    pinHash: 'wlm.privacy.pin_hash',
    pinUnlocked: 'wlm.privacy.unlocked',
  };

  const routes = {
    home: '/index.html',
    trends: '/trends.html',
    history: '/history.html',
    profile: '/profile.html',
    record: '/record.html',
    reminders: '/reminders.html',
    aiReport: '/ai-report.html',
    fiber: '/fiber.html',
    settings: '/settings.html',
    login: '/login.html',
    about: '/about.html',
    badges: '/badges.html',
    fiberFavorites: '/fiber-favorites.html',
  };

  const fiberStorage = {
    favorites: 'wlm.fiber.favorites',
  };

  const navLabelRoutes = {
    '首页': routes.home,
    '趋势': routes.trends,
    '历史': routes.history,
    '我的': routes.profile,
    '记录': routes.record,
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const page = (() => {
    const name = window.location.pathname.split('/').pop();
    return name || 'index.html';
  })();

  const normalizeText = (value) => (value || '').replace(/\s+/g, '');
  const escapeHtml = (value) =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  function getIconName(span) {
    const value = span?.dataset?.wlmIconName || span?.dataset?.iconName || span?.textContent;
    return String(value || '').trim();
  }

  function isOffline() {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  function requireOnlineForWrite() {
    if (!isOffline()) return true;
    showToast('离线只读');
    return false;
  }

  function ensureDeviceId() {
    let value = localStorage.getItem(storageKeys.deviceId);
    if (!value) {
      value = `web_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
      localStorage.setItem(storageKeys.deviceId, value);
    }
    return value;
  }

  function base64UrlDecode(value) {
    try {
      const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
      return atob(padded);
    } catch {
      return null;
    }
  }

  function decodeJwtPayload(token) {
    try {
      const parts = String(token || '').split('.');
      if (parts.length < 2) return null;
      const json = base64UrlDecode(parts[1]);
      return json ? JSON.parse(json) : null;
    } catch {
      return null;
    }
  }

  function cacheScopeKey() {
    const token = localStorage.getItem(storageKeys.accessToken);
    const payload = token ? decodeJwtPayload(token) : null;
    const userId = payload?.sub ? String(payload.sub) : null;
    const deviceId = ensureDeviceId();
    return userId ? `u:${userId}` : `d:${deviceId}`;
  }

  let cacheDbPromise = null;
  function openCacheDb() {
    if (cacheDbPromise) return cacheDbPromise;
    cacheDbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB not available'));
        return;
      }
      const request = indexedDB.open('wlm-cache', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv', { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Failed to open cache db'));
    });
    return cacheDbPromise;
  }

  async function cacheGet(key) {
    try {
      const db = await openCacheDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readonly');
        const store = tx.objectStore('kv');
        const request = store.get(key);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error('Cache read failed'));
      });
    } catch {
      try {
        const raw = localStorage.getItem(`wlm.cache.${key}`);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }
  }

  async function cacheSet(key, value) {
    const entry = { key, value, updatedAtMs: Date.now() };
    try {
      const db = await openCacheDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Cache write failed'));
        tx.objectStore('kv').put(entry);
      });
      return;
    } catch {
      try {
        localStorage.setItem(`wlm.cache.${key}`, JSON.stringify(entry));
      } catch {
        // ignore
      }
    }
  }

  function cacheKeyFor(method, path) {
    return `${cacheScopeKey()} ${String(method || 'GET').toUpperCase()} ${String(path || '')}`;
  }

  function ensureOfflineBanner() {
    if (document.getElementById('wlm-offline-banner')) return;
    const banner = document.createElement('div');
    banner.id = 'wlm-offline-banner';
    banner.textContent = '离线模式 · 仅显示缓存数据';
    banner.style.cssText = [
      'position:fixed',
      'top:0',
      'left:0',
      'right:0',
      'z-index:99999',
      'background:rgba(17,24,19,0.92)',
      'backdrop-filter:blur(10px)',
      'color:#fff',
      'font-size:12px',
      'font-weight:800',
      'letter-spacing:0.2px',
      'text-align:center',
      'padding:7px 10px',
      'display:none',
      'pointer-events:none',
    ].join(';');
    document.body.appendChild(banner);

    const sync = () => {
      banner.style.display = isOffline() ? 'block' : 'none';
    };
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    sync();
  }

  function ensureIconStyles() {
    if (document.getElementById('wlm-icon-style')) return;
    const style = document.createElement('style');
    style.id = 'wlm-icon-style';
    style.textContent = `
      .material-symbols-outlined { display:inline-flex; align-items:center; justify-content:center; line-height:1; }
      .material-symbols-outlined > svg { width:1em; height:1em; display:block; }
    `;
    document.head.appendChild(style);
  }

  function iconSvg(name) {
    const n = String(name || '').trim();
    const common = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
    const paths = {
      arrow_back_ios_new: `<polyline ${common} points="15 18 9 12 15 6" />`,
      arrow_back: `<line ${common} x1="19" y1="12" x2="5" y2="12" /><polyline ${common} points="12 19 5 12 12 5" />`,
      chevron_left: `<polyline ${common} points="15 18 9 12 15 6" />`,
      chevron_right: `<polyline ${common} points="9 18 15 12 9 6" />`,
      arrow_forward: `<line ${common} x1="5" y1="12" x2="19" y2="12" /><polyline ${common} points="12 5 19 12 12 19" />`,

      home: `<path ${common} d="M3 11l9-8 9 8" /><path ${common} d="M5 10v10h14V10" />`,
      history: `<circle ${common} cx="12" cy="12" r="9" /><path ${common} d="M12 7v6l3 2" />`,
      person: `<path ${common} d="M20 21a8 8 0 0 0-16 0" /><circle ${common} cx="12" cy="8" r="4" />`,
      settings: `<circle ${common} cx="12" cy="12" r="3" /><path ${common} d="M19.4 15a7.8 7.8 0 0 0 .1-6l-2.1.6a6 6 0 0 0-1.3-1.3l.6-2.1a7.8 7.8 0 0 0-6-.1l.6 2.1a6 6 0 0 0-1.3 1.3L6 8.9a7.8 7.8 0 0 0-.1 6l2.1-.6a6 6 0 0 0 1.3 1.3l-.6 2.1a7.8 7.8 0 0 0 6 .1l-.6-2.1a6 6 0 0 0 1.3-1.3z" />`,
      notifications: `<path ${common} d="M18 8a6 6 0 10-12 0c0 7-3 7-3 7h18s-3 0-3-7" /><path ${common} d="M13.7 21a2 2 0 0 1-3.4 0" />`,
      notifications_active: `<path ${common} d="M18 8a6 6 0 10-12 0c0 7-3 7-3 7h18s-3 0-3-7" /><path ${common} d="M13.7 21a2 2 0 0 1-3.4 0" /><path ${common} d="M4 4l1 1" /><path ${common} d="M20 4l-1 1" />`,

      show_chart: `<path ${common} d="M4 16l6-6 4 4 6-8" /><path ${common} d="M4 20h16" />`,
      insights: `<path ${common} d="M4 16l6-6 4 4 6-8" /><path ${common} d="M4 20h16" />`,
      analytics: `<path ${common} d="M4 20V10" /><path ${common} d="M10 20V4" /><path ${common} d="M16 20v-8" /><path ${common} d="M22 20H2" />`,
      bar_chart: `<path ${common} d="M4 20V10" /><path ${common} d="M10 20V4" /><path ${common} d="M16 20v-8" /><path ${common} d="M22 20H2" />`,
      auto_graph: `<path ${common} d="M4 16l5-5 4 4 7-9" /><path ${common} d="M4 20h16" />`,
      leaderboard: `<path ${common} d="M4 20V10" /><path ${common} d="M10 20v-6" /><path ${common} d="M16 20V6" /><path ${common} d="M22 20H2" />`,
      monitoring: `<path ${common} d="M4 12h3l2 6 4-12 2 6h5" /><path ${common} d="M4 20h16" />`,

      alarm: `<circle ${common} cx="12" cy="13" r="8" /><path ${common} d="M12 9v4l3 2" /><path ${common} d="M5 3l3 3" /><path ${common} d="M19 3l-3 3" />`,
      calendar_today: `<rect ${common} x="3" y="4" width="18" height="18" rx="2" /><path ${common} d="M16 2v4" /><path ${common} d="M8 2v4" /><path ${common} d="M3 10h18" />`,
      calendar_month: `<rect ${common} x="3" y="4" width="18" height="18" rx="2" /><path ${common} d="M16 2v4" /><path ${common} d="M8 2v4" /><path ${common} d="M3 10h18" />`,
      schedule: `<circle ${common} cx="12" cy="12" r="9" /><path ${common} d="M12 7v6l3 2" />`,
      hourglass_empty: `<path ${common} d="M6 2h12" /><path ${common} d="M6 22h12" /><path ${common} d="M8 2v6l4 4 4-4V2" /><path ${common} d="M16 22v-6l-4-4-4 4v6" />`,
      unfold_more: `<polyline ${common} points="7 10 12 5 17 10" /><polyline ${common} points="7 14 12 19 17 14" />`,

      lock: `<rect ${common} x="5" y="11" width="14" height="10" rx="2" /><path ${common} d="M8 11V8a4 4 0 0 1 8 0v3" />`,
      cloud_sync: `<path ${common} d="M7 18a4 4 0 0 1 .6-8 5 5 0 0 1 9.8 1.2A3.5 3.5 0 1 1 18 18H7z" /><path ${common} d="M10 14l-2 2 2 2" /><path ${common} d="M14 18l2-2-2-2" />`,
      download: `<path ${common} d="M12 3v12" /><polyline ${common} points="7 10 12 15 17 10" /><path ${common} d="M5 21h14" />`,
      info: `<circle ${common} cx="12" cy="12" r="10" /><path ${common} d="M12 10v6" /><path ${common} d="M12 7h.01" />`,
      share: `<path ${common} d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><polyline ${common} points="16 6 12 2 8 6" /><path ${common} d="M12 2v13" />`,
      ios_share: `<path ${common} d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><polyline ${common} points="16 6 12 2 8 6" /><path ${common} d="M12 2v13" />`,
      more_horiz: `<circle cx="6" cy="12" r="1.6" fill="currentColor" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /><circle cx="18" cy="12" r="1.6" fill="currentColor" />`,

      favorite: `<path ${common} d="M12 21s-7-4.4-9.5-8.3C.6 9.6 2.2 6.5 5.5 6.1c1.7-.2 3.2.6 4.1 1.8.9-1.2 2.4-2 4.1-1.8 3.3.4 4.9 3.5 3 6.6C19 16.6 12 21 12 21z" />`,
      star: `<path ${common} d="M12 2l3 7h7l-5.5 4 2.2 7L12 16l-6.7 4 2.2-7L2 9h7z" />`,
      star_shine: `<path ${common} d="M12 2l3 7h7l-5.5 4 2.2 7L12 16l-6.7 4 2.2-7L2 9h7z" />`,
      check: `<polyline ${common} points="20 6 9 17 4 12" />`,
      check_circle: `<circle ${common} cx="12" cy="12" r="10" /><polyline ${common} points="16 8 11 13 8 10" />`,
      delete: `<polyline ${common} points="3 6 5 6 21 6" /><path ${common} d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path ${common} d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />`,
      chat_bubble_outline: `<path ${common} d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />`,
      update: `<path ${common} d="M21 12a9 9 0 0 0-15.4-6.4" /><polyline ${common} points="3 4 5.6 5.6 4 8" /><path ${common} d="M3 12a9 9 0 0 0 15.4 6.4" /><polyline ${common} points="21 20 18.4 18.4 20 16" />`,
      water_drop: `<path ${common} d="M12 2s-6 7-6 12a6 6 0 0 0 12 0c0-5-6-12-6-12z" />`,
      temp_preferences_eco: `<path ${common} d="M12 22c4 0 7-3 7-7 0-3-2-6-5-7-1-4-7-5-10-1-2 3-1 8 2 10 1 3 3 5 6 5z" />`,
      auto_awesome: `<path ${common} d="M12 2l1.2 4.2L17 7.5l-3.8 1.3L12 13l-1.2-4.2L7 7.5l3.8-1.3z" /><path ${common} d="M5 14l.7 2.4L8 17l-2.3.6L5 20l-.7-2.4L2 17l2.3-.6z" /><path ${common} d="M18 14l.7 2.4L21 17l-2.3.6L18 20l-.7-2.4L15 17l2.3-.6z" />`,
      psychology: `<circle ${common} cx="12" cy="10" r="5" /><path ${common} d="M9 21c0-2 1-4 3-4s3 2 3 4" />`,
      sentiment_very_satisfied: `<circle ${common} cx="12" cy="12" r="10" /><path ${common} d="M8 10h.01" /><path ${common} d="M16 10h.01" /><path ${common} d="M8 15c1.2 1.6 2.8 2.5 4 2.5s2.8-.9 4-2.5" />`,
    };

    const body = paths[n] || `<circle ${common} cx="12" cy="12" r="9" />`;
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }

  function replaceMaterialIcons() {
    ensureIconStyles();
    $$('span.material-symbols-outlined').forEach((span) => {
      if (span.dataset && span.dataset.wlmIconRendered === '1') return;
      const name = getIconName(span);
      if (!name) return;
      if (span.dataset) span.dataset.wlmIconName = name;
      if (span.dataset) span.dataset.wlmIconRendered = '1';
      span.innerHTML = iconSvg(name);
    });
  }

  let iconObserverStarted = false;
  function startIconObserver() {
    if (iconObserverStarted) return;
    iconObserverStarted = true;
    if (typeof MutationObserver === 'undefined') return;

    let scheduled = false;
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        replaceMaterialIcons();
      });
    };

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type !== 'childList') continue;
        if (mutation.addedNodes && mutation.addedNodes.length) {
          schedule();
          break;
        }
      }
    });
    observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
  }

  function clearSupabaseSession() {
    localStorage.removeItem(storageKeys.accessToken);
    localStorage.removeItem(storageKeys.refreshToken);
    localStorage.removeItem(storageKeys.expiresAtMs);
    localStorage.removeItem(storageKeys.userEmail);
  }

  function setSupabaseSession(session) {
    if (!session || typeof session !== 'object') return;
    if (session.access_token) localStorage.setItem(storageKeys.accessToken, String(session.access_token));
    if (session.refresh_token) localStorage.setItem(storageKeys.refreshToken, String(session.refresh_token));

    const expiresAtMs = (() => {
      const explicitSeconds = Number(session.expires_at);
      if (Number.isFinite(explicitSeconds) && explicitSeconds > 0) return explicitSeconds * 1000;
      const expiresIn = Number(session.expires_in);
      if (Number.isFinite(expiresIn) && expiresIn > 0) return Date.now() + expiresIn * 1000;
      return null;
    })();
    if (expiresAtMs) localStorage.setItem(storageKeys.expiresAtMs, String(expiresAtMs));
  }

  function supabaseTokenExpiresSoon({ minTtlMs = 60_000 } = {}) {
    const raw = localStorage.getItem(storageKeys.expiresAtMs);
    const expiresAtMs = raw ? Number(raw) : NaN;
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= 0) return false;
    return expiresAtMs - Date.now() <= minTtlMs;
  }

  let refreshSessionPromise = null;
  async function refreshSupabaseSession() {
    const refreshToken = localStorage.getItem(storageKeys.refreshToken);
    if (!refreshToken) throw new Error('Missing refresh token');
    if (refreshSessionPromise) return refreshSessionPromise;

    refreshSessionPromise = (async () => {
      const response = await fetch(toApiUrl('/api/supabase/refresh'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Refresh failed (${response.status})`);
      }
      const session = await response.json();
      if (session?.access_token) {
        setSupabaseSession(session);
        return session;
      }
      throw new Error('Refresh failed');
    })()
      .catch((error) => {
        if (!isOffline()) {
          clearSupabaseSession();
        }
        throw error;
      })
      .finally(() => {
        refreshSessionPromise = null;
      });

    return refreshSessionPromise;
  }

  async function ensureValidSupabaseSession() {
    const token = localStorage.getItem(storageKeys.accessToken);
    if (!token) return null;
    if (!supabaseTokenExpiresSoon()) return token;
    await refreshSupabaseSession().catch(() => null);
    return localStorage.getItem(storageKeys.accessToken);
  }

  async function apiRequestNoAuth(path, options = {}) {
    const config = { ...options, headers: { ...(options.headers || {}) } };
    config.headers['X-Device-Id'] = ensureDeviceId();
    if (options.body !== undefined) {
      config.headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(toApiUrl(path), config);
    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `Request failed (${response.status})`);
    }
    if (response.status === 204) return null;
    return response.json();
  }

  async function apiRequest(path, options = {}, { retried = false } = {}) {
    ensureOfflineBanner();

    const method = String(options.method || 'GET').toUpperCase();
    const shouldCache = method === 'GET' && String(path || '').startsWith('/api/');
    const key = shouldCache ? cacheKeyFor(method, path) : null;

    if (shouldCache && isOffline()) {
      const cached = await cacheGet(key);
      if (cached && cached.value !== undefined) return cached.value;
      throw new Error('Offline and no cache');
    }

    await ensureValidSupabaseSession().catch(() => null);

    const config = { ...options, headers: { ...(options.headers || {}) } };
    const token = localStorage.getItem(storageKeys.accessToken);
    if (token) config.headers.Authorization = `Bearer ${token}`;
    config.headers['X-Device-Id'] = ensureDeviceId();
    if (options.body !== undefined) {
      config.headers['Content-Type'] = 'application/json';
    }
    let response;
    try {
      response = await fetch(toApiUrl(path), config);
    } catch (error) {
      if (shouldCache) {
        const cached = await cacheGet(key);
        if (cached && cached.value !== undefined) return cached.value;
      }
      throw error;
    }
    if (!response.ok) {
      if (response.status === 401 && !retried) {
        const refreshed = await refreshSupabaseSession()
          .then((session) => Boolean(session?.access_token))
          .catch(() => false);
        if (refreshed) return apiRequest(path, options, { retried: true });
        clearSupabaseSession();
      }
      const text = await response.text();
      throw new Error(text || `Request failed (${response.status})`);
    }
    if (response.status === 204) return null;
    const json = await response.json();
    if (shouldCache) {
      cacheSet(key, json).catch(() => null);
    }
    return json;
  }

  const apiGet = (path) => apiRequest(path);
  const apiPost = (path, body) => apiRequest(path, { method: 'POST', body: JSON.stringify(body) });
  const apiPut = (path, body) => apiRequest(path, { method: 'PUT', body: JSON.stringify(body) });
  const apiDelete = (path) => apiRequest(path, { method: 'DELETE' });

  const apiGetNoAuth = (path) => apiRequestNoAuth(path);
  const apiPostNoAuth = (path, body) => apiRequestNoAuth(path, { method: 'POST', body: JSON.stringify(body) });

  let syncOncePromise = null;
  async function ensureSyncedOnce({ force = false } = {}) {
    await ensureValidSupabaseSession().catch(() => null);
    const token = localStorage.getItem(storageKeys.accessToken);
    if (!token) return null;
    if (force) {
      syncOncePromise = apiPost('/api/sync/now', { force: true }).catch(() => null);
      return syncOncePromise;
    }
    if (!syncOncePromise) {
      syncOncePromise = apiPost('/api/sync/now', { force: false }).catch(() => null);
    }
    return syncOncePromise;
  }

  async function sha256Hex(text) {
    const data = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.textContent = message;
    toast.style.cssText = [
      'position:fixed',
      'bottom:120px',
      'left:50%',
      'transform:translateX(-50%)',
      'background:rgba(17,24,19,0.9)',
      'color:#fff',
      'padding:10px 16px',
      'border-radius:9999px',
      'font-size:12px',
      'font-weight:600',
      'z-index:9999',
      'opacity:1',
      'transition:opacity 0.2s ease',
    ].join(';');
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
    }, 1600);
    setTimeout(() => {
      toast.remove();
    }, 1900);
  }

  function wireNav() {
    const labels = $$('nav span');
    labels.forEach((span) => {
      const label = span.textContent.trim();
      const target = navLabelRoutes[label];
      if (!target) return;
      const item = span.closest('button, a, div');
      if (!item) return;
      if (item.tagName.toLowerCase() === 'a') {
        item.setAttribute('href', target);
        return;
      }
      item.style.cursor = 'pointer';
      item.addEventListener('click', () => {
        window.location.href = target;
      });
    });
  }

  function bindOnce(element, key, handler) {
    if (!element) return;
    const attr = `wlmBound${key}`;
    if (element.dataset && element.dataset[attr]) return;
    if (element.dataset) element.dataset[attr] = '1';
    element.addEventListener('click', handler);
  }

  function wireRowAction(text, handler) {
    const node = $$('p').find((p) => normalizeText(p.textContent).includes(normalizeText(text)));
    const row = node?.closest('.cursor-pointer') || node?.closest('button') || node?.closest('a') || node?.closest('div');
    if (!row) return;
    row.style.cursor = 'pointer';
    bindOnce(row, `Row${text}`, handler);
  }

  async function handlePrivacyLockClick() {
    const existing = localStorage.getItem(storageKeys.pinHash);
    if (!existing) {
      const pin = prompt('设置隐私锁 PIN（建议 4-8 位数字）');
      if (!pin) return;
      const confirmPin = prompt('再次输入 PIN 确认');
      if (confirmPin !== pin) {
        showToast('两次输入不一致');
        return;
      }
      localStorage.setItem(storageKeys.pinHash, await sha256Hex(pin));
      sessionStorage.removeItem(storageKeys.pinUnlocked);
      showToast('隐私锁已开启');
      return;
    }

    const pin = prompt('输入当前 PIN 以关闭隐私锁');
    if (!pin) return;
    const hash = await sha256Hex(pin);
    if (hash !== existing) {
      showToast('PIN 错误');
      return;
    }
    localStorage.removeItem(storageKeys.pinHash);
    sessionStorage.removeItem(storageKeys.pinUnlocked);
    showToast('隐私锁已关闭');
  }

  async function handleCloudSyncClick() {
    const token = localStorage.getItem(storageKeys.accessToken);
    if (token) {
      const ok = confirm('已登录云同步，是否退出登录？');
      if (!ok) return;
      clearSupabaseSession();
      syncOncePromise = null;
      showToast('已退出云同步');
      return;
    }
    const redirect = `${window.location.pathname}${window.location.search}`;
    window.location.href = `${routes.login}?redirect=${encodeURIComponent(redirect)}`;
  }

  function findRowElementsByText(text) {
    const needle = normalizeText(text);
    const nodes = $$('p').filter((p) => normalizeText(p.textContent).includes(needle));
    return nodes
      .map((node) => node.closest('.cursor-pointer') || node.closest('button') || node.closest('a') || node.closest('div'))
      .filter(Boolean);
  }

  function ensureCloudSyncBadge(row) {
    const existing = row.querySelector('[data-wlm-cloud-sync-badge="1"]');
    if (existing) return existing;

    const badge = document.createElement('span');
    badge.dataset.wlmCloudSyncBadge = '1';
    badge.className =
      'ml-2 px-2 py-1 rounded-full text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 max-w-[180px] truncate';
    badge.textContent = '未登录';

    const icons = Array.from(row.querySelectorAll('span.material-symbols-outlined'));
    const chevron = [...icons].reverse().find((span) => span.textContent.trim() === 'chevron_right');
    if (chevron && chevron.parentNode) {
      chevron.parentNode.insertBefore(badge, chevron);
      return badge;
    }

    row.appendChild(badge);
    return badge;
  }

  async function refreshCloudSyncBadge() {
    const rows = findRowElementsByText('数据云同步');
    if (!rows.length) return;

    const token = localStorage.getItem(storageKeys.accessToken);
    const cachedEmail = localStorage.getItem(storageKeys.userEmail);
    rows.forEach((row) => {
      const badge = ensureCloudSyncBadge(row);
      if (!token) {
        badge.textContent = '未登录';
        badge.classList.remove('bg-primary/10', 'text-primary');
        return;
      }
      badge.textContent = cachedEmail || '已登录';
      badge.classList.add('bg-primary/10', 'text-primary');
    });

    if (!token) return;

    try {
      const user = await apiGet('/api/supabase/user');
      if (user?.email) localStorage.setItem(storageKeys.userEmail, String(user.email));
      rows.forEach((row) => {
        const badge = ensureCloudSyncBadge(row);
        badge.textContent = user?.email ? String(user.email) : '已登录';
        badge.classList.add('bg-primary/10', 'text-primary');
      });
    } catch {
      clearSupabaseSession();
      rows.forEach((row) => {
        const badge = ensureCloudSyncBadge(row);
        badge.textContent = '未登录';
        badge.classList.remove('bg-primary/10', 'text-primary');
      });
    }
  }

  function handleExportClick() {
    const format = prompt('导出格式：输入 json 或 csv', 'json');
    if (!format) return;
    const lower = format.trim().toLowerCase();
    if (lower !== 'json' && lower !== 'csv') {
      showToast('仅支持 json/csv');
      return;
    }
    const includeNote = prompt('是否包含备注？输入 y 或 n', 'y');
    const query = includeNote && includeNote.trim().toLowerCase() === 'n' ? '?includeNote=0' : '';
    window.location.href = `/api/export/${lower}${query}`;
  }

  function wireNavEverywhere() {
    const spans = $$('span');
    spans.forEach((span) => {
      const label = span.textContent.trim();
      const target = navLabelRoutes[label];
      if (!target) return;
      const item = span.closest('a') || span.closest('button') || span.closest('div');
      if (!item) return;
      if (item.tagName.toLowerCase() === 'a') {
        item.setAttribute('href', target);
        return;
      }
      item.style.cursor = 'pointer';
      item.addEventListener('click', () => {
        window.location.href = target;
      });
    });

    const fabs = $$('button.center-fab-container');
    fabs.forEach((button) => {
      button.style.cursor = 'pointer';
      button.addEventListener('click', () => {
        window.location.href = routes.record;
      });
    });
  }

  function wireBackButtons() {
    const fallbackTarget = (() => {
      if (page === 'record.html') return routes.history;
      if (page === 'history.html') return routes.home;
      if (page === 'ai-report.html') return routes.trends;
      if (page === 'reminders.html') return routes.profile;
      if (page === 'fiber.html') return routes.home;
      return routes.home;
    })();

    const backIcons = $$('span.material-symbols-outlined').filter((span) => {
      const name = getIconName(span);
      return name === 'arrow_back_ios_new' || name === 'arrow_back' || name === 'chevron_left';
    });

    backIcons.forEach((span) => {
      const item = span.closest('button') || span.closest('a') || span.closest('div');
      if (!item) return;
      item.style.cursor = 'pointer';
      item.addEventListener('click', (event) => {
        event.preventDefault?.();
        if (window.history.length > 1) {
          window.history.back();
          return;
        }
        window.location.href = fallbackTarget;
      });
    });
  }

  function wireSecondaryNavigation() {
    wireRowAction('智能提醒设置', () => {
      window.location.href = routes.reminders;
    });
    wireRowAction('关于我们', () => {
      window.location.href = routes.about;
    });
    wireRowAction('导出数据', handleExportClick);
    wireRowAction('隐私锁定', () => {
      handlePrivacyLockClick();
    });
    wireRowAction('数据云同步', () => {
      handleCloudSyncClick();
    });
    refreshCloudSyncBadge().catch(() => null);

    const settingsIcon = $$('span.material-symbols-outlined').find((span) => getIconName(span) === 'settings');
    if (settingsIcon) {
      const node = settingsIcon.closest('button') || settingsIcon.closest('div');
      if (node) {
        node.style.cursor = 'pointer';
        bindOnce(node, 'SettingsIcon', () => {
          window.location.href = routes.settings;
        });
      }
    }

    const notificationsIcon = $$('span.material-symbols-outlined').find((span) => getIconName(span) === 'notifications');
    if (notificationsIcon) {
      const node = notificationsIcon.closest('button') || notificationsIcon.closest('div');
      if (node) {
        node.style.cursor = 'pointer';
        bindOnce(node, 'NotificationsIcon', () => {
          window.location.href = routes.reminders;
        });
      }
    }

    const shareIcon = $$('span.material-symbols-outlined').find((span) => getIconName(span) === 'share');
    if (shareIcon) {
      const node = shareIcon.closest('button') || shareIcon.closest('div');
      if (node) {
        node.style.cursor = 'pointer';
        bindOnce(node, 'ShareIcon', async () => {
          try {
            await apiPost('/api/ai-report/share', {});
            showToast('分享链接已准备');
          } catch {
            showToast('分享失败');
          }
        });
      }
    }

    const fiberMoreIcon = $$('span.material-symbols-outlined').find((span) => getIconName(span) === 'more_horiz');
    if (fiberMoreIcon) {
      const node = fiberMoreIcon.closest('button') || fiberMoreIcon.closest('div');
      if (node) {
        node.style.cursor = 'pointer';
        bindOnce(node, 'FiberMore', () => {
          window.location.href = routes.fiberFavorites;
        });
      }
    }

    wireRowAction('查看全部', () => {
      window.location.href = routes.badges;
    });

    const trendsCalendarIcon = page === 'trends.html'
      ? $$('span.material-symbols-outlined').find((span) => getIconName(span) === 'calendar_today')
      : null;
    if (trendsCalendarIcon) {
      const node = trendsCalendarIcon.closest('button') || trendsCalendarIcon.closest('div');
      if (node) {
        node.style.cursor = 'pointer';
        bindOnce(node, 'TrendsCalendar', () => {
          window.location.href = routes.history;
        });
      }
    }

    const historyCalendarIcon = page === 'history.html'
      ? $$('span.material-symbols-outlined').find((span) => getIconName(span) === 'calendar_month')
      : null;
    if (historyCalendarIcon) {
      const node = historyCalendarIcon.closest('div') || historyCalendarIcon.closest('button');
      if (node) {
        node.style.cursor = 'pointer';
        bindOnce(node, 'HistoryCalendar', () => {
          const input = prompt('跳转到日期（例如：01-25 或 1-25）', '');
          if (!input) return;
          const match = input.trim().match(/^(\d{1,2})[-/月](\d{1,2})/);
          if (!match) {
            showToast('格式不正确');
            return;
          }
          const label = `${Number(match[1])}月${Number(match[2])}日`;
          const heading = $$('h3').find((h3) => normalizeText(h3.textContent).includes(normalizeText(label)));
          if (!heading) {
            showToast('未找到该日期');
            return;
          }
          heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    }

    const infoIcons = $$('span.material-symbols-outlined').filter((span) => getIconName(span) === 'info');
    infoIcons.forEach((span) => {
      const node = span.closest('button') || span.closest('div');
      if (!node) return;
      node.style.cursor = 'pointer';
      bindOnce(node, 'InfoIcon', () => {
        showToast('数据说明：内容基于你的记录自动生成');
      });
    });
  }

  function attachByText(text, target) {
    const needle = normalizeText(text);
    const candidates = $$('button, a, .cursor-pointer');
    candidates.forEach((element) => {
      const haystack = normalizeText(element.textContent);
      if (!haystack.includes(needle)) return;
      if (element.tagName.toLowerCase() === 'a') {
        element.setAttribute('href', target);
        return;
      }
      element.style.cursor = 'pointer';
      element.addEventListener('click', () => {
        window.location.href = target;
      });
    });
  }

  function wireQuickLinks() {
    attachByText('快速记录', routes.record);
    attachByText('查看完整报告', routes.aiReport);
    attachByText('智能提醒设置', routes.reminders);

    const fiberTitle = $$('p').find((p) => p.textContent.includes('多吃高纤维食物'));
    if (fiberTitle) {
      const card = fiberTitle.closest('.rounded-card');
      if (card) {
        card.style.cursor = 'pointer';
        card.addEventListener('click', () => {
          window.location.href = routes.fiber;
        });
      }
    }
  }

  async function initDashboard() {
    await ensureSyncedOnce();
    let data;
    try {
      data = await apiGet('/api/dashboard');
    } catch (error) {
      return;
    }
    if (!data) return;

    const greetingEl = $('h2');
    if (greetingEl && data.user) {
      const greeting = data.greeting || '早上好';
      greetingEl.textContent = `${greeting}，${data.user.name}! 👋`;
    }

    const progressWrap = $('.progress-circle')?.closest('.relative');
    if (progressWrap && data.lastRecord) {
      const timeSpans = progressWrap.querySelectorAll('span.text-6xl');
      if (timeSpans.length >= 2) {
        timeSpans[0].textContent = data.lastRecord.hours;
        timeSpans[1].textContent = data.lastRecord.minutes;
      }
      const statusEl = progressWrap.querySelector('span.text-[11px]');
      if (statusEl) {
        statusEl.textContent = data.lastRecord.status;
      }
    }

    const cards = $$('.rounded-card');
    if (cards.length >= 2 && data.tips && data.tips.length) {
      const tip = data.tips[0];
      const titleEl = cards[0].querySelector('p.text-lg');
      const bodyEl = cards[0].querySelector('p.text-sm');
      if (titleEl) titleEl.textContent = tip.title;
      if (bodyEl) bodyEl.textContent = tip.content;
    }

    if (cards.length >= 2 && data.water) {
      const waterDetail = cards[1].querySelector('p.text-sm');
      if (waterDetail) {
        const remaining = Math.max(data.water.target - data.water.current, 0);
        waterDetail.textContent = `今天已喝 ${data.water.current} 杯水。再喝 ${remaining} 杯就能达到每日目标，让消化更轻松！`;
      }
    }
  }
  async function initTrends() {
    await ensureSyncedOnce();
    let data;
    try {
      data = await apiGet('/api/trends');
    } catch (error) {
      return;
    }
    if (!data) return;

    const sections = $$('section');
    const weeklySection = sections[0];
    if (weeklySection && typeof data.weeklyCount === 'number') {
      const countEl = weeklySection.querySelector('h2');
      if (countEl && countEl.firstChild) {
        countEl.firstChild.nodeValue = `${data.weeklyCount} `;
      }
      const deltaEl = weeklySection.querySelector('span.bg-green-100');
      if (deltaEl && typeof data.weeklyDelta === 'number') {
        const sign = data.weeklyDelta >= 0 ? '+' : '';
        deltaEl.textContent = `${sign}${data.weeklyDelta} 次/周`;
      }
    }

    if (Array.isArray(data.weekly)) {
      const barWrappers = $$('.grid.grid-cols-7 > div', weeklySection || document);
      barWrappers.forEach((wrapper, index) => {
        const bar = wrapper.querySelector('div');
        if (!bar || data.weekly[index] === undefined) return;
        const percent = data.weekly[index];
        bar.style.setProperty('--target-height', `${percent}%`);
        bar.style.height = `${percent}%`;
      });
    }

    const aiSection = sections.find((section) => section.textContent.includes('AI 肠道分析摘要'));
    if (aiSection && data.aiSummary) {
      const summaryEl = aiSection.querySelector('p.text-sm');
      if (summaryEl) summaryEl.textContent = data.aiSummary;
    }
  }

  function renderHistoryRecord(record) {
    const noteIcon = record.note
      ? '<span class="material-symbols-outlined text-primary/60" style="font-size: 20px;">chat_bubble_outline</span>'
      : '';
    const colorDot = record.colorClass
      ? `<div class="w-2 h-2 rounded-full ${record.colorClass}" title="Color"></div>`
      : `<div class="w-2 h-2 rounded-full" style="background-color: ${record.color || '#EAB308'};"></div>`;
    const mutedClass = record.muted ? ' opacity-90' : '';
    const tags = Array.isArray(record.tags) ? record.tags.map((t) => String(t).trim()).filter(Boolean) : [];
    const tagsRow = tags.length
      ? `
          <div class="mt-2 flex flex-wrap gap-2">
            ${tags
              .map(
                (tag) =>
                  `<span class="px-2 py-1 rounded-full text-[10px] font-bold bg-zinc-100 dark:bg-zinc-700/60 text-zinc-700 dark:text-zinc-200">${escapeHtml(tag)}</span>`
              )
              .join('')}
          </div>
        `
      : '';
    return `
      <div class="bg-white dark:bg-gray-800 p-4 rounded-xl flex items-center justify-between cartoon-shadow border border-gray-100 dark:border-gray-700${mutedClass}" data-record-id="${record.id}">
        <div class="flex items-center gap-4">
          <div class="text-2xl w-12 h-12 flex items-center justify-center bg-background-light dark:bg-gray-700 rounded-lg">
            ${record.emoji}
          </div>
          <div>
            <div class="flex items-center gap-2">
              <p class="font-bold text-base">${record.time}</p>
              ${colorDot}
            </div>
            <p class="text-text-sub dark:text-gray-400 text-sm">${record.summary}</p>
            ${tagsRow}
          </div>
        </div>
        <div class="flex items-center gap-3">
          ${noteIcon}
          <span class="material-symbols-outlined text-gray-300 dark:text-gray-600">chevron_right</span>
        </div>
      </div>
    `;
  }

  function renderHistoryGroup(group) {
    const titleClass = group.isToday ? '' : 'text-text-sub dark:text-gray-400';
    const dotClass = group.isToday ? 'bg-primary' : 'bg-gray-300';
    const records = (group.records || []).map(renderHistoryRecord).join('');
    return `
      <div>
        <h3 class="text-lg font-bold mb-3 flex items-center gap-2 ${titleClass}">
          <span class="w-2 h-2 rounded-full ${dotClass}"></span>
          ${group.label}
        </h3>
        <div class="space-y-3">
          ${records}
        </div>
      </div>
    `;
  }
  async function initHistory() {
    await ensureSyncedOnce();
    let data;
    try {
      data = await apiGet('/api/history');
    } catch (error) {
      return;
    }
    if (!data) return;

    const summaryCards = $$('section .flex-1');
    if (data.monthSummary && summaryCards.length >= 2) {
      const countEl = summaryCards[0].querySelector('p.text-2xl');
      if (countEl && countEl.firstChild) {
        countEl.firstChild.nodeValue = `${data.monthSummary.count} `;
      }
      const rateEl = summaryCards[1].querySelector('p.text-2xl');
      if (rateEl && rateEl.firstChild) {
        rateEl.firstChild.nodeValue = `${data.monthSummary.adherence} `;
      }
    }

    const container = $('main .px-4.space-y-6');
    if (!container || !data.groups) return;
    container.innerHTML = data.groups.map(renderHistoryGroup).join('');

    container.querySelectorAll('[data-record-id]').forEach((card) => {
      card.style.cursor = 'pointer';
      card.addEventListener('click', () => {
        const recordId = card.getAttribute('data-record-id');
        window.location.href = `${routes.record}?id=${encodeURIComponent(recordId)}`;
      });
    });

    const highlightId = new URLSearchParams(window.location.search).get('highlight');
    if (highlightId) {
      const target = container.querySelector(`[data-record-id="${highlightId}"]`);
      if (target) {
        target.classList.add('ring-2', 'ring-primary');
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  }

  function findSectionByTitle(title) {
    return $$('section').find((section) => {
      const heading = section.querySelector('h3');
      return heading && normalizeText(heading.textContent).includes(normalizeText(title));
    });
  }
  async function initRecord() {
    const shapeSection = findSectionByTitle('便便形状');
    if (!shapeSection) return;

    const shapeCards = $$('div', shapeSection).filter((card) => card.classList.contains('min-w-[140px]'));
    if (!shapeCards.length) return;

    const selectedClasses = ['bg-primary/10', 'dark:bg-primary/20', 'shadow-xl', 'border-primary', 'animate-bounce-soft', 'selected-glow'];
    const unselectedClasses = ['bg-white', 'dark:bg-neutral-800', 'shadow-sm', 'border-transparent', 'opacity-80'];

    const ensureShapeDecorations = (card) => {
      card.classList.add('relative');
      let badge = Array.from(card.querySelectorAll('div')).find((el) => el.textContent.trim() === '选中');
      if (!badge) {
        badge = document.createElement('div');
        badge.textContent = '选中';
        badge.className = 'shape-selected-badge absolute -top-4 left-1/2 -translate-x-1/2 bg-primary text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm animate-pulse hidden';
        card.appendChild(badge);
      } else {
        badge.classList.add('shape-selected-badge');
      }

      let shadow = card.querySelector('.shape-selected-shadow');
      if (!shadow) {
        shadow = document.createElement('div');
        shadow.className = 'shape-selected-shadow absolute -bottom-2 w-2/3 h-1 bg-black/5 blur-sm rounded-full hidden';
        card.appendChild(shadow);
      }
    };

    const setCardSelected = (card, isSelected) => {
      selectedClasses.forEach((cls) => card.classList.toggle(cls, isSelected));
      unselectedClasses.forEach((cls) => card.classList.toggle(cls, !isSelected));

      const title = card.querySelector('p.text-sm');
      if (title) {
        title.classList.toggle('text-black', isSelected);
      }

      const subtitle = card.querySelector('p.text-[10px]');
      if (subtitle) {
        subtitle.classList.toggle('text-black/60', isSelected);
        subtitle.classList.toggle('text-soft-gray', !isSelected);
      }

      const badge = card.querySelector('.shape-selected-badge');
      if (badge) badge.classList.toggle('hidden', !isSelected);
      const shadow = card.querySelector('.shape-selected-shadow');
      if (shadow) shadow.classList.toggle('hidden', !isSelected);
    };

    shapeCards.forEach((card) => {
      const titleEl = card.querySelector('p.text-sm');
      const match = titleEl ? titleEl.textContent.match(/(\d)型/) : null;
      if (match) {
        card.dataset.shape = match[1];
      }
      ensureShapeDecorations(card);
    });

    let selectedCard = shapeCards.find((card) => card.classList.contains('selected-glow')) || shapeCards[0];
    shapeCards.forEach((card) => setCardSelected(card, card === selectedCard));

    shapeCards.forEach((card) => {
      card.addEventListener('click', () => {
        selectedCard = card;
        shapeCards.forEach((item) => setCardSelected(item, item === selectedCard));
      });
    });

    const colorSection = findSectionByTitle('颜色');
    const colorLabels = colorSection ? $$('label', colorSection) : [];

    const selectedColorClasses = ['border-primary', 'shadow-md', 'ring-2', 'ring-primary/20', 'scale-110'];
    const unselectedColorClasses = ['border-white', 'shadow-sm', 'ring-1', 'ring-black/5'];

    const ensureColorDecorations = (label) => {
      label.classList.add('relative');
      let checkWrap = label.querySelector('.color-check-wrapper');
      if (!checkWrap) {
        checkWrap = document.createElement('div');
        checkWrap.className = 'color-check-wrapper absolute inset-0 flex items-center justify-center hidden';
        const checkIcon = document.createElement('span');
        checkIcon.className = 'material-symbols-outlined text-white text-sm';
        checkIcon.textContent = 'check';
        checkWrap.appendChild(checkIcon);
        label.appendChild(checkWrap);
      }

      let dot = label.querySelector('.color-dot');
      if (!dot) {
        dot = document.createElement('div');
        dot.className = 'color-dot absolute -top-1 -right-1 w-3 h-3 bg-primary border-2 border-white rounded-full hidden';
        label.appendChild(dot);
      }
    };

    const setColorSelected = (label) => {
      colorLabels.forEach((item) => {
        const isSelected = item === label;
        selectedColorClasses.forEach((cls) => item.classList.toggle(cls, isSelected));
        unselectedColorClasses.forEach((cls) => item.classList.toggle(cls, !isSelected));
        const input = item.querySelector('input');
        if (input) input.checked = isSelected;
        const checkWrap = item.querySelector('.color-check-wrapper');
        if (checkWrap) checkWrap.classList.toggle('hidden', !isSelected);
        const dot = item.querySelector('.color-dot');
        if (dot) dot.classList.toggle('hidden', !isSelected);
      });
    };

    colorLabels.forEach((label) => {
      ensureColorDecorations(label);
      label.addEventListener('click', () => setColorSelected(label));
    });

    const initialColorLabel = colorLabels.find((label) => label.querySelector('input')?.checked) || colorLabels[2];
    if (initialColorLabel) setColorSelected(initialColorLabel);

    const slider = $('#smoothness-slider');
    const noteInput = $('textarea');
    const submitButton = $$('button').find((button) => normalizeText(button.textContent).includes('完成记录'));

    const now = new Date();
    let occurredAt = now.toISOString();
    let flags = { blood: false, painLevel: 0, urgencyLevel: 1 };

    const headerPills = $$('main > div.flex.gap-3 > div');
    const datePill = headerPills[0];
    const timePill = headerPills[1];

    const setHeaderDateTime = (date) => {
      if (!date) return;
      occurredAt = date.toISOString();
      const dateLabel = (() => {
        const today = new Date();
        if (
          date.getFullYear() === today.getFullYear() &&
          date.getMonth() === today.getMonth() &&
          date.getDate() === today.getDate()
        ) {
          return '今天';
        }
        return `${date.getMonth() + 1}月${date.getDate()}日`;
      })();
      if (datePill) {
        const text = datePill.querySelector('span.text-sm');
        if (text) text.textContent = dateLabel;
      }
      if (timePill) {
        const text = timePill.querySelector('span.text-sm');
        if (text) {
          text.textContent = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
        }
      }
    };

    const promptForDateTime = () => {
      const current = new Date(occurredAt);
      const nextDate = prompt(
        '请输入日期 (YYYY-MM-DD)',
        `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}`
      );
      if (!nextDate) return;
      const nextTime = prompt('请输入时间 (HH:mm)', `${String(current.getHours()).padStart(2, '0')}:${String(current.getMinutes()).padStart(2, '0')}`);
      if (!nextTime) return;
      const date = new Date(`${nextDate}T${nextTime}:00`);
      if (Number.isNaN(date.getTime())) {
        showToast('日期/时间格式不正确');
        return;
      }
      setHeaderDateTime(date);
    };

    datePill?.addEventListener('click', promptForDateTime);
    timePill?.addEventListener('click', promptForDateTime);
    setHeaderDateTime(now);

    const ensureFlagsSection = () => {
      if ($('#wlm-flags')) return;
      const container = document.createElement('section');
      container.id = 'wlm-flags';
      container.className = 'space-y-4';
      container.innerHTML = `
        <h3 class="text-lg font-bold flex items-center gap-2 mb-4">
          <span class="w-2 h-6 bg-primary rounded-full"></span>
          红旗项与感受
        </h3>
        <div class="bg-white dark:bg-neutral-800 p-4 rounded-2xl shadow-sm border border-primary/10 space-y-4">
          <label class="flex items-center justify-between gap-3">
            <span class="text-sm font-semibold">便血/黑便（红旗）</span>
            <input id="wlm-flag-blood" type="checkbox" class="h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary" />
          </label>
          <label class="flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <span class="text-sm font-semibold">疼痛程度</span>
              <span id="wlm-flag-pain-label" class="text-xs text-soft-gray">0</span>
            </div>
            <input id="wlm-flag-pain" type="range" min="0" max="3" value="0" />
          </label>
          <label class="flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <span class="text-sm font-semibold">急迫程度</span>
              <span id="wlm-flag-urgency-label" class="text-xs text-soft-gray">1</span>
            </div>
            <input id="wlm-flag-urgency" type="range" min="0" max="3" value="1" />
          </label>
        </div>
      `;

      const main = $('main');
      const target = submitButton?.closest('div');
      if (main && target) {
        main.insertBefore(container, target);
      } else if (main) {
        main.appendChild(container);
      }

      const bloodEl = $('#wlm-flag-blood');
      const painEl = $('#wlm-flag-pain');
      const painLabel = $('#wlm-flag-pain-label');
      const urgencyEl = $('#wlm-flag-urgency');
      const urgencyLabel = $('#wlm-flag-urgency-label');

      bloodEl?.addEventListener('change', (e) => {
        flags.blood = Boolean(e.target.checked);
      });
      painEl?.addEventListener('input', (e) => {
        const value = Number(e.target.value || 0);
        flags.painLevel = value;
        if (painLabel) painLabel.textContent = String(value);
      });
      urgencyEl?.addEventListener('input', (e) => {
        const value = Number(e.target.value || 1);
        flags.urgencyLevel = value;
        if (urgencyLabel) urgencyLabel.textContent = String(value);
      });
    };

    ensureFlagsSection();

    let selectedTags = [];
    const ensureTagsSection = () => {
      if ($('#wlm-tags')) return;
      const container = document.createElement('section');
      container.id = 'wlm-tags';
      container.className = 'space-y-3';
      container.innerHTML = `
        <h3 class="text-lg font-bold flex items-center gap-2 mb-4">
          <span class="w-2 h-6 bg-primary rounded-full"></span>
          标签
        </h3>
        <div class="bg-white dark:bg-neutral-800 p-4 rounded-2xl shadow-sm border border-primary/10 space-y-3">
          <div id="wlm-tag-chips" class="flex flex-wrap gap-2"></div>
          <div class="flex gap-2">
            <button id="wlm-tag-add" type="button" class="px-3 py-2 rounded-full bg-primary/10 text-primary font-bold text-xs">+ 新建标签</button>
            <button id="wlm-tag-refresh" type="button" class="px-3 py-2 rounded-full bg-zinc-100 dark:bg-zinc-700/60 text-zinc-700 dark:text-zinc-200 font-bold text-xs">刷新</button>
          </div>
        </div>
      `;

      const main = $('main');
      const target = $('#wlm-flags');
      if (main && target) {
        main.insertBefore(container, target);
      } else if (main) {
        main.appendChild(container);
      }

      const chipWrap = $('#wlm-tag-chips');
      const addButton = $('#wlm-tag-add');
      const refreshButton = $('#wlm-tag-refresh');

      const normalize = (value) => String(value || '').trim();
      const toggle = (name) => {
        const tag = normalize(name);
        if (!tag) return;
        if (selectedTags.includes(tag)) {
          selectedTags = selectedTags.filter((t) => t !== tag);
        } else {
          selectedTags = [...selectedTags, tag];
        }
        render();
      };

      let allTags = [];
      const render = () => {
        if (!chipWrap) return;
        if (!allTags.length) {
          chipWrap.innerHTML = '<div class="text-xs text-zinc-500 dark:text-zinc-400">暂无标签，点「新建标签」创建</div>';
          return;
        }
        chipWrap.innerHTML = allTags
          .map((tag) => {
            const name = normalize(tag.name);
            const active = selectedTags.includes(name);
            const bg = active ? 'bg-primary text-white' : 'bg-zinc-100 dark:bg-zinc-700/60 text-zinc-700 dark:text-zinc-200';
            const border = active ? 'border border-primary' : 'border border-transparent';
            return `<button type="button" data-tag-name="${name.replace(/"/g, '&quot;')}" class="px-3 py-2 rounded-full font-bold text-xs ${bg} ${border}">${name}</button>`;
          })
          .join('');

        $$('button[data-tag-name]', chipWrap).forEach((button) => {
          bindOnce(button, 'TagChip', () => {
            const name = button.getAttribute('data-tag-name');
            toggle(name);
          });
        });
      };

      const load = async () => {
        try {
          const result = await apiGet('/api/tags');
          allTags = Array.isArray(result?.tags) ? result.tags : [];
        } catch {
          allTags = [];
        }
        render();
      };

      addButton?.addEventListener('click', async () => {
        if (!requireOnlineForWrite()) return;
        const input = prompt('新建标签名称（例如：辣/乳制品/旅行）', '');
        const name = normalize(input);
        if (!name) return;
        try {
          await apiPost('/api/tags', { name });
          await load();
          if (!selectedTags.includes(name)) selectedTags = [...selectedTags, name];
          render();
          showToast('标签已创建');
        } catch {
          showToast('创建失败');
        }
      });

      refreshButton?.addEventListener('click', () => {
        load();
      });

      load();
    };

    ensureTagsSection();

    const params = new URLSearchParams(window.location.search);
    const recordId = params.get('id');
    if (recordId) {
      if (submitButton) {
        const textNodes = Array.from(submitButton.childNodes || []).filter((node) => node.nodeType === Node.TEXT_NODE);
        const target = textNodes.find((node) => normalizeText(node.textContent));
        if (target) {
          target.textContent = ' 保存修改 ';
        } else {
          submitButton.appendChild(document.createTextNode(' 保存修改 '));
        }
      }
      try {
        const record = await apiGet(`/api/history/${recordId}`).catch(async () => {
          const cached = await cacheGet(cacheKeyFor('GET', '/api/history'));
          const groups = cached?.value?.groups;
          if (!Array.isArray(groups)) return null;
          for (const group of groups) {
            const items = Array.isArray(group?.records) ? group.records : [];
            const found = items.find((r) => String(r?.id || '') === String(recordId));
            if (found) return found;
          }
          return null;
        });
        if (record && record.shape) {
          const targetCard = shapeCards.find((card) => Number(card.dataset.shape) === Number(record.shape));
          if (targetCard) {
            selectedCard = targetCard;
            shapeCards.forEach((item) => setCardSelected(item, item === selectedCard));
          }
        }
        if (typeof record?.colorIndex === 'number' && colorLabels[record.colorIndex]) {
          setColorSelected(colorLabels[record.colorIndex]);
        }
        if (slider && typeof record?.smoothness === 'number') {
          slider.value = String(record.smoothness);
        }
        if (noteInput && record?.note) {
          noteInput.value = record.note;
        }
        if (record?.occurredAt) {
          const date = new Date(record.occurredAt);
          if (!Number.isNaN(date.getTime())) setHeaderDateTime(date);
        }
        if (record?.flags && typeof record.flags === 'object') {
          flags = { ...flags, ...record.flags };
          const bloodEl = $('#wlm-flag-blood');
          const painEl = $('#wlm-flag-pain');
          const painLabel = $('#wlm-flag-pain-label');
          const urgencyEl = $('#wlm-flag-urgency');
          const urgencyLabel = $('#wlm-flag-urgency-label');
          if (bloodEl) bloodEl.checked = Boolean(flags.blood);
          if (painEl) painEl.value = String(flags.painLevel ?? 0);
          if (painLabel) painLabel.textContent = String(flags.painLevel ?? 0);
          if (urgencyEl) urgencyEl.value = String(flags.urgencyLevel ?? 1);
          if (urgencyLabel) urgencyLabel.textContent = String(flags.urgencyLevel ?? 1);
        }
        if (Array.isArray(record?.tags)) {
          selectedTags = record.tags.map((t) => String(t).trim()).filter(Boolean);
          const chipWrap = $('#wlm-tag-chips');
          if (chipWrap) {
            chipWrap.querySelectorAll('button[data-tag-name]').forEach((btn) => {
              const name = btn.getAttribute('data-tag-name');
              btn.classList.toggle('bg-primary', selectedTags.includes(name));
            });
          }
          const refreshBtn = $('#wlm-tag-refresh');
          refreshBtn?.click();
        }
      } catch (error) {
        showToast('记录读取失败');
      }
    }

    if (submitButton) {
      submitButton.addEventListener('click', async (event) => {
        event.preventDefault();
        if (!requireOnlineForWrite()) return;
        const shape = selectedCard ? Number(selectedCard.dataset.shape) : null;
        const colorIndex = colorLabels.findIndex((label) => label.querySelector('input')?.checked);
        const smoothness = slider ? Number(slider.value) : 50;
        const note = noteInput ? noteInput.value.trim() : '';

        if (!shape) {
          showToast('请选择便便形状');
          return;
        }

        try {
          const payload = { shape, colorIndex, smoothness, note, occurredAt, flags, tags: selectedTags };
          const result = recordId
            ? await apiPut(`/api/records/${encodeURIComponent(recordId)}`, payload)
            : await apiPost('/api/records', payload);
          showToast('记录已保存');
          const highlight = result?.record?.id ? `?highlight=${encodeURIComponent(result.record.id)}` : '';
          setTimeout(() => {
            window.location.href = `${routes.history}${highlight}`;
          }, 500);
        } catch (error) {
          showToast('保存失败，请稍后再试');
        }
      });
    }

    if (recordId && submitButton) {
      const wrap = submitButton.closest('div');
      if (wrap && !$('#wlm-delete-record')) {
        const deleteButton = document.createElement('button');
        deleteButton.id = 'wlm-delete-record';
        deleteButton.type = 'button';
        deleteButton.className =
          'w-full mt-3 bg-white dark:bg-neutral-800 text-red-600 font-bold py-3 rounded-full shadow-sm border border-red-200 dark:border-red-900/40 active:scale-95 transition-all flex items-center justify-center gap-2';
        deleteButton.innerHTML = '<span class="material-symbols-outlined">delete</span>删除记录';
        deleteButton.addEventListener('click', async () => {
          if (!requireOnlineForWrite()) return;
          const ok = confirm('确认删除这条记录？（可在云同步后跨设备生效）');
          if (!ok) return;
          try {
            await apiDelete(`/api/records/${encodeURIComponent(recordId)}`);
            showToast('已删除');
            await ensureSyncedOnce({ force: true });
            setTimeout(() => {
              window.location.href = routes.history;
            }, 300);
          } catch (error) {
            showToast('删除失败');
          }
        });
        wrap.appendChild(deleteButton);
      }
    }
  }

  async function initReminders() {
    let data;
    try {
      data = await apiGet('/api/reminders');
    } catch (error) {
      return;
    }

    const toggles = $$('input[type="checkbox"]');
    const regularToggle = toggles[0];
    const intervalToggle = toggles[1];
    const repeatSelect = $('select');
    const intervalInput = $('input[type="number"]');
    const timeText = $$('p').find((p) => p.textContent.includes(':') && p.textContent.includes(','));

    let reminderTimes = data.times || ['08:00', '12:00', '18:00', '21:30'];
    if (timeText) {
      timeText.textContent = reminderTimes.join(', ');
    }

    const timeRow = timeText?.closest('div.cursor-pointer');
    if (timeRow) {
      timeRow.addEventListener('click', () => {
        const next = prompt('请输入提醒时间，用逗号分隔', reminderTimes.join(', '));
        if (!next) return;
        reminderTimes = next.split(',').map((item) => item.trim()).filter(Boolean);
        if (timeText) timeText.textContent = reminderTimes.join(', ');
      });
    }

    if (regularToggle) regularToggle.checked = Boolean(data.regularEnabled);
    if (intervalToggle) intervalToggle.checked = Boolean(data.intervalEnabled);
    if (repeatSelect && data.repeat) repeatSelect.value = data.repeat;
    if (intervalInput && data.intervalMinutes) intervalInput.value = data.intervalMinutes;

    const intervalSection = intervalInput?.closest('.space-y-4');
    const syncIntervalState = (enabled) => {
      if (!intervalSection) return;
      intervalSection.classList.toggle('opacity-50', !enabled);
      intervalSection.classList.toggle('pointer-events-none', !enabled);
    };
    syncIntervalState(intervalToggle?.checked);
    intervalToggle?.addEventListener('change', (event) => {
      syncIntervalState(event.target.checked);
    });

    const saveButton = $$('button').find((button) => normalizeText(button.textContent).includes('保存设置'));
    if (saveButton) {
      saveButton.addEventListener('click', async () => {
        if (!requireOnlineForWrite()) return;
        try {
          await apiPut('/api/reminders', {
            regularEnabled: Boolean(regularToggle?.checked),
            times: reminderTimes,
            repeat: repeatSelect?.value || 'daily',
            intervalEnabled: Boolean(intervalToggle?.checked),
            intervalMinutes: Number(intervalInput?.value || 60),
          });
          showToast('已保存提醒设置');
        } catch (error) {
          showToast('保存失败，请稍后再试');
        }
      });
    }
  }
  async function initProfile() {
    let data;
    try {
      data = await apiGet('/api/profile');
    } catch (error) {
      return;
    }
    if (!data) return;

    const nameEl = $('p.text-2xl.font-bold');
    if (nameEl && data.name) nameEl.textContent = data.name;

    const quoteEl = $('p.text-sm.mt-1');
    if (quoteEl && data.quote) quoteEl.textContent = data.quote;

    const pointsEl = $('p.text-primary');
    if (pointsEl && data.points !== undefined) {
      pointsEl.textContent = `健康积分: ${data.points}`;
    }

    const statEls = $$('div.text-center p.text-lg');
    if (statEls.length >= 3 && data.stats) {
      statEls[0].textContent = data.stats.follow;
      statEls[1].textContent = data.stats.fans;
      statEls[2].textContent = data.stats.posts;
    }

    refreshCloudSyncBadge().catch(() => null);
  }

  async function initLogin() {
    const tabLogin = $('#wlm-auth-tab-login');
    const tabSignup = $('#wlm-auth-tab-signup');
    const form = $('#wlm-auth-form');
    const emailEl = $('#wlm-auth-email');
    const passwordEl = $('#wlm-auth-password');
    const confirmWrap = $('#wlm-auth-confirm-wrap');
    const confirmEl = $('#wlm-auth-confirm');
    const submitEl = $('#wlm-auth-submit');
    const loggedInWrap = $('#wlm-auth-logged-in');
    const emailLabel = $('#wlm-auth-email-label');
    const logoutButton = $('#wlm-auth-logout');

    if (!form || !submitEl || !emailEl || !passwordEl) return;

    const params = new URLSearchParams(window.location.search);
    const redirect = params.get('redirect') || routes.profile;

    let mode = params.get('mode') === 'signup' ? 'signup' : 'login';
    const syncModeUi = () => {
      const isSignup = mode === 'signup';
      confirmWrap?.classList.toggle('hidden', !isSignup);
      if (tabLogin) {
        tabLogin.className = isSignup
          ? 'flex-1 py-2 rounded-lg font-semibold text-sm bg-zinc-100/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
          : 'flex-1 py-2 rounded-lg font-semibold text-sm bg-primary/10 text-primary';
      }
      if (tabSignup) {
        tabSignup.className = isSignup
          ? 'flex-1 py-2 rounded-lg font-semibold text-sm bg-primary/10 text-primary'
          : 'flex-1 py-2 rounded-lg font-semibold text-sm bg-zinc-100/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200';
      }
      submitEl.textContent = isSignup ? '注册' : '登录';
      passwordEl.autocomplete = isSignup ? 'new-password' : 'current-password';
    };

    tabLogin?.addEventListener('click', (event) => {
      event.preventDefault();
      mode = 'login';
      syncModeUi();
    });
    tabSignup?.addEventListener('click', (event) => {
      event.preventDefault();
      mode = 'signup';
      syncModeUi();
    });
    syncModeUi();

    const token = localStorage.getItem(storageKeys.accessToken);
    if (token && loggedInWrap) {
      loggedInWrap.classList.remove('hidden');
      if (emailLabel) emailLabel.textContent = localStorage.getItem(storageKeys.userEmail) || '已登录';
      apiGet('/api/supabase/user')
        .then((user) => {
          if (user?.email) {
            localStorage.setItem(storageKeys.userEmail, String(user.email));
            if (emailLabel) emailLabel.textContent = String(user.email);
          }
        })
        .catch(() => null);
    }

    logoutButton?.addEventListener('click', async () => {
      try {
        const refreshToken = localStorage.getItem(storageKeys.refreshToken);
        if (!isOffline() && refreshToken) {
          await apiPostNoAuth('/api/supabase/logout', { refresh_token: refreshToken }).catch(() => null);
        }
      } finally {
        clearSupabaseSession();
        syncOncePromise = null;
        showToast('已退出云同步');
        setTimeout(() => {
          window.location.href = redirect;
        }, 300);
      }
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (isOffline()) {
        showToast('离线无法登录');
        return;
      }

      const email = String(emailEl.value || '').trim();
      const password = String(passwordEl.value || '').trim();
      const confirmPassword = String(confirmEl?.value || '').trim();

      if (!email || !password) {
        showToast('请输入邮箱与密码');
        return;
      }
      if (mode === 'signup') {
        if (password.length < 6) {
          showToast('密码至少 6 位');
          return;
        }
        if (confirmEl && confirmPassword !== password) {
          showToast('两次密码不一致');
          return;
        }
      }

      submitEl.disabled = true;
      submitEl.classList.add('opacity-70', 'pointer-events-none');
      try {
        if (mode === 'login') {
          const session = await apiPostNoAuth('/api/supabase/login', { email, password });
          if (!session?.access_token) throw new Error('Login failed');
          setSupabaseSession(session);
        } else {
          const result = await apiPostNoAuth('/api/supabase/signup', { email, password });
          const session = result?.session || result;
          if (!session?.access_token) {
            showToast('注册成功，请检查邮箱完成验证');
            return;
          }
          setSupabaseSession(session);
        }

        const user = await apiGet('/api/supabase/user').catch(() => null);
        if (user?.email) localStorage.setItem(storageKeys.userEmail, String(user.email));
        await ensureSyncedOnce({ force: true }).catch(() => null);
        showToast(user?.email ? `已登录：${user.email}` : '已登录');
        setTimeout(() => {
          window.location.href = redirect;
        }, 400);
      } catch {
        showToast(mode === 'signup' ? '注册失败' : '登录失败');
      } finally {
        submitEl.disabled = false;
        submitEl.classList.remove('opacity-70', 'pointer-events-none');
        refreshCloudSyncBadge().catch(() => null);
      }
    });
  }

  function ensurePrivacyLock() {
    const pinHash = localStorage.getItem(storageKeys.pinHash);
    if (!pinHash) return;
    if (sessionStorage.getItem(storageKeys.pinUnlocked) === '1') return;

    const overlay = document.createElement('div');
    overlay.id = 'wlm-lock-overlay';
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'background:rgba(0,0,0,0.55)',
      'backdrop-filter:blur(8px)',
      'z-index:10000',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:24px',
    ].join(';');

    overlay.innerHTML = `
      <div style="width:min(420px, 100%); background:#fff; border-radius:24px; padding:20px; border:1px solid rgba(255,255,255,0.4);">
        <div style="font-weight:800; font-size:18px; margin-bottom:6px;">隐私锁</div>
        <div style="font-size:12px; opacity:0.7; margin-bottom:14px;">请输入 PIN 解锁</div>
        <input id="wlm-lock-pin" type="password" inputmode="numeric" autocomplete="current-password"
               style="width:100%; padding:12px 14px; border-radius:14px; border:1px solid rgba(0,0,0,0.15); outline:none; font-size:14px;" />
        <button id="wlm-lock-submit"
                style="margin-top:12px; width:100%; padding:12px 14px; border-radius:14px; background:#111813; color:#fff; font-weight:800; border:none; cursor:pointer;">
          解锁
        </button>
        <div id="wlm-lock-error" style="margin-top:10px; font-size:12px; color:#b91c1c; display:none;">PIN 错误</div>
      </div>
    `;

    document.body.appendChild(overlay);

    const input = $('#wlm-lock-pin', overlay);
    const submit = $('#wlm-lock-submit', overlay);
    const error = $('#wlm-lock-error', overlay);

    const tryUnlock = async () => {
      const pin = input?.value || '';
      if (!pin) return;
      const hash = await sha256Hex(pin);
      if (hash === pinHash) {
        sessionStorage.setItem(storageKeys.pinUnlocked, '1');
        overlay.remove();
        return;
      }
      if (error) error.style.display = 'block';
      input.value = '';
      input.focus();
    };

    submit?.addEventListener('click', tryUnlock);
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') tryUnlock();
    });
    setTimeout(() => input?.focus(), 50);
  }

  async function initAiReport() {
    await ensureSyncedOnce();
    let data;
    try {
      data = await apiGet('/api/ai-report');
    } catch (error) {
      return;
    }
    if (!data) return;

    const scoreEl = $('span.text-6xl');
    if (scoreEl && data.score !== undefined) scoreEl.textContent = data.score;

    const summaryEl = $('p.text-center');
    if (summaryEl && data.summary) summaryEl.textContent = data.summary;

    const adviceEl = $$('.speech-bubble p').find((p) => p.textContent.includes('AI'))
      ? $('.speech-bubble p:nth-child(2)')
      : $('.speech-bubble p.text-gray-600');
    if (adviceEl && data.advice) adviceEl.textContent = data.advice;

    const dateEl = $('span.text-xs.text-primary');
    if (dateEl && data.dateRange) dateEl.textContent = data.dateRange;

    const shareButton = $$('button').find((button) => normalizeText(button.textContent).includes('分享肠道健康周报'));
    const exportButton = $$('button').find((button) => normalizeText(button.textContent).includes('导出报告长图'));

    if (shareButton) {
      shareButton.addEventListener('click', async () => {
        if (!requireOnlineForWrite()) return;
        try {
          await apiPost('/api/ai-report/share', {});
          showToast('分享链接已准备');
        } catch (error) {
          showToast('分享失败');
        }
      });
    }

    if (exportButton) {
      exportButton.addEventListener('click', async () => {
        if (!requireOnlineForWrite()) return;
        try {
          await apiPost('/api/ai-report/export', {});
          showToast('导出已开始');
        } catch (error) {
          showToast('导出失败');
        }
      });
    }

    const refreshIcon = $$('span.material-symbols-outlined').find((el) => getIconName(el) === 'update');
    const refreshButton = refreshIcon?.closest('div');
    if (refreshButton) {
      refreshButton.style.cursor = 'pointer';
      refreshButton.title = '刷新 AI 分析';
      refreshButton.addEventListener('click', async () => {
        if (!requireOnlineForWrite()) return;
        try {
          await ensureSyncedOnce({ force: true });
          const next = await apiPost('/api/ai-report/refresh', {});
          if (next) {
            if (scoreEl && next.score !== undefined) scoreEl.textContent = next.score;
            if (summaryEl && next.summary) summaryEl.textContent = next.summary;
            if (adviceEl && next.advice) adviceEl.textContent = next.advice;
            if (dateEl && next.dateRange) dateEl.textContent = next.dateRange;
          }
          showToast('已刷新');
        } catch (error) {
          showToast('刷新失败');
        }
      });
    }
  }

  function renderFeaturedCard(item, favorites = new Set()) {
    const isFav = favorites.has(item.name);
    const favoriteClass = isFav ? 'text-red-400' : 'text-zinc-300';
    return `
      <div class="flex h-full flex-col gap-3 bg-card-cream dark:bg-zinc-800 p-4 rounded-xl min-w-[220px] border-2 border-primary/10">
        <div class="w-full aspect-square rounded-xl flex items-center justify-center relative group overflow-hidden" style="background-color: ${item.coverBg};">
          <div class="absolute inset-0 bg-gradient-to-br from-white/20 to-transparent"></div>
          <img alt="${item.alt}" class="size-32 object-contain" src="${item.image}" />
          <button class="absolute top-2 right-2 size-8 bg-white/80 backdrop-blur rounded-full flex items-center justify-center" data-favorite data-fiber-name="${item.name}">
            <span class="material-symbols-outlined ${favoriteClass} text-lg">favorite</span>
          </button>
        </div>
        <div>
          <p class="text-[#111813] dark:text-white text-lg font-bold">${item.name}</p>
          <div class="flex items-center mt-1">
            <span class="bg-primary/20 text-[#2a5c36] dark:text-primary text-xs font-bold px-2 py-0.5 rounded-full">${item.fiber}</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderMoreCard(item) {
    return `
      <div class="flex flex-col bg-white dark:bg-zinc-800 p-3 rounded-xl border border-zinc-100 dark:border-zinc-700 shadow-sm">
        <div class="w-full aspect-video rounded-lg flex items-center justify-center mb-3" style="background-color: ${item.coverBg};">
          <img alt="${item.alt}" class="size-12" src="${item.image}" />
        </div>
        <p class="text-[#111813] dark:text-white font-bold text-sm">${item.name}</p>
        <p class="text-zinc-500 dark:text-zinc-400 text-xs font-medium">${item.fiber}</p>
      </div>
    `;
  }

  async function initFiber() {
    let data;
    try {
      data = await apiGet('/api/fiber');
    } catch (error) {
      return;
    }
    if (!data || !data.categories) return;

    const getFavoritesFromLocalStorage = () => {
      try {
        const raw = localStorage.getItem(fiberStorage.favorites);
        const parsed = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(parsed) ? parsed : []);
      } catch {
        return new Set();
      }
    };

    const saveFavoritesToLocalStorage = (set) => {
      localStorage.setItem(fiberStorage.favorites, JSON.stringify(Array.from(set)));
    };

    const loadFavorites = async () => {
      const cached = getFavoritesFromLocalStorage();
      try {
        const result = await apiGet('/api/fiber/favorites');
        const favorites = Array.isArray(result?.favorites) ? result.favorites : [];
        const serverSet = new Set(favorites.map((v) => String(v).trim()).filter(Boolean));
        if (serverSet.size) {
          saveFavoritesToLocalStorage(serverSet);
          return serverSet;
        }
        if (cached.size) {
          return persistFavorites(cached);
        }
        saveFavoritesToLocalStorage(serverSet);
        return serverSet;
      } catch {
        return cached;
      }
    };

    const persistFavorites = async (set) => {
      saveFavoritesToLocalStorage(set);
      try {
        const result = await apiPut('/api/fiber/favorites', { favorites: Array.from(set) });
        const favorites = Array.isArray(result?.favorites) ? result.favorites : Array.from(set);
        const next = new Set(favorites.map((v) => String(v).trim()).filter(Boolean));
        saveFavoritesToLocalStorage(next);
        return next;
      } catch {
        return set;
      }
    };

    let favorites = await loadFavorites();
    if (!favorites.size) {
      const seeded = new Set();
      Object.values(data.categories || {}).forEach((category) => {
        (category.featured || []).forEach((item) => {
          if (item.favorite) seeded.add(item.name);
        });
      });
      if (seeded.size) {
        favorites = await persistFavorites(seeded);
      }
    }

    const toggleFavorite = (name, icon) => {
      if (!requireOnlineForWrite()) return;
      if (favorites.has(name)) {
        favorites.delete(name);
        icon?.classList.remove('text-red-400');
        icon?.classList.add('text-zinc-300');
        showToast('已取消收藏');
      } else {
        favorites.add(name);
        icon?.classList.add('text-red-400');
        icon?.classList.remove('text-zinc-300');
        showToast('已加入收藏');
      }
      persistFavorites(favorites).then((next) => {
        favorites = next;
      });
    };

    const pillContainer = $('.flex.overflow-x-auto');
    const pills = pillContainer ? $$('a', pillContainer) : [];
    const featuredContainer = $('.flex.items-stretch');
    const moreContainer = $('.grid.grid-cols-2');

    const setActivePill = (activeName) => {
      pills.forEach((pill) => {
        const name = pill.textContent.trim();
        const isActive = name === activeName;
        pill.classList.toggle('bg-primary', isActive);
        pill.classList.toggle('text-white', isActive);
        pill.classList.toggle('shadow-lg', isActive);
        pill.classList.toggle('shadow-primary/20', isActive);
        pill.classList.toggle('bg-white', !isActive);
        pill.classList.toggle('text-[#111813]', !isActive);
        pill.classList.toggle('border', !isActive);
        pill.classList.toggle('border-zinc-100', !isActive);
        pill.classList.toggle('dark:bg-zinc-800', !isActive);
        pill.classList.toggle('dark:text-zinc-300', !isActive);
        pill.classList.toggle('dark:border-zinc-700', !isActive);
      });
    };

    const renderCategory = (name) => {
      const category = data.categories[name];
      if (!category) return;
      if (featuredContainer) {
        featuredContainer.innerHTML = (category.featured || []).map((item) => renderFeaturedCard(item, favorites)).join('');
      }
      if (moreContainer) {
        moreContainer.innerHTML = (category.more || []).map(renderMoreCard).join('');
      }

      $$('.material-symbols-outlined', featuredContainer || document).forEach((icon) => {
        if (getIconName(icon) !== 'favorite') return;
        const button = icon.closest('button');
        if (!button) return;
        bindOnce(button, 'FiberFavorite', () => {
          const name = button.getAttribute('data-fiber-name');
          if (!name) return;
          toggleFavorite(name, icon);
        });
      });
    };

    pills.forEach((pill) => {
      const name = pill.textContent.trim();
      if (!data.categories[name]) return;
      pill.addEventListener('click', (event) => {
        event.preventDefault();
        setActivePill(name);
        renderCategory(name);
      });
    });

    const defaultCategory = data.defaultCategory || Object.keys(data.categories)[0];
    if (defaultCategory) {
      setActivePill(defaultCategory);
      renderCategory(defaultCategory);
    }
  }

  async function initFiberFavorites() {
    let data;
    try {
      data = await apiGet('/api/fiber');
    } catch (error) {
      showToast('加载失败');
      return;
    }
    const favorites = await (async () => {
      try {
        const result = await apiGet('/api/fiber/favorites');
        const list = Array.isArray(result?.favorites) ? result.favorites : [];
        const serverSet = new Set(list.map((v) => String(v).trim()).filter(Boolean));
        if (serverSet.size) return serverSet;
        try {
          const raw = localStorage.getItem(fiberStorage.favorites);
          const parsed = raw ? JSON.parse(raw) : [];
          const cached = new Set(Array.isArray(parsed) ? parsed : []);
          return cached;
        } catch {
          return serverSet;
        }
      } catch {
        try {
          const raw = localStorage.getItem(fiberStorage.favorites);
          const parsed = raw ? JSON.parse(raw) : [];
          return new Set(Array.isArray(parsed) ? parsed : []);
        } catch {
          return new Set();
        }
      }
    })();

    const allItems = [];
    Object.values(data?.categories || {}).forEach((category) => {
      (category.featured || []).forEach((item) => allItems.push(item));
      (category.more || []).forEach((item) => allItems.push(item));
    });
    const list = allItems.filter((item) => favorites.has(item.name));

    const container = $('#wlm-fiber-favorites');
    if (!container) return;
    if (!list.length) {
      container.innerHTML = '<div class="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">还没有收藏，去「膳食纤维」页面点个 ❤️ 吧</div>';
      return;
    }
    container.innerHTML = `
      <div class="grid grid-cols-2 gap-4">
        ${list.map(renderMoreCard).join('')}
      </div>
    `;
  }

  function init() {
    ensurePrivacyLock();
    ensureOfflineBanner();
    wireNav();
    wireNavEverywhere();
    wireBackButtons();
    wireQuickLinks();
    wireSecondaryNavigation();
    startIconObserver();
    replaceMaterialIcons();

    if (page === 'index.html') {
      initDashboard();
    } else if (page === 'trends.html') {
      initTrends();
    } else if (page === 'history.html') {
      initHistory();
    } else if (page === 'record.html') {
      initRecord();
    } else if (page === 'reminders.html') {
      initReminders();
    } else if (page === 'profile.html') {
      initProfile();
    } else if (page === 'ai-report.html') {
      initAiReport();
    } else if (page === 'fiber.html') {
      initFiber();
    } else if (page === 'settings.html') {
      // nothing to fetch yet, wiring is handled by wireSecondaryNavigation()
    } else if (page === 'login.html') {
      initLogin();
    } else if (page === 'about.html') {
      // static
    } else if (page === 'badges.html') {
      // static
    } else if (page === 'fiber-favorites.html') {
      initFiberFavorites();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
