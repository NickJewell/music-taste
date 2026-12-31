import { createServiceClient } from "@/lib/supabase/service";
import { getViewer } from "@/lib/viewer";

/** Notes that a signed-in user has the app open, so tonight's job makes them a new list. */
export async function POST() {
  const { userId } = await getViewer();
  if (userId) {
    const { error } = await createServiceClient().rpc("record_visit", { p_user_id: userId });
    if (error) {
      console.error("Recording a visit failed:", error);
      return new Response(null, { status: 500 });
    }
  }
  return new Response(null, { status: 204 });
}
