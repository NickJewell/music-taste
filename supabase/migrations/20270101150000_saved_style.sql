-- The style a user has picked, so every device they sign in on matches. Empty until they pick one.
alter table public.user_profiles add column look text check (look in ('liner', 'late', 'sleeve'));
