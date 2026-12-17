export const MEMBER_PORTAL_RATE_LIMITS = Object.freeze({
  member_login: Object.freeze({ limit: 60, windowSeconds: 600 }),
  member_activate: Object.freeze({ limit: 20, windowSeconds: 600 }),
});

export function normalizeClientIp(value) {
  const input = String(value || "").trim();
  if (!input || input.length > 64 || input.includes(",")) return null;

  const ipv4 = input.split(".");
  if (ipv4.length === 4 && ipv4.every(part => /^\\d{1,3}$/.test(part) && Number(part) <= 255)) {
    return ipv4.map(Number).join(".");
  }

  if (!input.includes(":") || !/^[0-9a-fA-F:.]+$/.test(input)) return null;
  try {
    const host = new URL("http://[" + input + "]/").hostname;
    if (!host.startsWith("[") || !host.endsWith("]")) return null;
    return host.slice(1, -1).toLowerCase();
  } catch {
    return null;
  }
}

// Supabase's hosted Edge Functions run behind its Cloudflare gateway.
// Do not use X-Forwarded-For: callers can supply spoofed values in that list.
export function getTrustedClientIp(headers) {
  return normalizeClientIp(headers?.get?.("cf-connecting-ip"));
}
