'use strict';

const { json, methodNotAllowed, handleError, getNeonSql } = require('./_lib/security');

module.exports = async function health(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const sql = getNeonSql();
    await sql`SELECT 1 AS ok`;
    return json(res, 200, {
      ok: true,
      service: 'chapanakit-v70-api',
      database: 'connected',
      authConfigured: Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY)),
    });
  } catch (error) {
    return handleError(res, error);
  }
};
