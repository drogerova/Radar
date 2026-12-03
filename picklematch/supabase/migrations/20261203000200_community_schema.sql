-- PickleMatch: clubs, communities, events (open play / tournaments)

create type club_role as enum ('owner', 'organizer', 'member');
create type event_kind as enum ('open_play', 'tournament');
create type tournament_format as enum ('fixed_pairs', 'rotating_partners');
create type event_status as enum ('registration', 'in_progress', 'completed', 'cancelled');
create type registration_status as enum ('registered', 'waitlisted', 'cancelled', 'removed');

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 60),
  city text not null,
  description text check (char_length(description) <= 1000),
  home_venue_id uuid references public.venues (id),
  accent_color text not null default '#1B4D3E',
  is_open boolean not null default true,         -- open = anyone may join immediately
  created_by uuid not null references public.profiles (id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.club_members (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role club_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);
create index club_members_user_idx on public.club_members (user_id);

create table public.club_posts (
  id bigint generated always as identity primary key,
  club_id uuid not null references public.clubs (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null check (char_length(body) between 1 and 2000),
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index club_posts_club_idx on public.club_posts (club_id, created_at desc);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  organizer_id uuid not null references public.profiles (id),
  kind event_kind not null,
  tournament_format tournament_format,
  title text not null check (char_length(title) between 3 and 80),
  description text check (char_length(description) <= 1000),
  venue_id uuid references public.venues (id),
  starts_at timestamptz not null,
  round_minutes int not null default 20 check (round_minutes between 5 and 120),
  courts int not null default 2 check (courts between 1 and 20),
  capacity int not null check (capacity between 2 and 128),
  min_level numeric(3,2),
  max_level numeric(3,2),
  rated boolean not null default false,
  target_points int not null default 11 check (target_points in (11, 15, 21)),
  rounds int,                                   -- rotating partners: number of rounds
  status event_status not null default 'registration',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  check ((kind = 'tournament') = (tournament_format is not null))
);
create index events_club_idx on public.events (club_id, starts_at);

create table public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  partner_id uuid references public.profiles (id),   -- fixed pairs: registered as a team
  status registration_status not null default 'registered',
  created_at timestamptz not null default clock_timestamp(),
  unique (event_id, user_id)
);
create index event_registrations_event_idx on public.event_registrations (event_id, status, created_at);

alter table public.matches
  add constraint matches_club_fk foreign key (club_id) references public.clubs (id) on delete set null,
  add constraint matches_event_fk foreign key (event_id) references public.events (id) on delete cascade;

alter table public.notifications
  add constraint notifications_event_fk foreign key (event_id) references public.events (id) on delete cascade,
  add constraint notifications_club_fk foreign key (club_id) references public.clubs (id) on delete cascade;
