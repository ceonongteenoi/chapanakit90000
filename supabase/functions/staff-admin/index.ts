import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

// Retired legacy endpoint. Account administration is exclusively handled by v67-user-admin,
// which reads and writes the canonical v67_profiles model.
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  return reply(410, {
    error: "legacy_endpoint_retired",
    message: "กรุณาใช้ระบบจัดการบัญชีรุ่นปัจจุบัน",
    endpoint: "v67-user-admin",
  });
});
