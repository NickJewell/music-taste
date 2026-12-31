import { z } from "zod";
import { getDive } from "@/lib/dives";
import { getViewer } from "@/lib/viewer";

/** How a dive is getting on. The page asks every couple of seconds until it's finished. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to see your dives." }, { status: 401 });
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "No such dive." }, { status: 404 });
  try {
    const dive = await getDive(supabase, id);
    return dive ? Response.json(dive) : Response.json({ error: "No such dive." }, { status: 404 });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Couldn't load that dive." }, { status: 500 });
  }
}
