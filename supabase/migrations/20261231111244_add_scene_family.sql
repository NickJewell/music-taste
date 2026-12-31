-- A short fixed list of scene families, used to filter out a listener's usual scenes.
-- scene_lineage stays as the detailed free-text description.
alter table public.tracks
  add column scene_family text
  check (scene_family in ('jazz', 'indie', 'electronic', 'soul', 'folk'));

create index idx_tracks_scene_family on public.tracks (scene_family);
