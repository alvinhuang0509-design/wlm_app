const crypto = require('crypto');
const { getMysqlPool } = require('./mysqlPool');

function toMysqlDatetime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

function base64UrlEncode(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecodeToBuffer(value) {
  const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return Buffer.from(padded, 'base64');
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function timingSafeEqualStr(a, b) {
  const aBuf = Buffer.from(String(a || ''));
  const bBuf = Buffer.from(String(b || ''));
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function getJwtSecret() {
  const secret = process.env.AUTH_JWT_SECRET;
  if (!secret) throw new Error('Missing AUTH_JWT_SECRET');
  return secret;
}

function jwtSign(payload, { expiresInSeconds }) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const exp = now + Number(expiresInSeconds || 3600);

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: now,
      exp,
    })
  );
  const input = `${encodedHeader}.${encodedPayload}`;
  const sig = crypto.createHmac('sha256', getJwtSecret()).update(input).digest();
  return { token: `${input}.${base64UrlEncode(sig)}`, exp };
}

function jwtVerify(token) {
  const raw = String(token || '');
  const parts = raw.split('.');
  if (parts.length !== 3) throw new Error('Invalid token');
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  const input = `${encodedHeader}.${encodedPayload}`;
  const expected = crypto.createHmac('sha256', getJwtSecret()).update(input).digest();
  const actual = base64UrlDecodeToBuffer(encodedSig);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw new Error('Invalid token signature');
  }
  const payload = JSON.parse(base64UrlDecodeToBuffer(encodedPayload).toString('utf8'));
  const exp = Number(payload?.exp);
  if (!Number.isFinite(exp) || exp <= 0) throw new Error('Invalid token exp');
  if (Date.now() / 1000 >= exp) throw new Error('Token expired');
  return payload;
}

function passwordHash(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64);
  return `scrypt$${base64UrlEncode(salt)}$${base64UrlEncode(hash)}`;
}

