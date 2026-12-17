import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createApplicationReadHandler } from "./handler.ts";

Deno.serve(createApplicationReadHandler({ createClient }));
