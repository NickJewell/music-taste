import { createClient } from "@/lib/supabase/server";

/** The database enforces this too, through the policies on track_imports. */
export async function getAdminClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.app_metadata?.role === "admin" ? supabase : null;
}
