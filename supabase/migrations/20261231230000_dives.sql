-- Music dives: start from any song, and get a handful of songs that lead on from it.

create table public.dives (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles (id) on delete cascade,
  -- The song it starts from, kept here so there's something to show while it's being written up.
  itunes_track_id text not null,
  artist text not null,
  title text not null,
  artwork_url text,
  track_id uuid references public.tracks (id) on delete set null,
  status text not null default 'working' check (status in ('working', 'done', 'failed')),
  step text not null default 'reading' check (step in ('reading', 'writing', 'choosing', 'finding')),
  created_at timestamptz not null default now()
);
create index idx_dives_user_recent on public.dives (user_id, created_at desc);
create index idx_dives_recent on public.dives (created_at desc);
create index idx_dives_track_id on public.dives (track_id);

-- Where a dive leads, and what a listener will hear in both songs.
create table public.dive_songs (
  dive_id uuid not null references public.dives (id) on delete cascade,
  position integer not null check (position between 1 and 5),
  track_id uuid not null references public.tracks (id) on delete cascade,
  reason text not null,
  -- True if this dive is what brought the song into the catalogue.
  is_new boolean not null default false,
  primary key (dive_id, position),
  unique (dive_id, track_id)
);
create index idx_dive_songs_track_id on public.dive_songs (track_id);

-- Users read only their own dives. Only the server writes.
alter table public.dives enable row level security;
alter table public.dive_songs enable row level security;
revoke all on public.dives, public.dive_songs from anon, authenticated;
grant select on public.dives, public.dive_songs to authenticated;
grant select, insert, update, delete on public.dives, public.dive_songs to service_role;
create policy "Users can read their own dives" on public.dives
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can read their own dive songs" on public.dive_songs
  for select to authenticated using (
    dive_id in (select d.id from public.dives d where d.user_id = (select auth.uid()))
  );

-- Starts a dive, or returns one already under way or made in the last month.
-- Each dive costs a little, so there's a daily limit per user and one for everybody together.
create function public.start_dive(
  p_user_id uuid, p_itunes_track_id text, p_artist text, p_title text, p_artwork_url text,
  p_track_id uuid, p_again boolean default false
)
returns table (dive_id uuid, is_new boolean)
language plpgsql security invoker set search_path = ''
as $$
declare
  c_per_user constant integer := 10;
  c_everyone constant integer := 30;
  v_id uuid;
begin
  insert into public.user_profiles (id) values (p_user_id) on conflict (id) do nothing;
  -- One start at a time, so a double tap can't begin two and the limits hold.
  perform pg_advisory_xact_lock(hashtext('start_dive'));

  select d.id into v_id from public.dives d
  where d.user_id = p_user_id and d.itunes_track_id = p_itunes_track_id
    and ((d.status = 'working' and d.created_at > now() - interval '6 minutes')
      or (d.status = 'done' and not p_again and d.created_at > now() - interval '30 days'))
  order by d.created_at desc limit 1;
  if v_id is not null then return query select v_id, false; return; end if;

  if (select count(*) from public.dives d where d.user_id = p_user_id and d.created_at > now() - interval '1 day') >= c_per_user then
    raise exception 'user limit' using errcode = 'P0429';
  end if;
  if (select count(*) from public.dives d where d.created_at > now() - interval '1 day') >= c_everyone then
    raise exception 'shared limit' using errcode = 'P0429';
  end if;

  insert into public.dives (user_id, itunes_track_id, artist, title, artwork_url, track_id)
  values (p_user_id, p_itunes_track_id, p_artist, p_title, p_artwork_url, p_track_id)
  returning id into v_id;
  return query select v_id, true;
end
$$;