function passwordVerify(password, encoded) {
  const text = String(encoded || '');
  const parts = text.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = base64UrlDecodeToBuffer(parts[1]);
  const expected = base64UrlDecodeToBuffer(parts[2]);
  const actual = crypto.scryptSync(String(password), salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validateCredentials({ email, password }) {
  const cleanEmail = normalizeEmail(email);
  const cleanPassword = String(password || '').trim();
  if (!cleanEmail || !cleanPassword) throw new Error('Email and password are required');
  if (cleanPassword.length < 6) throw new Error('Password must be at least 6 characters');
  return { email: cleanEmail, password: cleanPassword };
}

function createRefreshToken() {
  return base64UrlEncode(crypto.randomBytes(32));
}

async function issueSession({ userId, email }) {
  const accessTtlSeconds = Number(process.env.AUTH_ACCESS_TTL_SECONDS || 3600);
  const { token: access_token, exp } = jwtSign({ sub: String(userId), email: String(email) }, { expiresInSeconds: accessTtlSeconds });

  const refresh_token = createRefreshToken();
  const refreshHash = sha256Hex(refresh_token);
  const refreshTtlDays = Number(process.env.AUTH_REFRESH_TTL_DAYS || 30);
  const expiresAt = toMysqlDatetime(new Date(Date.now() + refreshTtlDays * 86400 * 1000));

  const pool = getMysqlPool();
  await pool.execute(
    'insert into wlm_refresh_tokens (user_id, token_hash, created_at, expires_at, revoked_at) values (?,?,?,?,null)',
    [String(userId), refreshHash, toMysqlDatetime(new Date()), expiresAt]
  );

  return {
    access_token,
    refresh_token,
    token_type: 'bearer',
    expires_in: accessTtlSeconds,
    expires_at: exp,
  };
}

async function revokeRefreshToken(pool, tokenHash) {
  const revokedAt = toMysqlDatetime(new Date());
  await pool.execute('update wlm_refresh_tokens set revoked_at = ? where token_hash = ? and revoked_at is null', [
    revokedAt,
    String(tokenHash),
  ]);
}

async function mysqlSignup({ email, password }) {
  const creds = validateCredentials({ email, password });
  const pool = getMysqlPool();

  const [existing] = await pool.execute('select id from wlm_users where email = ? limit 1', [creds.email]);
  if (Array.isArray(existing) && existing.length) {
    throw new Error('Email already registered');
  }

  const userId = crypto.randomUUID();
  const now = toMysqlDatetime(new Date());
  await pool.execute('insert into wlm_users (id, email, password_hash, created_at, updated_at) values (?,?,?,?,?)', [
    userId,
    creds.email,
    passwordHash(creds.password),
    now,
    now,
  ]);

  return issueSession({ userId, email: creds.email });
}

async function mysqlLogin({ email, password }) {
  const creds = validateCredentials({ email, password });
  const pool = getMysqlPool();

  const [rows] = await pool.execute('select id, email, password_hash from wlm_users where email = ? limit 1', [creds.email]);
  const user = Array.isArray(rows) && rows.length ? rows[0] : null;
  if (!user || !passwordVerify(creds.password, user.password_hash)) {
    throw new Error('Invalid email or password');
  }

  return issueSession({ userId: user.id, email: user.email });
}

async function mysqlRefresh({ refresh_token, refreshToken }) {
  const token = String(refresh_token || refreshToken || '').trim();
  if (!token) throw new Error('Refresh token is required');

  const pool = getMysqlPool();
  const tokenHash = sha256Hex(token);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      [
        'select t.user_id, u.email',
        'from wlm_refresh_tokens t join wlm_users u on u.id = t.user_id',
        'where t.token_hash = ? and t.revoked_at is null and t.expires_at > UTC_TIMESTAMP(3)',
        'limit 1',
      ].join(' '),
      [tokenHash]
    );
    const row = Array.isArray(rows) && rows.length ? rows[0] : null;
    if (!row) throw new Error('Invalid refresh token');

    // rotate refresh token: revoke old, issue new
    const newRefreshToken = createRefreshToken();
    const newHash = sha256Hex(newRefreshToken);
    const refreshTtlDays = Number(process.env.AUTH_REFRESH_TTL_DAYS || 30);
    const expiresAt = toMysqlDatetime(new Date(Date.now() + refreshTtlDays * 86400 * 1000));
    const createdAt = toMysqlDatetime(new Date());

    await connection.execute('insert into wlm_refresh_tokens (user_id, token_hash, created_at, expires_at, revoked_at) values (?,?,?,?,null)', [
      String(row.user_id),
      newHash,
      createdAt,
      expiresAt,
    ]);
    await connection.execute('update wlm_refresh_tokens set revoked_at = ? where token_hash = ? and revoked_at is null', [
      createdAt,
      tokenHash,
    ]);

    await connection.commit();

    const accessTtlSeconds = Number(process.env.AUTH_ACCESS_TTL_SECONDS || 3600);
    const { token: access_token, exp } = jwtSign(
      { sub: String(row.user_id), email: String(row.email) },
      { expiresInSeconds: accessTtlSeconds }
    );
    return {
      access_token,
      refresh_token: newRefreshToken,
      token_type: 'bearer',
      expires_in: accessTtlSeconds,
      expires_at: exp,
    };
  } catch (error) {
    await connection.rollback().catch(() => null);
    throw error;
  } finally {
    connection.release();
  }
}

async function mysqlGetUserFromAccessToken(accessToken) {
  const payload = jwtVerify(accessToken);
  const userId = String(payload?.sub || '');
  if (!userId) throw new Error('Token missing user id');

  const pool = getMysqlPool();
  const [rows] = await pool.execute('select id, email from wlm_users where id = ? limit 1', [userId]);
  const user = Array.isArray(rows) && rows.length ? rows[0] : null;
  if (!user) throw new Error('User not found');

  return { id: String(user.id), email: String(user.email || '') };
}

function mysqlAuthEnabled() {
  return process.env.AUTH_PROVIDER === 'mysql';
}

function verifyAccessToken(token) {
  return jwtVerify(token);
}

module.exports = {
  mysqlAuthEnabled,
  sha256Hex,
  revokeRefreshToken,
  timingSafeEqualStr,
  jwtVerify,
  verifyAccessToken,
  mysqlSignup,
  mysqlLogin,
  mysqlRefresh,
  mysqlGetUserFromAccessToken,
};
