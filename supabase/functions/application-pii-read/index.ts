import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createApplicantPiiReadHandler } from "../_shared/applicant-pii-read-handler.mjs";

const handler = createApplicantPiiReadHandler({
  createClient,
  env: (name: string) => Deno.env.get(name) || "",
});

Deno.serve(handler);
