'use strict';

const {
  json,
  methodNotAllowed,
  handleError,
  getAuthenticatedStaff,
  getNeonSql,
  canReadAllTambons,
  ApiError,
} = require('../_lib/security');

module.exports = async function tambons(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const staff = await getAuthenticatedStaff(req);
    const sql = getNeonSql();
    let rows;
    if (canReadAllTambons(staff)) {
      rows = await sql`
        SELECT id, code, name
        FROM public.v67_tambons
        WHERE active = TRUE
        ORDER BY name
      `;
    } else {
      if (!staff.tambonId) {
        throw new ApiError(403, 'TAMBON_SCOPE_REQUIRED', 'บัญชีนี้ยังไม่ได้กำหนดพื้นที่รับผิดชอบ');
      }
      rows = await sql`
        SELECT id, code, name
        FROM public.v67_tambons
        WHERE active = TRUE AND id = ${staff.tambonId}
        ORDER BY name
      `;
    }
    return json(res, 200, { ok: true, items: rows });
  } catch (error) {
    return handleError(res, error);
  }
};
