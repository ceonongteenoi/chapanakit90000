import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: CORS_HEADERS });

Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return reply(405, { error: "Method not allowed", code: "method_not_allowed" });
  }

  // V104.52: fail closed. The legacy RPC persists plaintext applicant identity data.
  // The signed-envelope verifier and encrypted PII persistence path are not yet
  // integrated end-to-end, so this endpoint must not accept or process submissions.
  return reply(503, {
    error: "ระบบรับสมัครยังไม่พร้อมให้บริการ เนื่องจากกำลังปรับปรุงความปลอดภัยของข้อมูล",
    code: "secure_submission_unavailable",
    retryable: true,
  });
});
