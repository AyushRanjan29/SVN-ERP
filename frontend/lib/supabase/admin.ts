import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Server-only client for scheduled back-office work. Never import from a client component. */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Scheduled fee processing is missing server database credentials.");
  return createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
}
