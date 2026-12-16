import "server-only";
import { createClient } from "@supabase/supabase-js";

export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    || process.env.SUPABASE_SECRET_KEY
    || process.env.SUPABASE_SECRETE_KEY;
  if (!url || !serviceKey) throw new Error("Missing Supabase URL or service role key.");
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
