'use strict';

const ALLOWED_ROLES = new Set(['admin', 'executive', 'treasurer']);
const MAX_DESCRIPTION_LENGTH = 200;

function send(res, status, payload) {
  return res.status(status).json(payload);
}

function isDevelopmentNeonEnvironment(env) {
  if (env.V70_NEON_ENV !== 'development') return false;
  if (env.VERCEL_ENV && env.VERCEL_ENV !== 'preview') return false;
  const url = env.NEON_DATABASE_URL || '';
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:') && parsed.hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

async function authenticate(req, env, fetchImpl) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return { ok: false, status: 401, error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' };
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return { ok: false, status: 503, error: 'ระบบยืนยันตัวตนยังตั้งค่าไม่ครบ' };
  }

  const base = env.SUPABASE_URL.replace(/\/$/, '');
  let authResponse;
  try {
    authResponse = await fetchImpl(`${base}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${match[1]}`,
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, status: 503, error: 'ไม่สามารถตรวจสอบสถานะการเข้าสู่ระบบได้' };
  }
  if (!authResponse.ok) return { ok: false, status: 401, error: 'เซสชันหมดอายุหรือไม่ถูกต้อง' };

  let user;
  try { user = await authResponse.json(); } catch {
    return { ok: false, status: 401, error: 'ไม่สามารถยืนยันตัวตนได้' };
  }
  if (!user?.id) return { ok: false, status: 401, error: 'ไม่พบผู้ใช้ที่ยืนยันตัวตนแล้ว' };
  return { ok: true, userId: user.id };
}

function createHandler(deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || global.fetch;
  const neonFactory = deps.neonFactory || ((connectionString) => {
    const { neon } = require('@neondatabase/serverless');
    return neon(connectionString);
  });

  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Allow', 'GET, POST');

    if (!['GET', 'POST'].includes(req.method)) {
      return send(res, 405, { ok: false, error: 'Method not allowed' });
    }
    if (!isDevelopmentNeonEnvironment(env)) {
      return send(res, 503, { ok: false, error: 'V70 development API is disabled outside the Neon preview environment' });
    }
    if (Number(req.headers?.['content-length'] || 0) > 2048) {
      return send(res, 413, { ok: false, error: 'คำขอมีขนาดใหญ่เกินกำหนด' });
    }

    const auth = await authenticate(req, env, fetchImpl);
    if (!auth.ok) return send(res, auth.status, { ok: false, error: auth.error });

    try {
      const sql = neonFactory(env.NEON_DATABASE_URL);
      const profiles = await sql`
        SELECT user_id, app_role, app_active AS is_active
        FROM public.v67_profiles
        WHERE user_id = ${auth.userId}
        LIMIT 1
      `;
      const profile = profiles?.[0];
      if (!profile || profile.is_active !== true) {
        return send(res, 403, { ok: false, error: 'บัญชีนี้ไม่มีสิทธิ์ใช้ระบบพัฒนา' });
      }

      if (req.method === 'GET') {
        const rows = await sql`
          SELECT
            (SELECT count(*)::int FROM public.v70_journal_entries) AS journal_drafts_and_entries,
            (SELECT count(*)::int FROM public.v70_receipt_batches) AS receipt_batches,
            (SELECT count(*)::int FROM public.v70_period_closes) AS period_closes
        `;
        return send(res, 200, {
          ok: true,
          environment: 'neon-development',
          role: profile.app_role,
          capabilities: ['read-development-status', ...(ALLOWED_ROLES.has(profile.app_role) ? ['create-journal-draft'] : [])],
          counts: rows?.[0] || {},
        });
      }

      if (!ALLOWED_ROLES.has(profile.app_role)) {
        return send(res, 403, { ok: false, error: 'บทบาทนี้ไม่มีสิทธิ์สร้างรายการบัญชีทดลอง' });
      }

      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      if (body.action !== 'create_journal_draft') {
        return send(res, 400, { ok: false, error: 'ไม่รองรับคำสั่งนี้' });
      }
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      if (!description || description.length > MAX_DESCRIPTION_LENGTH || /[\u0000-\u001f]/.test(description)) {
        return send(res, 400, { ok: false, error: `รายละเอียดต้องมี 1-${MAX_DESCRIPTION_LENGTH} ตัวอักษร` });
      }
      const entryDate = body.entry_date || new Date().toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate) || Number.isNaN(Date.parse(`${entryDate}T00:00:00Z`))) {
        return send(res, 400, { ok: false, error: 'รูปแบบวันที่ไม่ถูกต้อง' });
      }

      const { randomUUID } = require('node:crypto');
      const id = randomUUID();
      const journalNo = `DEV-${entryDate.replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
      const queries = [
        sql`
          INSERT INTO public.v70_journal_entries
            (id, journal_no, entry_date, description, status, created_by)
          VALUES
            (${id}, ${journalNo}, ${entryDate}, ${description}, 'draft', ${auth.userId})
          RETURNING id, journal_no, entry_date, status, created_at
        `,
        sql`
          INSERT INTO public.v70_audit_events
            (actor_user_id, actor_role, table_name, record_id, action, after_data)
          VALUES
            (${auth.userId}, ${profile.app_role}, 'v70_journal_entries', ${id}, 'INSERT', ${JSON.stringify({ source: 'v70-preview-api', status: 'draft' })}::jsonb)
        `,
      ];
      const result = await sql.transaction(queries);
      const created = result?.[0]?.[0];
      if (!created) throw new Error('Draft creation returned no row');
      return send(res, 201, { ok: true, environment: 'neon-development', entry: created });
    } catch {
      // Do not return SQL, connection strings, tokens, or database error details to clients.
      return send(res, 500, { ok: false, error: 'เกิดข้อผิดพลาดในการทำงานกับฐานข้อมูลทดสอบ' });
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.isDevelopmentNeonEnvironment = isDevelopmentNeonEnvironment;