-- Adds a finished song with its genres and bridges, all together or not at all.
-- If somebody else has just added the same song, theirs is kept and its id returned.
create function public.add_song(p_song jsonb, p_genres jsonb, p_bridges jsonb)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.tracks (
    itunes_track_id, artist, title, album, artwork_url, preview_url, scene_family, scene_lineage,
    knowledge_confidence, axes, axes_vector, sonic_textures, structural_hook, cross_genre_bridges,
    listening_context, tasting_notes, overview, overview_sources
  )
  select
    s.itunes_track_id, s.artist, s.title, s.album, s.artwork_url, s.preview_url, s.scene_family, s.scene_lineage,
    s.knowledge_confidence, s.axes, (s.axes_vector)::public.vector, s.sonic_textures, s.structural_hook, s.cross_genre_bridges,
    s.listening_context, s.tasting_notes, s.overview, s.overview_sources
  from jsonb_to_record(p_song) as s (
    itunes_track_id text, artist text, title text, album text, artwork_url text, preview_url text,
    scene_family text, scene_lineage text, knowledge_confidence text, axes jsonb, axes_vector text,
    sonic_textures text[], structural_hook text, cross_genre_bridges text[], listening_context text,
    tasting_notes jsonb, overview text, overview_sources text[]
  )
  on conflict (itunes_track_id) do nothing
  returning id into v_id;
  if v_id is null then
    select t.id into v_id from public.tracks t where t.itunes_track_id = p_song ->> 'itunes_track_id';
    return v_id;
  end if;

  insert into public.track_genres (track_id, genre_id, is_primary, strength, source)
  select v_id, g.genre_id, g.is_primary, g.strength, 'claude'
  from jsonb_to_recordset(p_genres) as g (genre_id bigint, is_primary boolean, strength text);

  insert into public.track_bridges (track_id, phrase, embedding, embedding_model)
  select v_id, b.phrase, (b.embedding)::public.vector, b.embedding_model
  from jsonb_to_recordset(p_bridges) as b (phrase text, embedding text, embedding_model text);
  return v_id;
end
$$;

-- Adds a song to a dive. If their closest bridge phrases match well enough, the two songs
-- are linked for good, so the thread shows on both song pages and in nightly recommendations.
create function public.add_dive_song(
  p_dive_id uuid, p_position integer, p_track_id uuid, p_reason text, p_is_new boolean
)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  -- The weakest link confirmed by hand scored just above this.
  c_match constant double precision := 0.77;
  v_from uuid;
begin
  insert into public.dive_songs (dive_id, position, track_id, reason, is_new)
  values (p_dive_id, p_position, p_track_id, p_reason, p_is_new)
  on conflict do nothing;
  select d.track_id into v_from from public.dives d where d.id = p_dive_id;

  if exists (
    select 1 from public.bridge_links l
    join public.track_bridges a on a.id = l.bridge_a
    join public.track_bridges b on b.id = l.bridge_b
    where (a.track_id = v_from and b.track_id = p_track_id) or (a.track_id = p_track_id and b.track_id = v_from)
  ) then return; end if;

  insert into public.bridge_links (bridge_a, bridge_b, reason, similarity)
  select least(m.id, o.id), greatest(m.id, o.id), p_reason, round((1 - (m.embedding operator(public.<=>) o.embedding))::numeric, 4)
  from public.track_bridges m cross join public.track_bridges o
  where m.track_id = v_from and o.track_id = p_track_id
    and 1 - (m.embedding operator(public.<=>) o.embedding) >= c_match
  order by m.embedding operator(public.<=>) o.embedding
  limit 1
  on conflict do nothing;
end
$$;

-- Songs already in the catalogue whose bridge phrases come closest to this song's.
-- Leaves out anything the user has rated, battled or been led to from here before.
create function public.near_songs(p_track_id uuid, p_user_id uuid, p_limit integer default 24)
returns table (
  track_id uuid, artist text, title text, scene_family text,
  phrase text, their_phrase text, similarity double precision
)
language sql stable security invoker set search_path = ''
as $$
  with closest as (
    select distinct on (o.track_id)
      o.track_id, m.phrase, o.phrase as their_phrase,
      1 - (m.embedding operator(public.<=>) o.embedding) as similarity
    from public.track_bridges m
    join public.track_bridges o on o.track_id <> m.track_id and o.embedding is not null
    where m.track_id = p_track_id and m.embedding is not null
    order by o.track_id, m.embedding operator(public.<=>) o.embedding
  )
  select c.track_id, t.artist, t.title, t.scene_family, c.phrase, c.their_phrase, c.similarity
  from closest c
  join public.tracks t on t.id = c.track_id
  where lower(t.artist) <> (select lower(s.artist) from public.tracks s where s.id = p_track_id)
    and not exists (select 1 from public.personal_rankings r where r.user_id = p_user_id and r.track_id = c.track_id)
    and not exists (
      select 1 from public.dive_songs x join public.dives d on d.id = x.dive_id
      where d.user_id = p_user_id and d.track_id = p_track_id and x.track_id = c.track_id
    )
  order by c.similarity desc
  limit p_limit
$$;

-- These act for any user, so only the server may call them.
revoke all on function public.start_dive(uuid, text, text, text, text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.add_song(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.add_dive_song(uuid, integer, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.near_songs(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.start_dive(uuid, text, text, text, text, uuid, boolean) to service_role;
grant execute on function public.add_song(jsonb, jsonb, jsonb) to service_role;
grant execute on function public.add_dive_song(uuid, integer, uuid, text, boolean) to service_role;
grant execute on function public.near_songs(uuid, uuid, integer) to service_role;
