'use strict';

const REVIEW_ROLES = new Set(['admin', 'executive', 'treasurer']);
const STATUS = new Set(['open', 'reviewing', 'closed', 'escalated']);
const TAMBONS = new Set(['บ้านเหล่า', 'หนองบัว', 'ป่าแฝก', 'ดอนตาล']);
const KEY_RE = /^[a-f0-9]{64}$/;
const MAX_BODY = 65536;

function send(res, status, body) {
  return res.status(status).json(body);
}

function stagingOnly(env) {
  if (env.V71_NEON_ENV !== 'development' || env.VERCEL_ENV !== 'preview') return false;
  try {
    const u = new URL(env.V71_NEON_DATABASE_URL || '');
    return ['postgres:', 'postgresql:'].includes(u.protocol) && u.hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

function parseBody(req) {
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body || '{}'); } catch { return null; }
  }
  return req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
}

async function authenticate(req, env, fetchImpl) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return { ok: false, status: 401, error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' };
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return { ok: false, status: 503, error: 'ระบบยืนยันตัวตนยังตั้งค่าไม่ครบ' };
  }
  try {
    const response = await fetchImpl(env.SUPABASE_URL.replace(/\/$/, '') + '/auth/v1/user', {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + match[1] },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { ok: false, status: 401, error: 'เซสชันหมดอายุหรือไม่ถูกต้อง' };
    const user = await response.json();
    return user?.id ? { ok: true, userId: user.id } : { ok: false, status: 401, error: 'ไม่พบผู้ใช้ที่ยืนยันตัวตนแล้ว' };
  } catch {
    return { ok: false, status: 503, error: 'ไม่สามารถตรวจสอบสถานะการเข้าสู่ระบบได้' };
  }
}

function validKey(key) {
  return typeof key === 'string' && key.length <= 512 && KEY_RE.test(key);
}

function noFullNationalId(text) {
  const normalized = String(text || '')
    .normalize('NFKC')
    .replace(/[๐-๙]/g, (digit) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(digit)))
    .replace(/\p{Cf}/gu, '');
  // Reject 13-digit identifiers even when separated by common spaces or hyphens.
  return !/(?:^|[^0-9])[0-9](?:[\s().\-–—]*[0-9]){12}(?:[^0-9]|$)/u.test(normalized);
}

