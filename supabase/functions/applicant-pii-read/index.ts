import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createApplicantPiiReadHandler } from "./handler.mjs";

function loadApplicantPiiKeyring() {
  const raw = Deno.env.get("APPLICANT_PII_KEYRING_JSON") || "";
  if (!raw) throw new Error("Applicant PII keyring secret is not configured");
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Applicant PII keyring secret is malformed");
  }
  return parsed;
}

Deno.serve(createApplicantPiiReadHandler({
  createClient,
  loadKeyring: loadApplicantPiiKeyring,
}));
