import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createApplicationReviewHandler } from "./handler.mjs";

const handler = createApplicationReviewHandler({
  createClient,
  env: (name: string) => Deno.env.get(name) || "",
});

Deno.serve(handler);
