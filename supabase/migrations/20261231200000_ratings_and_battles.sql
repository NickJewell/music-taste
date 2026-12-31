-- Phase 2: half-star ratings, personal rankings and battles.

-- How many battles a track has had worldwide, and its community star average.
alter table public.tracks
  add column global_battles integer not null default 0 check (global_battles >= 0),
  add column star_count integer not null default 0 check (star_count >= 0),
  add column star_total numeric(12, 1) not null default 0 check (star_total >= 0),
  add column star_average numeric(3, 2) generated always as (round(star_total / nullif(star_count, 0), 2)) stored;
update public.tracks set global_elo = 1500 where global_elo is null;
alter table public.tracks alter column global_elo set not null;

-- A user's own verdict on a track. Battles never change it.
create table public.star_ratings (
  user_id uuid not null references public.user_profiles (id) on delete cascade,
  track_id uuid not null references public.tracks (id) on delete cascade,
  stars numeric(2, 1) not null check (stars between 0.5 and 5 and stars * 2 = trunc(stars * 2)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, track_id)
);
create index idx_star_ratings_track_id on public.star_ratings (track_id);

-- How far a user's battles have moved a track up or down their ranking.
create table public.user_track_battles (
  user_id uuid not null references public.user_profiles (id) on delete cascade,
  track_id uuid not null references public.tracks (id) on delete cascade,
  points double precision not null default 0,
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, track_id)
);
create index idx_user_track_battles_track_id on public.user_track_battles (track_id);

-- Where a track starts in a personal ranking: 3 stars or unrated is 1500, and each star is worth 100.
create function public.star_base(stars numeric)
returns double precision
language sql immutable set search_path = ''
as $$ select 1500 + (coalesce(stars, 3) - 3)::double precision * 100 $$;

-- Each user's ranking: the star starting point plus their battles.
create view public.personal_rankings with (security_invoker = true) as
select
  coalesce(s.user_id, b.user_id) as user_id,
  coalesce(s.track_id, b.track_id) as track_id,
  s.stars,
  coalesce(b.wins, 0) as wins,
  coalesce(b.losses, 0) as losses,
  public.star_base(s.stars) + coalesce(b.points, 0) as score
from public.star_ratings s
full join public.user_track_battles b on b.user_id = s.user_id and b.track_id = s.track_id;

-- Finding whether a user has already battled a pair, in either order.
create index idx_elo_matchups_user_pair on public.elo_matchups
  (user_id, least(winner_track_id, loser_track_id), greatest(winner_track_id, loser_track_id));
create index idx_elo_matchups_user_recent on public.elo_matchups (user_id, created_at desc);
alter table public.elo_matchups
  add constraint elo_matchups_two_tracks check (winner_track_id <> loser_track_id);

-- Users read only their own rows. Only the server writes, through the functions below.
alter table public.star_ratings enable row level security;
alter table public.user_track_battles enable row level security;
revoke all on public.star_ratings, public.user_track_battles, public.personal_rankings from anon, authenticated;
grant select on public.star_ratings, public.user_track_battles, public.personal_rankings to authenticated;
grant select, insert, update, delete on public.star_ratings, public.user_track_battles to service_role;
grant select on public.personal_rankings to service_role;
create policy "Users can read their own ratings" on public.star_ratings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can read their own battle scores" on public.user_track_battles
  for select to authenticated using ((select auth.uid()) = user_id);

-- Saves, changes or (with null stars) removes a rating.
create function public.set_star_rating(p_user_id uuid, p_track_id uuid, p_stars numeric)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_old numeric;
begin
  insert into public.user_profiles (id) values (p_user_id) on conflict (id) do nothing;
  perform 1 from public.user_profiles where id = p_user_id for update;
  perform 1 from public.tracks where id = p_track_id for update;
  if not found then raise exception 'unknown track' using errcode = 'P0002'; end if;

  select stars into v_old from public.star_ratings where user_id = p_user_id and track_id = p_track_id;

  if p_stars is null then
    delete from public.star_ratings where user_id = p_user_id and track_id = p_track_id;
  else
    insert into public.star_ratings (user_id, track_id, stars) values (p_user_id, p_track_id, p_stars)
    on conflict (user_id, track_id) do update set stars = excluded.stars, updated_at = now();
  end if;

  update public.tracks set
    star_count = star_count + (p_stars is not null)::int - (v_old is not null)::int,
    star_total = star_total + coalesce(p_stars, 0) - coalesce(v_old, 0)
  where id = p_track_id;
end
$$;

