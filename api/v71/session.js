'use strict';

const {
  ALLOWED_ROLES,
  isPreviewEnvironment,
  parseBearer,
  sendJson,
  getNeonSql,
  verifySupabaseAccessToken
} = require('../../lib/v71-backend');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
  }

  // Preview-only guard protects Production from development database access.
  if (!isPreviewEnvironment()) {
    return sendJson(res, 404, { ok: false, error: 'not_found' });
  }

  const token = parseBearer(req.headers.authorization);
  if (!token) {
    return sendJson(res, 401, { ok: false, error: 'authentication_required' });
  }

  try {
    // Never trust user_id, role, or tambon sent by the browser.
    const user = await verifySupabaseAccessToken(token);
    const sql = getNeonSql();

    // The configured connection must be the restricted v70_api role.
    // It has SELECT only on the development access/scope allowlists.
    const accessRows = await sql`
      select app_role, is_active
      from public.v70_dev_access
      where user_id = ${user.id}
      limit 1
    `;

    const access = accessRows[0];
    if (!access || access.is_active !== true ||
        !ALLOWED_ROLES.has(access.app_role)) {
      return sendJson(res, 403, { ok: false, error: 'access_denied' });
    }

    const [tambonRows, fundRows] = await Promise.all([
      sql`
        select tambon_id
        from public.v70_dev_user_tambon_scopes
        where user_id = ${user.id}
        order by tambon_id
      `,
      sql`
        select fund_id
        from public.v70_dev_user_fund_scopes
        where user_id = ${user.id}
        order by fund_id
      `
    ]);

    return sendJson(res, 200, {
      ok: true,
      user: { id: user.id },
      access: {
        role: access.app_role,
        tambonIds: tambonRows.map(row => row.tambon_id),
        fundIds: fundRows.map(row => row.fund_id)
      },
      environment: 'development'
    });
  } catch (error) {
    if (error && error.code === 'invalid_session') {
      return sendJson(res, 401, { ok: false, error: 'invalid_session' });
    }
    if (error && error.code === 'auth_unavailable') {
      return sendJson(res, 503, { ok: false, error: 'identity_provider_unavailable' });
    }
    // Keep infrastructure details in server logs only; never send them to clients.
    console.error('V71 preview session validation failed:', error && error.message);
    return sendJson(res, 503, { ok: false, error: 'backend_unavailable' });
  }
};
