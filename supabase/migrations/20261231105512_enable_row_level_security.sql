-- Lock the tables down: nothing is readable or writable unless allowed below.
alter table public.tracks enable row level security;
alter table public.user_profiles enable row level security;
alter table public.elo_matchups enable row level security;

revoke all on public.tracks, public.user_profiles, public.elo_matchups
  from anon, authenticated;

-- Anyone can read tracks.
grant select on public.tracks to anon, authenticated;
create policy "Anyone can read tracks"
  on public.tracks for select to anon, authenticated
  using (true);

-- Signed-in users can read only their own profile and votes.
grant select on public.user_profiles, public.elo_matchups to authenticated;
create policy "Users can read their own profile"
  on public.user_profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "Users can read their own matchups"
  on public.elo_matchups for select to authenticated
  using ((select auth.uid()) = user_id);

-- All writes go through the server, which uses the secret key.
grant select, insert, update, delete
  on public.tracks, public.user_profiles, public.elo_matchups
  to service_role;