-- Records one battle and applies everything it changes, all together or not at all.
-- p_battle_id comes from the browser, so sending the same battle twice counts once.
create function public.record_battle(p_battle_id uuid, p_user_id uuid, p_winner_id uuid, p_loser_id uuid)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  c_k constant double precision := 32;
  c_learning_rate constant double precision := 0.15;
  v_weights jsonb;
  v_winner public.tracks;
  v_loser public.tracks;
  v_repeat boolean;
  v_mine_winner double precision;
  v_mine_loser double precision;
  v_change double precision;
  v_expected double precision;
begin
  if p_winner_id = p_loser_id then raise exception 'a track cannot battle itself' using errcode = '22023'; end if;

  -- Always lock the profile, then tracks in id order, so simultaneous votes can't block each other.
  insert into public.user_profiles (id) values (p_user_id) on conflict (id) do nothing;
  select taste_weights into v_weights from public.user_profiles where id = p_user_id for update;
  perform 1 from public.tracks where id in (p_winner_id, p_loser_id) order by id for update;
  select * into v_winner from public.tracks where id = p_winner_id;
  select * into v_loser from public.tracks where id = p_loser_id;
  if v_winner.id is null or v_loser.id is null then raise exception 'unknown track' using errcode = 'P0002'; end if;

  select exists (
    select 1 from public.elo_matchups m
    where m.user_id = p_user_id
      and least(m.winner_track_id, m.loser_track_id) = least(p_winner_id, p_loser_id)
      and greatest(m.winner_track_id, m.loser_track_id) = greatest(p_winner_id, p_loser_id)
  ) into v_repeat;

  insert into public.elo_matchups (id, user_id, winner_track_id, loser_track_id, context_pool)
  values (p_battle_id, p_user_id, p_winner_id, p_loser_id, 'general')
  on conflict (id) do nothing;
  if not found then return jsonb_build_object('duplicate', true); end if;

  -- Personal ranking.
  select public.star_base((select stars from public.star_ratings where user_id = p_user_id and track_id = p_winner_id))
       + coalesce((select points from public.user_track_battles where user_id = p_user_id and track_id = p_winner_id), 0),
         public.star_base((select stars from public.star_ratings where user_id = p_user_id and track_id = p_loser_id))
       + coalesce((select points from public.user_track_battles where user_id = p_user_id and track_id = p_loser_id), 0)
    into v_mine_winner, v_mine_loser;
  v_change := c_k * (1 - 1 / (1 + power(10::double precision, (v_mine_loser - v_mine_winner) / 400)));
  insert into public.user_track_battles as b (user_id, track_id, points, wins, losses)
  values (p_user_id, p_winner_id, v_change, 1, 0), (p_user_id, p_loser_id, -v_change, 0, 1)
  on conflict (user_id, track_id) do update set
    points = b.points + excluded.points,
    wins = b.wins + excluded.wins,
    losses = b.losses + excluded.losses,
    updated_at = now();

  -- Global ELO. One person's repeat of the same pair doesn't count again.
  if not v_repeat then
    v_change := c_k * (1 - 1 / (1 + power(10::double precision, (v_loser.global_elo - v_winner.global_elo) / 400)));
    update public.tracks set global_elo = global_elo + v_change, global_battles = global_battles + 1 where id = p_winner_id;
    update public.tracks set global_elo = global_elo - v_change, global_battles = global_battles + 1 where id = p_loser_id;
  end if;

  -- Taste weights. A score that is blank on either track is left alone.
  select 1 / (1 + exp(-coalesce(sum(coalesce((v_weights ->> a.key)::double precision, 0)
      * ((v_winner.axes ->> a.key)::double precision - (v_loser.axes ->> a.key)::double precision) / 9), 0)))
    into v_expected
  from jsonb_object_keys(v_weights) as a (key);
  select jsonb_object_agg(a.key, greatest(-1, least(1,
      coalesce((v_weights ->> a.key)::double precision, 0) + coalesce(c_learning_rate * (1 - v_expected)
      * ((v_winner.axes ->> a.key)::double precision - (v_loser.axes ->> a.key)::double precision) / 9, 0))))
    into v_weights
  from jsonb_object_keys(v_weights) as a (key);

  update public.user_profiles
  set taste_weights = v_weights, matchups_completed = coalesce(matchups_completed, 0) + 1
  where id = p_user_id;

  return jsonb_build_object('duplicate', false, 'counted_globally', not v_repeat, 'taste_weights', v_weights);
end
$$;

-- These take a user id, so only the server may call them.
revoke all on function public.set_star_rating(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.record_battle(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_star_rating(uuid, uuid, numeric) to service_role;
grant execute on function public.record_battle(uuid, uuid, uuid, uuid) to service_role;
