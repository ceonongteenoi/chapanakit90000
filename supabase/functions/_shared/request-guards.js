const DEFAULT_MAX_JSON_BODY_BYTES = 64 * 1024;
/** @returns {{ ok: false, status: number, error: string }} */
function failure(status, error) { return { ok: false, status, error }; }
/** @param {Request} request @param {number} [maxBytes] @returns {Promise<{ ok: true, value: Record<string, unknown> } | { ok: false, status: number, error: string }>} */
export async function readJsonBody(request, maxBytes = DEFAULT_MAX_JSON_BODY_BYTES) {
  const contentType = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (!contentType || (contentType !== "application/json" && !/^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(contentType))) {
    return failure(415, "Content-Type must be application/json");
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) return failure(400, "Invalid Content-Length");
    if (Number(declaredLength) > maxBytes) return failure(413, "Request body too large");
  }
  if (!request.body) return failure(400, "Invalid JSON body");
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("Request body too large").catch(() => {});
        return failure(413, "Request body too large");
      }
      chunks.push(value);
    }
  } catch {
    return failure(400, "Unable to read request body");
  } finally {
    try { reader.releaseLock(); } catch { /* stream already cancelled */ }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (value === null || typeof value !== "object" || Array.isArray(value)) return failure(400, "JSON body must be an object");
    return { ok: true, value };
  } catch {
    return failure(400, "Invalid JSON body");
  }
}
export { DEFAULT_MAX_JSON_BODY_BYTES };
