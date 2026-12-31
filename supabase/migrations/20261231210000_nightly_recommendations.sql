-- Phase 4: visits, recommendation lists, and the nightly job that writes them.

-- When a user last opened the app. Sign-in dates aren't enough, because people stay signed in for weeks.
alter table public.user_profiles add column last_visit_at timestamptz;

-- One list per user per run. The newest is the one shown.
create table public.recommendation_lists (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.user_profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index idx_recommendation_lists_user_recent on public.recommendation_lists (user_id, created_at desc);

-- The songs in a list, and why each was picked.
create table public.recommendations (
  list_id bigint not null references public.recommendation_lists (id) on delete cascade,
  position integer not null check (position between 1 and 12),
  track_id uuid not null references public.tracks (id) on delete cascade,
  source text not null check (source in ('liked', 'winner', 'bridge')),
  -- The liked song or battle winner that led here.
  because_track_id uuid not null references public.tracks (id) on delete cascade,
  -- Why the two songs are linked. Only bridges have one.
  reason text,
  check ((source = 'bridge') = (reason is not null)),
  check (track_id <> because_track_id),
  primary key (list_id, position),
  unique (list_id, track_id)
);
create index idx_recommendations_track_id on public.recommendations (track_id);
create index idx_recommendations_because_track_id on public.recommendations (because_track_id);

-- Users read only their own lists. Only the server and the nightly job write.
alter table public.recommendation_lists enable row level security;
alter table public.recommendations enable row level security;
revoke all on public.recommendation_lists, public.recommendations from anon, authenticated;
grant select on public.recommendation_lists, public.recommendations to authenticated;
grant select, insert, update, delete on public.recommendation_lists, public.recommendations to service_role;
create policy "Users can read their own lists" on public.recommendation_lists
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can read their own recommendations" on public.recommendations
  for select to authenticated using (
    list_id in (select l.id from public.recommendation_lists l where l.user_id = (select auth.uid()))
  );

-- How alike each of the given songs is to every other song, from 0 to 1.
-- 60% shared genres, where rare genres count for more than broad ones, and 40% the 8 scores.
create function public.similar_songs(p_seeds uuid[])
returns table (seed_id uuid, track_id uuid, similarity double precision)
language sql stable security invoker set search_path = ''
as $$
  with recursive lineage as (
    select tg.track_id, tg.genre_id, case tg.strength when 'core' then 1.0 else 0.5 end::double precision as weight
    from public.track_genres tg
    union
    select l.track_id, g.parent_id, l.weight
    from lineage l join public.genres g on g.id = l.genre_id
    where g.parent_id is not null
  ),
  tags as (
    select l.track_id, l.genre_id, max(l.weight) as weight from lineage l group by 1, 2
  ),
  rarity as (
    select t.genre_id, ln(1 + (select count(*) from public.tracks)::double precision / count(*)) as weight
    from tags t group by 1
  ),
  weighted as materialized (
    select t.track_id, t.genre_id, t.weight * r.weight as weight from tags t join rarity r using (genre_id)
  ),
  size as materialized (
    select w.track_id, sqrt(sum(w.weight * w.weight)) as size from weighted w group by 1
  ),
  by_genre as (
    select s.track_id as seed_id, o.track_id, sum(s.weight * o.weight) as overlap
    from weighted s join weighted o on o.genre_id = s.genre_id and o.track_id <> s.track_id
    where s.track_id = any (p_seeds)
    group by 1, 2
  ),
  scores as materialized (
    select t.id as track_id, a.key, a.value::double precision as score
    from public.tracks t cross join lateral jsonb_each_text(t.axes) a
    where a.value is not null
  ),
  by_score as (
    select s.track_id as seed_id, o.track_id, sqrt(avg((s.score - o.score) ^ 2)) as gap
    from scores s join scores o on o.key = s.key and o.track_id <> s.track_id
    where s.track_id = any (p_seeds)
    group by 1, 2
  )
  select b.seed_id, b.track_id,
    0.6 * coalesce(g.overlap / nullif(a.size * z.size, 0), 0) + 0.4 * greatest(0, 1 - b.gap / 5)
  from by_score b
  left join by_genre g on g.seed_id = b.seed_id and g.track_id = b.track_id
  left join size a on a.track_id = b.seed_id
  left join size z on z.track_id = b.track_id
$$;

-- Writes a new list for one user and returns its id, or null if none is due.
-- A list is due once they have 5 ratings or battles, and have visited since their last one.
-- With p_first_only it only ever makes their first, so the app can call it after any vote.
create function public.make_recommendations(p_user_id uuid, p_first_only boolean default false)
returns bigint
language plpgsql security invoker set search_path = ''
as $$
declare
  c_songs constant integer := 12;
  c_per_source constant integer := 4;
  c_rest constant interval := '14 days';
  v_visit timestamptz;
  v_last timestamptz;
  v_candidates jsonb;
  v_song jsonb;
  v_picked jsonb[] := '{}';
  v_list bigint;
begin
  -- Locking the profile stops two runs making a list for the same user at once.
  select last_visit_at into v_visit from public.user_profiles where id = p_user_id for update;
  if not found then return null; end if;
  select max(created_at) into v_last from public.recommendation_lists where user_id = p_user_id;
  if v_last is not null and (p_first_only or v_visit is null or v_visit <= v_last) then return null; end if;
  if (select count(*) from public.star_ratings where user_id = p_user_id)
     + (select count(*) from public.elo_matchups where user_id = p_user_id) < 5 then return null; end if;

  with mine as (
    select r.track_id, r.stars, r.wins, r.losses from public.personal_rankings r where r.user_id = p_user_id
  ),
  -- A song can be both liked and a winner. Songs rated below 3 never lead anywhere.
  seeds as (
    select m.track_id, 'liked' as source, 0.8 + 0.2 * (m.stars - 4) as weight from mine m where m.stars >= 4
    union all
    select m.track_id, 'winner', 0.8 + 0.2 * (m.wins - m.losses)::numeric / (m.wins + m.losses)
    from mine m where m.wins > m.losses and coalesce(m.stars, 3) >= 3
  ),
  open_songs as (
    select t.id, t.artist, t.scene_family, t.global_elo, g.genre_id
    from public.tracks t
    left join public.track_genres g on g.track_id = t.id and g.is_primary
    where t.id not in (select m.track_id from mine m)
      and t.id not in (
        select r.track_id
        from public.recommendations r join public.recommendation_lists l on l.id = r.list_id
        where l.user_id = p_user_id and l.created_at > now() - c_rest
      )
  ),
  alike as materialized (
    select s.* from public.similar_songs(array(
      select x.track_id from seeds x union select m.track_id from mine m where m.stars <= 2
    )) s
    where s.track_id in (select o.id from open_songs o)
  ),
  disliked as (
    select a.track_id, max(a.similarity) as similarity
    from alike a join mine m on m.track_id = a.seed_id and m.stars <= 2
    group by 1
  ),
  neighbours as (
    select distinct on (s.source, a.track_id)
      s.source, a.track_id, s.track_id as because, null::text as reason,
      a.similarity * s.weight - 0.5 * coalesce(d.similarity, 0) as score
    from seeds s
    join alike a on a.seed_id = s.track_id
    left join disliked d on d.track_id = a.track_id
    -- Leave out anything closer to a song they disliked than to the one that led here.
    where a.similarity > coalesce(d.similarity, 0)
    order by s.source, a.track_id, a.similarity * s.weight desc, s.track_id
  ),
  -- The three families their liked songs and winners come from most.
  main_genres as (
    select t.scene_family
    from public.tracks t
    where t.id in (select s.track_id from seeds s) and t.scene_family is not null
    group by 1 order by count(*) desc, 1 limit 3
  ),
  links as (
    select a.track_id as from_id, b.track_id as to_id, l.reason, l.similarity
    from public.bridge_links l
    join public.track_bridges a on a.id = l.bridge_a
    join public.track_bridges b on b.id = l.bridge_b
  ),
  bridges as (
    select distinct on (k.to_id)
      'bridge' as source, k.to_id as track_id, s.track_id as because, k.reason,
      coalesce(k.similarity, 0) * s.weight as score
    from seeds s
    join (
      select from_id, to_id, reason, similarity from links
      union all
      select to_id, from_id, reason, similarity from links
    ) k on k.from_id = s.track_id
    join open_songs o on o.id = k.to_id
    where o.scene_family is not null and o.scene_family not in (select g.scene_family from main_genres g)
    order by k.to_id, coalesce(k.similarity, 0) * s.weight desc, s.track_id
  ),
  ranked as (
    select c.*, o.artist, o.genre_id,
      row_number() over (partition by c.source order by c.score desc, o.global_elo desc, c.track_id) as place
    from (select * from neighbours union all select * from bridges) c
    join open_songs o on o.id = c.track_id
  )
  select jsonb_agg(to_jsonb(r) order by r.place, r.source) into v_candidates
  from ranked r where r.place <= 150;

  -- Take turns between the sources, 4 songs each. The second time round, fill any gaps from whichever is left.
  for v_round in 1..2 loop
    for v_song in select value from jsonb_array_elements(coalesce(v_candidates, '[]')) loop
      exit when cardinality(v_picked) = c_songs;
      -- At most two songs per sub-genre and per song that led here, and one per artist.
      continue when exists (
          select 1 from unnest(v_picked) p
          where p ->> 'track_id' = v_song ->> 'track_id' or lower(p ->> 'artist') = lower(v_song ->> 'artist')
        )
        or (select count(*) from unnest(v_picked) p where p ->> 'genre_id' = v_song ->> 'genre_id') >= 2
        or (select count(*) from unnest(v_picked) p where p ->> 'because' = v_song ->> 'because') >= 2
        or (v_round = 1 and (
          select count(*) from unnest(v_picked) p where p ->> 'source' = v_song ->> 'source') >= c_per_source);
      v_picked := v_picked || v_song;
    end loop;
  end loop;
  if cardinality(v_picked) = 0 then return null; end if;

  insert into public.recommendation_lists (user_id) values (p_user_id) returning id into v_list;
  insert into public.recommendations (list_id, position, track_id, source, because_track_id, reason)
  select v_list, p.n, (p.song ->> 'track_id')::uuid, p.song ->> 'source', (p.song ->> 'because')::uuid, p.song ->> 'reason'
  from unnest(v_picked) with ordinality as p (song, n);
  return v_list;
end
$$;

-- Makes every list that is due and returns how many. One user's failure doesn't stop the rest.
create function public.make_nightly_recommendations()
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  v_user uuid;
  v_made integer := 0;
begin
  for v_user in
    select p.id from public.user_profiles p
    where p.last_visit_at > coalesce(
      (select max(l.created_at) from public.recommendation_lists l where l.user_id = p.id), '-infinity')
  loop
    begin
      if public.make_recommendations(v_user) is not null then v_made := v_made + 1; end if;
    exception when others then
      raise warning 'recommendations failed for one user: %', sqlerrm;
    end;
  end loop;
  return v_made;
end
$$;

-- Notes that a user has opened the app, at most once a minute.
create function public.record_visit(p_user_id uuid)
returns void
language sql security invoker set search_path = ''
as $$
  insert into public.user_profiles as p (id, last_visit_at) values (p_user_id, now())
  on conflict (id) do update set last_visit_at = excluded.last_visit_at
  where p.last_visit_at is null or p.last_visit_at < now() - interval '1 minute'
$$;

-- These take a user id or do bulk work, so only the server may call them.
revoke all on function public.similar_songs(uuid[]) from public, anon, authenticated;
revoke all on function public.make_recommendations(uuid, boolean) from public, anon, authenticated;
revoke all on function public.make_nightly_recommendations() from public, anon, authenticated;
revoke all on function public.record_visit(uuid) from public, anon, authenticated;
grant execute on function public.similar_songs(uuid[]) to service_role;
grant execute on function public.make_recommendations(uuid, boolean) to service_role;
grant execute on function public.make_nightly_recommendations() to service_role;
grant execute on function public.record_visit(uuid) to service_role;

-- Run every night at 03:00 UTC, inside the database.
create extension if not exists pg_cron;
select cron.schedule('nightly-recommendations', '0 3 * * *', 'select public.make_nightly_recommendations()');
