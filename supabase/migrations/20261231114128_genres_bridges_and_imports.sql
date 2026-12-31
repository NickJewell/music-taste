-- Allow all 16 scene families on tracks.
alter table public.tracks drop constraint tracks_scene_family_check;
alter table public.tracks add constraint tracks_scene_family_check check (scene_family in
  ('jazz','electronic','soul','indie','folk','hip hop','rock','punk','metal','reggae','blues',
   'pop','Latin','classical','global','stage and screen'));

-- The genre tree. Families are the rows with no parent.
create table public.genres (
  id bigint generated always as identity primary key,
  name text not null unique,
  parent_id bigint references public.genres (id),
  wikidata_id text,
  discogs_style text,
  check (parent_id <> id)
);
create index idx_genres_parent_id on public.genres (parent_id);

-- Which genres a track belongs to, and where each tag came from.
create table public.track_genres (
  track_id uuid not null references public.tracks (id) on delete cascade,
  genre_id bigint not null references public.genres (id),
  is_primary boolean not null default false,
  -- core: counts towards genre ELO. related: browsing and discovery only.
  strength text not null check (strength in ('core', 'related')),
  check (strength = 'core' or not is_primary),
  source text not null check (source in ('discogs', 'claude', 'editor')),
  primary key (track_id, genre_id)
);
create index idx_track_genres_genre_id on public.track_genres (genre_id);
create unique index idx_track_genres_one_primary on public.track_genres (track_id) where is_primary;

-- A track's rating within one genre. A row appears after its first battle there.
create table public.track_genre_elo (
  track_id uuid not null references public.tracks (id) on delete cascade,
  genre_id bigint not null references public.genres (id),
  elo double precision not null,
  battles integer not null default 0 check (battles >= 0),
  is_provisional boolean generated always as (battles < 10) stored,
  primary key (track_id, genre_id)
);
create index idx_track_genre_elo_ranking on public.track_genre_elo (genre_id, elo desc);

-- Every core genre two tracks share, including parent genres: where a battle counts.
create function public.shared_genres(track_a uuid, track_b uuid)
returns table (genre_id bigint)
language sql stable security invoker set search_path = ''
as $$
  with recursive lineage as (
    select tg.track_id, g.id, g.parent_id
    from public.track_genres tg join public.genres g on g.id = tg.genre_id
    where tg.track_id in (track_a, track_b) and tg.strength = 'core'
    union
    select l.track_id, g.id, g.parent_id
    from lineage l join public.genres g on g.id = l.parent_id
  )
  select id from lineage where track_id = track_a
  intersect
  select id from lineage where track_id = track_b
$$;

-- Same access rules as tracks: anyone can read, only the server can write.
alter table public.genres enable row level security;
alter table public.track_genres enable row level security;
alter table public.track_genre_elo enable row level security;
revoke all on public.genres, public.track_genres, public.track_genre_elo from anon, authenticated;
grant select on public.genres, public.track_genres, public.track_genre_elo to anon, authenticated;
grant select, insert, update, delete on public.genres, public.track_genres, public.track_genre_elo to service_role;
create policy "Anyone can read genres" on public.genres for select to anon, authenticated using (true);
create policy "Anyone can read track genres" on public.track_genres for select to anon, authenticated using (true);
create policy "Anyone can read genre ratings" on public.track_genre_elo for select to anon, authenticated using (true);

-- The longer editorial write-up, with the pages its facts were checked against.
alter table public.tracks add column overview text;
alter table public.tracks add column overview_sources text[] not null default '{}';

-- Open-ended bridge phrases. One row per phrase, in its own words.
create table public.track_bridges (
  id bigint generated always as identity primary key,
  track_id uuid not null references public.tracks (id) on delete cascade,
  phrase text not null,
  embedding vector(1536),
  embedding_model text,
  unique (track_id, phrase)
);

-- Confirmed links between phrases on different tracks, with the reason they match.
create table public.bridge_links (
  bridge_a bigint not null references public.track_bridges (id) on delete cascade,
  bridge_b bigint not null references public.track_bridges (id) on delete cascade,
  reason text not null,
  similarity double precision,
  created_at timestamptz not null default now(),
  primary key (bridge_a, bridge_b),
  check (bridge_a < bridge_b)
);
create index idx_bridge_links_bridge_b on public.bridge_links (bridge_b);

-- Songs an admin has imported that are waiting for scores and notes.
create table public.track_imports (
  id bigint generated always as identity primary key,
  itunes_track_id text not null unique,
  artist text not null,
  title text not null,
  album text,
  artwork_url text,
  preview_url text not null,
  list_name text,
  status text not null default 'pending' check (status in ('pending', 'done', 'rejected')),
  created_at timestamptz not null default now()
);

-- True only for accounts whose app_metadata role is admin. Users can't edit app_metadata.
create function public.is_admin()
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin', false)
$$;

alter table public.track_bridges enable row level security;
alter table public.bridge_links enable row level security;
alter table public.track_imports enable row level security;
revoke all on public.track_bridges, public.bridge_links, public.track_imports from anon, authenticated;
grant select on public.track_bridges, public.bridge_links to anon, authenticated;
grant select, insert on public.track_imports to authenticated;
grant select, insert, update, delete on public.track_bridges, public.bridge_links, public.track_imports to service_role;
create policy "Anyone can read bridges" on public.track_bridges for select to anon, authenticated using (true);
create policy "Anyone can read bridge links" on public.bridge_links for select to anon, authenticated using (true);
create policy "Admins can read imports" on public.track_imports for select to authenticated using ((select public.is_admin()));
create policy "Admins can add imports" on public.track_imports for insert to authenticated with check ((select public.is_admin()));
