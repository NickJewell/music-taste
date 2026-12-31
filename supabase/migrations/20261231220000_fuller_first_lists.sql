-- First lists: fill all 12 songs even from a few favourites, and make sure a new one follows that night.
create or replace function public.make_recommendations(p_user_id uuid, p_first_only boolean default false)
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
  -- The third time is for people with only a few favourites, who may need more than two songs from each.
  for v_round in 1..3 loop
    for v_song in select value from jsonb_array_elements(coalesce(v_candidates, '[]')) loop
      exit when cardinality(v_picked) = c_songs;
      -- At most two songs per sub-genre and per song that led here, and one per artist.
      continue when exists (
          select 1 from unnest(v_picked) p
          where p ->> 'track_id' = v_song ->> 'track_id' or lower(p ->> 'artist') = lower(v_song ->> 'artist')
        )
        or (select count(*) from unnest(v_picked) p where p ->> 'genre_id' = v_song ->> 'genre_id') >= 2
        or (v_round < 3 and (
          select count(*) from unnest(v_picked) p where p ->> 'because' = v_song ->> 'because') >= 2)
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
  -- A first list is made while they're looking at it, so count that as a visit and make another tonight.
  if p_first_only then
    update public.user_profiles set last_visit_at = clock_timestamp() where id = p_user_id;
  end if;
  return v_list;
end
$$;
