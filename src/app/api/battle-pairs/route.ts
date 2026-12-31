import { getBattlePairs } from "@/lib/battles";
import { getViewer } from "@/lib/viewer";

export async function GET() {
  try {
    return Response.json(await getBattlePairs(await getViewer()));
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Couldn't load more songs." }, { status: 500 });
  }
}
