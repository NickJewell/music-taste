import { createServiceClient } from "@/lib/supabase/service";
import { getViewer } from "@/lib/viewer";

/**
 * Notes that a signed-in user has the app open, so tonight's job makes them a new list.
 * Answers with the style they've saved, so a change on one device reaches the others.
 */
export async function POST() {
  const { supabase, userId } = await getViewer();
  if (userId) {
    const { error } = await createServiceClient().rpc("record_visit", { p_user_id: userId });
    if (error) {
      console.error("Recording a visit failed:", error);
      return new Response(null, { status: 500 });
    }
    const saved = await supabase.from("user_profiles").select("look").eq("id", userId).maybeSingle();
    if (!saved.error) return Response.json({ look: saved.data?.look ?? null });
    console.error("Loading a style failed:", saved.error);
  }
  return new Response(null, { status: 204 });
}
