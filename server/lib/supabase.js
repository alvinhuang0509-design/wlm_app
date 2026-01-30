const { mysqlConfigured } = require('./mysqlPool');
const {
  verifyAccessToken,
  mysqlLogin,
  mysqlSignup,
  mysqlRefresh,
  mysqlGetUserFromAccessToken,
} = require('./mysqlAuth');

function supabaseConfig() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  return { supabaseUrl, supabaseAnonKey };
}

function authProvider() {
  const explicit = String(process.env.AUTH_PROVIDER || '').trim().toLowerCase();
  if (explicit) return explicit;
  if (mysqlConfigured()) return 'mysql';
  const { supabaseUrl, supabaseAnonKey } = supabaseConfig();
  if (supabaseUrl || supabaseAnonKey) return 'supabase';
  return 'none';
}

function getAuthorizationToken(req) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : null;
}

function supabaseEnabledForRequest(req) {
  const provider = authProvider();
  if (provider === 'mysql') {
    if (!mysqlConfigured()) return false;
    const token = getAuthorizationToken(req);
    return Boolean(token);
  }

  if (provider === 'supabase') {
    const { supabaseUrl, supabaseAnonKey } = supabaseConfig();
    if (!supabaseUrl || !supabaseAnonKey) return false;
    return Boolean(getAuthorizationToken(req));
  }

  return false;
}

function base64UrlDecode(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return Buffer.from(padded, 'base64').toString('utf8');
}

function decodeJwtPayload(token) {
  try {
    const parts = String(token).split('.');
    if (parts.length < 2) return null;
    return JSON.parse(base64UrlDecode(parts[1]));
  } catch {
    return null;
  }
}

function requireSupabaseAuth(req) {
  const token = getAuthorizationToken(req);
  if (!token) throw new Error('Missing Authorization token');
  if (authProvider() === 'mysql') {
    verifyAccessToken(token);
  }
  return token;
}

function getSupabaseUserId(req) {
  const token = requireSupabaseAuth(req);
  const payload = authProvider() === 'mysql' ? verifyAccessToken(token) : decodeJwtPayload(token);
  const userId = payload?.sub;
  if (!userId) throw new Error('Supabase token missing user id');
  return String(userId);
}

async function supabaseFetch(req, url, options) {
  const { supabaseAnonKey } = supabaseConfig();
  const token = getAuthorizationToken(req);

  const response = await fetch(url, {
    ...options,
    headers: {
      apikey: supabaseAnonKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((options && options.headers) || {}),
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Supabase request failed (${response.status})`);
  }

  if (response.status === 204) return null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return response.json();
  return response.text();
}

async function supabaseLogin({ email, password }) {
  if (authProvider() === 'mysql') return mysqlLogin({ email, password });
  const { supabaseUrl, supabaseAnonKey } = supabaseConfig();
  if (!supabaseUrl || !supabaseAnonKey) throw new Error('Missing SUPABASE_URL/SUPABASE_ANON_KEY');
  if (!email || !password) throw new Error('Email and password are required');

  const url = `${supabaseUrl}/auth/v1/token?grant_type=password`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || 'Supabase login failed');
  }
  return response.json();
}

async function supabaseSignup({ email, password }) {
  if (authProvider() === 'mysql') return mysqlSignup({ email, password });
  const { supabaseUrl, supabaseAnonKey } = supabaseConfig();
  if (!supabaseUrl || !supabaseAnonKey) throw new Error('Missing SUPABASE_URL/SUPABASE_ANON_KEY');
  if (!email || !password) throw new Error('Email and password are required');

  const url = `${supabaseUrl}/auth/v1/signup`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || 'Supabase signup failed');
  }
  return response.json();
}

async function supabaseRefresh({ refresh_token, refreshToken }) {
  if (authProvider() === 'mysql') return mysqlRefresh({ refresh_token, refreshToken });
  const { supabaseUrl, supabaseAnonKey } = supabaseConfig();
  if (!supabaseUrl || !supabaseAnonKey) throw new Error('Missing SUPABASE_URL/SUPABASE_ANON_KEY');
  const token = refresh_token || refreshToken;
  if (!token) throw new Error('Refresh token is required');

  const url = `${supabaseUrl}/auth/v1/token?grant_type=refresh_token`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ refresh_token: token }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || 'Supabase token refresh failed');
  }
  return response.json();
}

async function supabaseGetUser(req) {
  if (authProvider() === 'mysql') {
    const token = requireSupabaseAuth(req);
    return mysqlGetUserFromAccessToken(token);
  }

  const { supabaseUrl } = supabaseConfig();
  requireSupabaseAuth(req);
  return supabaseFetch(req, `${supabaseUrl}/auth/v1/user`, { method: 'GET' });
}

module.exports = {
  decodeJwtPayload,
  requireSupabaseAuth,
  getSupabaseUserId,
  supabaseConfig,
  supabaseEnabledForRequest,
  supabaseFetch,
  supabaseLogin,
  supabaseSignup,
  supabaseRefresh,
  supabaseGetUser,
};
