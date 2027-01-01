import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { GoogleSignIn } from "@/components/google-sign-in";
import { PlaylistView } from "@/components/playlist-view";
import { today } from "@/lib/format";
import { AUTOMATIC, getAutomatic, getPlaylist, isAutomatic } from "@/lib/playlists";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Playlist" };

async function Load({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const automatic = isAutomatic(id);
  if (!automatic && !z.uuid().safeParse(id).success) notFound();
  const viewer = await getViewer();
  if (!viewer.userId) {
    return (
      <div className="space-y-4">
        <p>Sign in to see your playlists.</p>
        <GoogleSignIn />
      </div>
    );
  }
  if (automatic) {
    const { name, about } = AUTOMATIC[id];
    const songs = await getAutomatic(viewer, id);
    return <PlaylistView playlist={{ id, name, songs }} about={about} copyName={`${name}, ${today()}`} />;
  }
  const playlist = await getPlaylist(viewer.supabase, viewer.userId, id);
  if (!playlist) notFound();
  return <PlaylistView key={playlist.id} playlist={playlist} />;
}

export default function PlaylistPage({ params }: PageProps<"/playlists/[id]">) {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <Suspense fallback={<p>Loading the playlist…</p>}>
        <Load params={params} />
      </Suspense>
    </main>
  );
}
