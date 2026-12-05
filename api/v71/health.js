'use strict';

const {
  isPreviewEnvironment,
  sendJson,
  getNeonSql
} = require('../../lib/v71-backend');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
  }

  // Fail closed: this development backend must never run in Production.
  if (!isPreviewEnvironment()) {
    return sendJson(res, 404, { ok: false, error: 'not_found' });
  }

  try {
    const sql = getNeonSql();
    await sql`select 1 as ok`;
    return sendJson(res, 200, {
      ok: true,
      service: 'v71-backend',
      environment: 'development',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    // Do not return connection strings, SQL, hostnames, or provider diagnostics.
    return sendJson(res, 503, {
      ok: false,
      service: 'v71-backend',
      error: 'backend_unavailable'
    });
  }
};
