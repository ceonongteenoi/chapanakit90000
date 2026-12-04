'use strict';

const { neon } = require('@neondatabase/serverless');

const ALLOWED_ROLES = new Set([
  'admin',
  'executive',
  'treasurer',
  'registrar',
  'collector',
  'auditor',
  'member'
]);

function isPreviewEnvironment(env = process.env) {
  return env.VERCEL_ENV === 'preview' && env.V70_NEON_ENV === 'development';
}

function parseBearer(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^Bearer\s+([^\s]+)$/i);
  if (!match || match[1].length > 8192) return null;
  return match[1];
}

function setSecurityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(res, status, payload) {
  setSecurityHeaders(res);
  res.status(status).json(payload);
}

function getNeonSql(env = process.env) {
  if (!env.NEON_DATABASE_URL) throw new Error('backend_not_configured');
  return neon(env.NEON_DATABASE_URL, {
    fetchOptions: { cache: 'no-store' }
  });
}

async function verifySupabaseAccessToken(token, env = process.env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new Error('auth_not_configured');
  }

  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  const response = await fetch(base + '/auth/v1/user', {
    method: 'GET',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + token
    },
    signal: AbortSignal.timeout(8000)
  });

  if (response.status === 401 || response.status === 403) {
    const error = new Error('invalid_session');
    error.code = 'invalid_session';
    throw error;
  }
  if (!response.ok) {
    const error = new Error('auth_unavailable');
    error.code = 'auth_unavailable';
    throw error;
  }

  const user = await response.json();
  if (!user || typeof user.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user.id)) {
    const error = new Error('invalid_session');
    error.code = 'invalid_session';
    throw error;
  }

  return { id: user.id };
}

module.exports = {
  ALLOWED_ROLES,
  isPreviewEnvironment,
  parseBearer,
  sendJson,
  getNeonSql,
  verifySupabaseAccessToken
};
