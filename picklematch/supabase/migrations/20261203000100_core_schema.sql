-- PickleMatch: core schema (players, venues, matches, results, ratings, notifications)

create type match_format as enum ('singles', 'doubles');
create type match_visibility as enum ('public', 'private');
create type match_status as enum ('open', 'full', 'completed', 'cancelled');
create type result_status as enum ('pending', 'confirmed', 'disputed', 'superseded', 'rejected');
create type invitation_status as enum ('pending', 'accepted', 'declined', 'cancelled');

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 40),
  city text not null default 'Praha',
  self_level numeric(3,2) not null default 3.00 check (self_level between 2.0 and 6.0),
  bio text check (char_length(bio) <= 280),
  home_lat double precision,
  home_lng double precision,
  avatar_color text not null default '#1B4D3E',
  is_demo boolean not null default false,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_city_idx on public.profiles (city);
create index profiles_name_idx on public.profiles (lower(display_name));

-- Separate rating per format. rating ~ 2.0 (beginner) .. 7.0 (elite); rd = uncertainty.
create table public.player_ratings (
  player_id uuid not null references public.profiles (id) on delete cascade,
  format match_format not null,
  rating numeric(5,3) not null,
  rd numeric(5,3) not null,
  initial_rating numeric(5,3) not null,
  matches_played int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  last_match_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (player_id, format)
);

-- ---------------------------------------------------------------------------
-- Venues (courts directory)
-- ---------------------------------------------------------------------------
create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  district text,
  address text not null,
  lat double precision not null,
  lng double precision not null,
  courts_count int not null default 1 check (courts_count > 0),
  indoor boolean not null default false,
  surface text,
  description text,
  amenities text[] not null default '{}',
  booking_url text,
  website text,
  phone text,
  price_hint text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index venues_city_idx on public.venues (city);

-- ---------------------------------------------------------------------------
-- Matches
-- ---------------------------------------------------------------------------
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles (id),
  format match_format not null,
  visibility match_visibility not null default 'public',
  status match_status not null default 'open',
  capacity int not null,
  venue_id uuid references public.venues (id),
  court_label text,
  starts_at timestamptz not null,
  duration_min int not null default 90 check (duration_min between 15 and 300),
  min_level numeric(3,2),
  max_level numeric(3,2),
  rated boolean not null default true,
  best_of int not null default 1 check (best_of in (1, 3)),
  target_points int not null default 11 check (target_points in (11, 15, 21)),
  win_by int not null default 2 check (win_by in (1, 2)),
  notes text check (char_length(notes) <= 500),
  share_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  club_id uuid,
  event_id uuid,
  round_no int,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((format = 'singles' and capacity = 2) or (format = 'doubles' and capacity = 4)),
  check (min_level is null or max_level is null or min_level <= max_level)
);
create index matches_starts_idx on public.matches (starts_at);
create index matches_status_idx on public.matches (status, visibility);

create table public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  player_id uuid not null references public.profiles (id),
  team int not null check (team in (1, 2)),
  slot int not null check (slot in (1, 2)),
  joined_at timestamptz not null default now(),
  primary key (match_id, player_id),
  -- Hard guarantee: one player per seat, even under concurrent joins.
  unique (match_id, team, slot)
);
create index match_players_player_idx on public.match_players (player_id);

create table public.match_invitations (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  inviter_id uuid not null references public.profiles (id),
  invitee_id uuid not null references public.profiles (id),
  status invitation_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (match_id, invitee_id)
);
create index match_invitations_invitee_idx on public.match_invitations (invitee_id, status);

create table public.match_messages (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index match_messages_match_idx on public.match_messages (match_id, id);

-- ---------------------------------------------------------------------------
-- Results (versioned) + audit + rating ledger
-- ---------------------------------------------------------------------------
create table public.match_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  version int not null,
  games jsonb not null,                -- [[11,7],[9,11],[12,10]] = [team1, team2] per game
  winner_team int not null check (winner_team in (1, 2)),
  submitted_by uuid not null references public.profiles (id),
  submitted_team int not null check (submitted_team in (1, 2)),
  status result_status not null default 'pending',
  corrects_result_id uuid references public.match_results (id),
  confirmed_by uuid references public.profiles (id),
  confirmed_at timestamptz,
  disputed_by uuid references public.profiles (id),
  dispute_reason text,
  created_at timestamptz not null default now(),
  unique (match_id, version)
);
-- At most one open (pending or disputed) proposal per match ...
create unique index match_results_one_open on public.match_results (match_id)
  where status in ('pending', 'disputed');
-- ... and at most one confirmed result per match.
create unique index match_results_one_confirmed on public.match_results (match_id)
  where status = 'confirmed';

create table public.result_audit (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  result_id uuid references public.match_results (id),
  actor_id uuid references public.profiles (id),
  action text not null,   -- submitted | confirmed | disputed | correction_proposed | corrected | rejected | rating_applied | rating_recomputed
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp()
);
create index result_audit_match_idx on public.result_audit (match_id, id);

create table public.rating_events (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  result_id uuid not null references public.match_results (id),
  player_id uuid not null references public.profiles (id),
  format match_format not null,
  team int not null,
  won boolean not null,
  rating_before numeric(5,3) not null,
  rating_after numeric(5,3) not null,
  rd_before numeric(5,3) not null,
  rd_after numeric(5,3) not null,
  delta numeric(6,3) not null,
  expected numeric(5,4) not null,
  performance numeric(5,4) not null,
  played_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  -- Exactly-once: a result can move a player's rating only one time.
  unique (result_id, player_id)
);
create index rating_events_player_idx on public.rating_events (player_id, format, played_at);

create table public.rating_snapshots (
  -- immutable history of recomputations (audit of what the ledger looked like)
  id bigint generated always as identity primary key,
  reason text not null,
  format match_format not null,
  triggered_by_result uuid references public.match_results (id),
  affected_players int not null,
  created_at timestamptz not null default clock_timestamp()
);

-- ---------------------------------------------------------------------------
-- Notifications (in-app inbox; can be fanned out to push later)
-- ---------------------------------------------------------------------------
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,  -- invite | time_change | result_pending | result_confirmed | result_disputed | match_cancelled | event_update | player_joined
  title text not null,
  body text,
  match_id uuid references public.matches (id) on delete cascade,
  event_id uuid,
  club_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- New auth user -> profile + starting ratings
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_level numeric := coalesce((new.raw_user_meta_data ->> 'self_level')::numeric, 3.0);
begin
  v_level := least(6.0, greatest(2.0, v_level));
  insert into public.profiles (id, display_name, city, self_level, is_demo)
  values (
    new.id,
    left(case when char_length(trim(coalesce(new.raw_user_meta_data ->> 'display_name', ''))) >= 2
              then trim(new.raw_user_meta_data ->> 'display_name')
              else rpad(split_part(coalesce(new.email, 'hrac'), '@', 1), 2, '_') end, 40),
    coalesce(nullif(new.raw_user_meta_data ->> 'city', ''), 'Praha'),
    v_level,
    coalesce((new.raw_user_meta_data ->> 'is_demo')::boolean, false)
  );
  insert into public.player_ratings (player_id, format, rating, rd, initial_rating)
  values (new.id, 'singles', v_level, 0.800, v_level),
         (new.id, 'doubles', v_level, 0.800, v_level);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
