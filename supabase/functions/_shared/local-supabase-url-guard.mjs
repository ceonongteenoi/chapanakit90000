const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Validate a Supabase API URL for a future disposable local-only test runner.
 * This is a URL policy check only; it does not perform network access.
 */
export function assertLocalSupabaseUrl(value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError("SUPABASE_URL must be a non-empty URL string");
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError("SUPABASE_URL must be a valid absolute URL");
  }

  if (url.protocol !== "http:") throw new Error("Local Supabase URL must use http");
  if (!LOCAL_HOSTS.has(url.hostname.toLowerCase())) throw new Error("Refusing non-loopback Supabase host");
  if (url.username !== "" || url.password !== "") throw new Error("Credentials must not be embedded in SUPABASE_URL");
  if (url.search !== "" || url.hash !== "") throw new Error("SUPABASE_URL must not contain query or fragment data");
  if (url.pathname !== "/" && url.pathname !== "") throw new Error("SUPABASE_URL must be the local API origin, without a path");
  if (!url.port) throw new Error("SUPABASE_URL must include an explicit local port");

  return url.origin;
}
