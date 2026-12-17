export function normalizeMemberUsername(value) {
  const username = String(value ?? "").trim().toLowerCase();
  return /^[a-z0-9_]{4,20}$/.test(username) ? username : null;
}
export function validateMemberPassword(value) {
  const password = String(value ?? "");
  return password.length >= 6 && password.length <= 128 && !/[\u0000-\u001f\u007f]/.test(password);
}
export function memberCredentialIsActivated(row) {
  return !!row && typeof row.username === "string" && !!row.password_hash &&
    !!row.password_salt && Number.isInteger(row.password_iterations) && row.password_iterations >= 100000 && row.password_iterations <= 500000;
}