function validUserId(id) {
  return typeof id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

function normalizeScopes(scopes) {
  if (!Array.isArray(scopes) || scopes.length > TAMBONS.size ||
      scopes.some((scope) => typeof scope !== 'string' || !TAMBONS.has(scope))) return null;
  return [...new Set(scopes)];
}

function createHandler(deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || global.fetch;
  const neonFactory = deps.neonFactory || ((url) => require('@neondatabase/serverless').neon(url));

  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Allow', 'GET, POST');
    if (!['GET', 'POST'].includes(req.method)) return send(res, 405, { ok: false, error: 'Method not allowed' });
    if (!stagingOnly(env)) return send(res, 503, { ok: false, error: 'V71 staging API is disabled outside the Neon Preview environment' });
    if (Number(req.headers?.['content-length'] || 0) > MAX_BODY) return send(res, 413, { ok: false, error: 'คำขอมีขนาดใหญ่เกินกำหนด' });

    const auth = await authenticate(req, env, fetchImpl);
    if (!auth.ok) return send(res, auth.status, { ok: false, error: auth.error });

    try {
      const sql = neonFactory(env.V71_NEON_DATABASE_URL);
      const accessRows = await sql`
        SELECT app_role, is_active
        FROM public.v70_dev_access
        WHERE user_id = ${auth.userId}
        LIMIT 1
      `;
      const access = accessRows?.[0];
      if (!access || access.is_active !== true || !REVIEW_ROLES.has(access.app_role)) {
        return send(res, 403, { ok: false, error: 'บัญชีนี้ยังไม่ได้รับสิทธิ์จัดการศูนย์ตรวจสอบข้อมูลซ้ำในระบบทดสอบ' });
      }
      const isAdmin = access.app_role === 'admin';
      const scopeRows = isAdmin ? [] : await sql`
        SELECT tambon FROM public.v71_duplicate_review_user_scopes WHERE user_id = ${auth.userId}
      `;
      const allowedScopes = (scopeRows || []).map((r) => r.tambon).filter((t) => TAMBONS.has(t));
      if (!isAdmin && allowedScopes.length === 0) {
        return send(res, 403, { ok: false, error: 'บัญชีนี้ยังไม่ได้กำหนดสิทธิ์เข้าถึงตำบล กรุณาให้ผู้ดูแลกำหนดสิทธิ์ก่อน' });
      }

      if (req.method === 'GET') {
        const cases = await sql`
          SELECT id, case_key, status, assigned_to, assigned_by, assigned_at,
                 created_by, created_at, updated_by, updated_at, version, tambon_scopes
          FROM public.v71_duplicate_review_cases
          WHERE ${isAdmin} OR tambon_scopes && ${allowedScopes}::text[]
          ORDER BY updated_at DESC
          LIMIT 500
        `;
        const notes = await sql`
          SELECT n.case_id, n.note_text, n.created_by, n.created_at
          FROM public.v71_duplicate_review_notes n
          INNER JOIN public.v71_duplicate_review_cases c ON c.id = n.case_id
          WHERE ${isAdmin} OR c.tambon_scopes && ${allowedScopes}::text[]
          ORDER BY n.created_at DESC
          LIMIT 2000
        `;
        const activity = await sql`
          SELECT a.case_id, a.action, a.old_value, a.new_value, a.detail, a.actor, a.created_at
          FROM public.v71_duplicate_review_activity a
          INNER JOIN public.v71_duplicate_review_cases c ON c.id = a.case_id
          WHERE ${isAdmin} OR c.tambon_scopes && ${allowedScopes}::text[]
          ORDER BY a.created_at DESC
          LIMIT 3000
        `;
        return send(res, 200, {
          ok: true, environment: 'neon-v71-staging',
          cases: cases || [], notes: notes || [], activity: activity || [],
        });
      }

      const body = parseBody(req);
      if (!body || typeof body.action !== 'string') return send(res, 400, { ok: false, error: 'รูปแบบคำขอไม่ถูกต้อง' });

      if (body.action === 'list_user_scopes') {
        if (!isAdmin) return send(res, 403, { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการสิทธิ์ตำบลได้' });
        const rows = await sql`
          SELECT a.user_id, a.app_role, a.is_active,
                 COALESCE(array_agg(s.tambon) FILTER (WHERE s.tambon IS NOT NULL), ARRAY[]::text[]) AS tambon_scopes
          FROM public.v70_dev_access a
          LEFT JOIN public.v71_duplicate_review_user_scopes s ON s.user_id = a.user_id
          GROUP BY a.user_id, a.app_role, a.is_active
          ORDER BY a.app_role, a.user_id
          LIMIT 500
        `;
        return send(res, 200, { ok: true, environment: 'neon-v71-staging', users: rows || [] });
      }

      if (body.action === 'set_user_scopes') {
        if (!isAdmin) return send(res, 403, { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการสิทธิ์ตำบลได้' });
        const targetUserId = body.user_id;
        const scopes = normalizeScopes(body.tambon_scopes);
        if (!validUserId(targetUserId) || scopes === null) {
          return send(res, 400, { ok: false, error: 'รหัสผู้ใช้หรือขอบเขตตำบลไม่ถูกต้อง' });
        }
        const targets = await sql`
          SELECT app_role, is_active FROM public.v70_dev_access
          WHERE user_id = ${targetUserId} LIMIT 1
        `;
        const target = targets?.[0];
        if (!target || target.is_active !== true || !['executive', 'treasurer'].includes(target.app_role)) {
          return send(res, 400, { ok: false, error: 'กำหนดสิทธิ์ได้เฉพาะบัญชีเจ้าหน้าที่ที่เปิดใช้งานและมีบทบาท Executive หรือ Treasurer' });
        }
        await sql.transaction([
          sql`DELETE FROM public.v71_duplicate_review_user_scopes
              WHERE user_id = ${targetUserId}
                AND NOT (tambon = ANY(${scopes}::text[]))`,
          ...scopes.map((tambon) => sql`INSERT INTO public.v71_duplicate_review_user_scopes
              (user_id, tambon, created_by)
              VALUES (${targetUserId}, ${tambon}, ${auth.userId})
              ON CONFLICT (user_id, tambon) DO NOTHING`),
        ]);
        return send(res, 200, { ok: true, environment: 'neon-v71-staging', user_id: targetUserId, tambon_scopes: scopes });
      }

      if (body.action === 'sync_cases') {
        if (!Array.isArray(body.cases) || body.cases.length > 250 ||
            body.cases.some((item) => !item || !validKey(item.key) || !STATUS.has(item.status || 'open') ||
              !Array.isArray(item.scopes) || item.scopes.length === 0 || item.scopes.some((scope) => !TAMBONS.has(scope)))) {
          return send(res, 400, { ok: false, error: 'รายการกรณีตรวจสอบไม่ถูกต้อง' });
        }
        let created = 0;
        const uniqueCases = new Map(body.cases.map((item) => [item.key, {
          status: item.status || 'open',
          scopes: [...new Set(item.scopes)].filter((scope) => isAdmin || allowedScopes.includes(scope)),
        }]));
        for (const [key, item] of uniqueCases.entries()) {
          if (!isAdmin && item.scopes.length === 0) continue;
          const initialStatus = item.status;
          const scopes = item.scopes;
          let rows = await sql`
            INSERT INTO public.v71_duplicate_review_cases
              (case_key, status, tambon_scopes, created_by, updated_by)
            VALUES (${key}, ${initialStatus}, ${scopes}, ${auth.userId}, ${auth.userId})
            ON CONFLICT (case_key) DO NOTHING
            RETURNING id
          `;
          if (rows?.length) {
            created++;
            await sql`
              INSERT INTO public.v71_duplicate_review_activity
                (case_id, action, detail, actor)
              VALUES (${rows[0].id}, 'case_created', 'เพิ่มกรณีตรวจสอบจากรายการที่พบในเครื่อง', ${auth.userId})
            `;
          } else {
            // Repeated syncs must not create duplicate "case_created" activity events.
            rows = await sql`
              UPDATE public.v71_duplicate_review_cases
              SET tambon_scopes = ARRAY(
                    SELECT DISTINCT unnest(
                      COALESCE(tambon_scopes, ARRAY[]::text[]) || ${scopes}::text[]
                    )
                  ),
                  updated_by = ${auth.userId},
                  updated_at = now()
              WHERE case_key = ${key}
                AND NOT (COALESCE(tambon_scopes, ARRAY[]::text[]) @> ${scopes}::text[])
              RETURNING id
            `;
          }
        }
        return send(res, 200, { ok: true, environment: 'neon-v71-staging', created });
      }

      const key = body.case_key;
      if (!validKey(key)) return send(res, 400, { ok: false, error: 'รหัสกรณีตรวจสอบไม่ถูกต้อง' });
      const existing = await sql`SELECT id, status, assigned_to FROM public.v71_duplicate_review_cases WHERE case_key = ${key} LIMIT 1`;
      if (!existing?.length) return send(res, 404, { ok: false, error: 'ไม่พบกรณีตรวจสอบ กรุณาซิงก์รายการก่อนดำเนินการ' });
      const caseId = existing[0].id;
      const caseScopeRows = await sql`
        SELECT tambon_scopes FROM public.v71_duplicate_review_cases WHERE id = ${caseId} LIMIT 1
      `;
      const caseScopes = caseScopeRows?.[0]?.tambon_scopes || [];
      if (!isAdmin && !caseScopes.some((scope) => allowedScopes.includes(scope))) {
        return send(res, 404, { ok: false, error: 'ไม่พบกรณีตรวจสอบ หรือไม่มีสิทธิ์เข้าถึงกรณีนี้' });
      }

      if (body.action === 'set_status') {
        if (!STATUS.has(body.status)) return send(res, 400, { ok: false, error: 'สถานะไม่ถูกต้อง' });
        const old = existing[0].status;
        await sql.transaction([
          sql`UPDATE public.v71_duplicate_review_cases
              SET status = ${body.status}, updated_by = ${auth.userId},
                  updated_at = now(), version = version + 1
              WHERE id = ${caseId}`,
          sql`INSERT INTO public.v71_duplicate_review_activity
              (case_id, action, old_value, new_value, actor)
              VALUES (${caseId}, 'status_changed', ${old}, ${body.status}, ${auth.userId})`,
        ]);
        return send(res, 200, { ok: true, environment: 'neon-v71-staging' });
      }

      if (body.action === 'assign') {
        const assignee = typeof body.assigned_to === 'string' ? body.assigned_to.trim() : '';
        if (!assignee || assignee.length > 120 || /[\u0000-\u001f\u007f]/.test(assignee)) {
          return send(res, 400, { ok: false, error: 'ชื่อผู้รับผิดชอบไม่ถูกต้อง' });
        }
        const old = existing[0].assigned_to || '';
        await sql.transaction([
          sql`UPDATE public.v71_duplicate_review_cases
              SET assigned_to = ${assignee}, assigned_by = ${auth.userId},
                  assigned_at = now(), updated_by = ${auth.userId},
                  updated_at = now(), version = version + 1
              WHERE id = ${caseId}`,
          sql`INSERT INTO public.v71_duplicate_review_activity
              (case_id, action, old_value, new_value, actor)
              VALUES (${caseId}, 'assigned', ${old}, ${assignee}, ${auth.userId})`,
        ]);
        return send(res, 200, { ok: true, environment: 'neon-v71-staging' });
      }

      if (body.action === 'add_note') {
        const note = typeof body.note_text === 'string' ? body.note_text.trim() : '';
        if (!note || note.length > 4000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note) || !noFullNationalId(note)) {
          return send(res, 400, { ok: false, error: 'บันทึกไม่ถูกต้อง หรือมีเลขบัตรประชาชน 13 หลัก กรุณาลบข้อมูลอ่อนไหวก่อนบันทึก' });
        }
        await sql.transaction([
          sql`INSERT INTO public.v71_duplicate_review_notes (case_id, note_text, created_by)
              VALUES (${caseId}, ${note}, ${auth.userId})`,
          sql`INSERT INTO public.v71_duplicate_review_activity
              (case_id, action, detail, actor)
              VALUES (${caseId}, 'note_added', 'เพิ่มบันทึกผลการตรวจสอบ', ${auth.userId})`,
          sql`UPDATE public.v71_duplicate_review_cases
              SET updated_by = ${auth.userId}, updated_at = now(), version = version + 1
              WHERE id = ${caseId}`,
        ]);
        return send(res, 201, { ok: true, environment: 'neon-v71-staging' });
      }

      return send(res, 400, { ok: false, error: 'ไม่รองรับคำสั่งนี้' });
    } catch (error) {
      return send(res, 500, { ok: false, error: 'เกิดข้อผิดพลาดในการทำงานกับฐานข้อมูลทดสอบ' });
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.stagingOnly = stagingOnly;
module.exports.validKey = validKey;
module.exports.noFullNationalId = noFullNationalId;
module.exports.validUserId = validUserId;
module.exports.normalizeScopes = normalizeScopes;
