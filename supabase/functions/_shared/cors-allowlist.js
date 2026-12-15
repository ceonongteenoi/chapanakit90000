const ALLOW_HEADERS = "authorization, apikey, content-type, x-client-info, x-retry-count, traceparent, tracestate, baggage";
const ALLOW_METHODS = "POST, OPTIONS";
function parseOrigin(value) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.origin !== value || url.username || url.password) return null;
    return url.origin;
  } catch { return null; }
}
/** @returns {{ allowed: boolean, headers: Record<string, string> }} */
export function corsForRequest(request, configuredOrigins = "") {
  const origin = request.headers.get("Origin");
  if (!origin) return { allowed: true, headers: {} };
  const entries = String(configuredOrigins).split(",").map((v) => v.trim()).filter(Boolean);
  const allowedOrigins = new Set();
  let configValid = entries.length > 0;
  for (const entry of entries) {
    const parsed = parseOrigin(entry);
    if (!parsed) configValid = false;
    else allowedOrigins.add(parsed);
  }
  const requestOrigin = parseOrigin(origin);
  if (!configValid || !requestOrigin || !allowedOrigins.has(requestOrigin))
    return { allowed: false, headers: { Vary: "Origin" } };
  return { allowed: true, headers: {
    "Access-Control-Allow-Origin": requestOrigin,
    "Access-Control-Allow-Headers": ALLOW_HEADERS,
    "Access-Control-Allow-Methods": ALLOW_METHODS,
    "Vary": "Origin",
  }};
}
