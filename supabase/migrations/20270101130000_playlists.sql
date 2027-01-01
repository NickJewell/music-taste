-- Playlists: named lists of songs that a user puts in their own order.

create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100 and name = btrim(name)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_playlists_user_recent on public.playlists (user_id, updated_at desc);

create table public.playlist_songs (
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  track_id uuid not null references public.tracks (id) on delete cascade,
  -- Only the order matters. Removing a song leaves a gap.
  position integer not null,
  added_at timestamptz not null default now(),
  primary key (playlist_id, track_id)
);
create index idx_playlist_songs_track_id on public.playlist_songs (track_id);

-- Users read only their own playlists. Only the server writes, through the functions below.
alter table public.playlists enable row level security;
alter table public.playlist_songs enable row level security;
revoke all on public.playlists, public.playlist_songs from anon, authenticated;
grant select on public.playlists, public.playlist_songs to authenticated;
grant select, insert, update, delete on public.playlists, public.playlist_songs to service_role;
create policy "Users can read their own playlists" on public.playlists
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can read their own playlist songs" on public.playlist_songs
  for select to authenticated using (
    playlist_id in (select p.id from public.playlists p where p.user_id = (select auth.uid()))
  );

-- Makes a playlist with the songs given, in that order.
create function public.create_playlist(p_user_id uuid, p_name text, p_track_ids uuid[])
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.user_profiles (id) values (p_user_id) on conflict (id) do nothing;
  perform 1 from public.user_profiles where id = p_user_id for update;
  if (select count(*) from public.playlists where user_id = p_user_id) >= 200 then
    raise exception 'too many playlists' using errcode = 'P0429';
  end if;
  insert into public.playlists (user_id, name) values (p_user_id, btrim(p_name)) returning id into v_id;
  insert into public.playlist_songs (playlist_id, track_id, position)
  select v_id, t.id, min(a.n) from unnest(p_track_ids) with ordinality as a (id, n)
  join public.tracks t on t.id = a.id
  group by t.id;
  return v_id;
end
$$;

-- Changes one playlist: adds a song to the end, removes one, or puts them in a new order.
-- A song missing from a new order (added in another tab, say) is kept, at the end.
create function public.change_playlist(
  p_user_id uuid, p_playlist_id uuid, p_add uuid default null, p_remove uuid default null, p_order uuid[] default null
)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.playlists set updated_at = now() where id = p_playlist_id and user_id = p_user_id;
  if not found then raise exception 'unknown playlist' using errcode = 'P0002'; end if;

  if p_add is not null then
    if not exists (select 1 from public.tracks where id = p_add) then
      raise exception 'unknown track' using errcode = 'P0002';
    end if;
    if (select count(*) from public.playlist_songs where playlist_id = p_playlist_id) >= 500 then
      raise exception 'playlist full' using errcode = 'P0429';
    end if;
    insert into public.playlist_songs (playlist_id, track_id, position)
    select p_playlist_id, p_add, coalesce(max(position), 0) + 1 from public.playlist_songs where playlist_id = p_playlist_id
    on conflict do nothing;
  end if;
  if p_remove is not null then
    delete from public.playlist_songs where playlist_id = p_playlist_id and track_id = p_remove;
  end if;
  if p_order is not null then
    update public.playlist_songs s set position = o.n
    from (
      select x.track_id, row_number() over (order by array_position(p_order, x.track_id) nulls last, x.position) as n
      from public.playlist_songs x where x.playlist_id = p_playlist_id
    ) o
    where s.playlist_id = p_playlist_id and s.track_id = o.track_id;
  end if;
end
$$;

-- These act for any user, so only the server may call them.
revoke all on function public.create_playlist(uuid, text, uuid[]) from public, anon, authenticated;
revoke all on function public.change_playlist(uuid, uuid, uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.create_playlist(uuid, text, uuid[]) to service_role;
grant execute on function public.change_playlist(uuid, uuid, uuid, uuid, uuid[]) to service_role;
