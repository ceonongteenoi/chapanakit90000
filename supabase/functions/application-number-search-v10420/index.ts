import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createApplicationNumberSearchHandler } from "./handler.mjs";

const handler = createApplicationNumberSearchHandler({
  createClient,
  env: (name: string) => Deno.env.get(name) || "",
});

Deno.serve(handler);
