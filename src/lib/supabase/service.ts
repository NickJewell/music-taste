import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Uses the secret key and skips row-level security. Check who the user is before calling. */
export function createServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
