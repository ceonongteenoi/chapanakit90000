'use strict';

const { json, methodNotAllowed, handleError, getAuthenticatedStaff } = require('../_lib/security');

module.exports = async function session(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const staff = await getAuthenticatedStaff(req);
    return json(res, 200, {
      ok: true,
      user: {
        id: staff.userId,
        role: staff.role,
        tambonId: staff.tambonId,
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
};
