-- A skull: below half a star, for songs a user can't stand. It's stored as 0, so their ranking
-- starts it lowest of all, and nightly lists steer away from songs like it.
alter table public.star_ratings drop constraint star_ratings_stars_check;
alter table public.star_ratings add constraint star_ratings_stars_check
  check (stars between 0 and 5 and stars * 2 = trunc(stars * 2));
