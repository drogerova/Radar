-- PickleMatch: RPC API for players, matches, results, notifications, venues.
-- All writes go through SECURITY DEFINER functions that check auth.uid()
-- explicitly; tables themselves are protected by RLS (see 000600).

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public._uid() returns uuid
language plpgsql stable as $$
declare v uuid := auth.uid();
begin
  if v is null then perform _err('not_authenticated', 'Nejdřív se přihlaste.'); end if;
  return v;
end $$;

create or replace function public.is_match_participant(p_match_id uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from match_players where match_id = p_match_id and player_id = p_user)
$$;

create or replace function public.can_view_match(p_match_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from matches m
    where m.id = p_match_id and (
      m.visibility = 'public'
      or m.created_by = auth.uid()
      or exists (select 1 from match_players mp where mp.match_id = m.id and mp.player_id = auth.uid())
      or exists (select 1 from match_invitations i where i.match_id = m.id and i.invitee_id = auth.uid())
      or (m.club_id is not null and exists (select 1 from club_members c where c.club_id = m.club_id and c.user_id = auth.uid()))
    ))
$$;

create or replace function public._notify(p_user uuid, p_type text, p_title text, p_body text,
  p_match uuid default null, p_event uuid default null, p_club uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, type, title, body, match_id, event_id, club_id)
  values (p_user, p_type, p_title, p_body, p_match, p_event, p_club)
$$;

create or replace function public._fmt_when(p_at timestamptz) returns text
language sql stable as $$
  select to_char(p_at at time zone 'Europe/Prague', 'DD. MM. HH24:MI')
$$;

create or replace function public._refresh_match_status(p_match_id uuid)
returns void language sql security definer set search_path = public as $$
  update matches m set
    status = case when (select count(*) from match_players where match_id = m.id) >= m.capacity
                  then 'full'::match_status else 'open'::match_status end,
    updated_at = now()
  where m.id = p_match_id and m.status in ('open', 'full')
$$;

create or replace function public._games_text(p_games jsonb) returns text
language sql immutable as $$
  select string_agg((g ->> 0) || ':' || (g ->> 1), ', ' order by ord)
  from jsonb_array_elements(p_games) with ordinality as t(g, ord)
$$;

create or replace function public._player_json(p_player uuid, p_format match_format)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'avatar_color', p.avatar_color, 'city', p.city,
    'is_demo', p.is_demo,
    'rating', pr.rating, 'rd', pr.rd, 'confidence', pmr_confidence(pr.rd),
    'matches_played', pr.matches_played)
  from profiles p
  left join player_ratings pr on pr.player_id = p.id and pr.format = p_format
  where p.id = p_player
$$;

-- ---------------------------------------------------------------------------
-- Profiles & players
-- ---------------------------------------------------------------------------
create or replace function public.get_my_profile()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v uuid := _uid();
begin
  return (
    select to_jsonb(p) || jsonb_build_object(
      'ratings', (select jsonb_object_agg(format, jsonb_build_object(
          'rating', rating, 'rd', rd, 'confidence', pmr_confidence(rd), 'matches_played', matches_played,
          'wins', wins, 'losses', losses)) from player_ratings where player_id = p.id),
      'unread_notifications', (select count(*) from notifications where user_id = p.id and read_at is null))
    from profiles p where p.id = v);
end $$;

create or replace function public.update_profile(
  p_display_name text, p_city text, p_self_level numeric, p_bio text default null,
  p_home_lat double precision default null, p_home_lng double precision default null,
  p_avatar_color text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _uid();
begin
  if p_self_level < 2.0 or p_self_level > 6.0 then
    perform _err('invalid_level', 'Úroveň musí být mezi 2,0 a 6,0.');
  end if;
  update profiles set
    display_name = trim(p_display_name),
    city = trim(p_city),
    self_level = p_self_level,
    bio = nullif(trim(p_bio), ''),
    home_lat = coalesce(p_home_lat, home_lat),
    home_lng = coalesce(p_home_lng, home_lng),
    avatar_color = coalesce(p_avatar_color, avatar_color),
    onboarded = true,
    updated_at = now()
  where id = v;
  -- The self-assessment only seeds the rating: once rated matches exist, results rule.
  update player_ratings set rating = p_self_level, initial_rating = p_self_level, updated_at = now()
  where player_id = v and matches_played = 0;
  return get_my_profile();
end $$;

create or replace function public.search_players(
  p_query text default null, p_city text default null,
  p_min_level numeric default null, p_max_level numeric default null, p_limit int default 30)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'display_name'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', p.id, 'display_name', p.display_name, 'city', p.city, 'avatar_color', p.avatar_color,
      'is_demo', p.is_demo, 'self_level', p.self_level,
      'doubles', jsonb_build_object('rating', d.rating, 'confidence', pmr_confidence(d.rd), 'matches_played', d.matches_played),
      'singles', jsonb_build_object('rating', s.rating, 'confidence', pmr_confidence(s.rd), 'matches_played', s.matches_played)) as x
    from profiles p
    join player_ratings d on d.player_id = p.id and d.format = 'doubles'
    join player_ratings s on s.player_id = p.id and s.format = 'singles'
    where auth.uid() is not null
      and p.id <> auth.uid()
      and (p_query is null or p.display_name ilike '%' || p_query || '%')
      and (p_city is null or p.city ilike p_city)
      and (p_min_level is null or d.rating >= p_min_level)
      and (p_max_level is null or d.rating <= p_max_level)
    limit least(coalesce(p_limit, 30), 100)
  ) t
$$;

create or replace function public.get_player(p_player_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform _uid();
  return (
    select jsonb_build_object(
      'profile', jsonb_build_object('id', p.id, 'display_name', p.display_name, 'city', p.city,
                  'bio', p.bio, 'self_level', p.self_level, 'avatar_color', p.avatar_color,
                  'is_demo', p.is_demo, 'created_at', p.created_at),
      'ratings', (select jsonb_object_agg(format, jsonb_build_object(
                    'rating', rating, 'rd', rd, 'confidence', pmr_confidence(rd),
                    'initial_rating', initial_rating, 'matches_played', matches_played,
                    'wins', wins, 'losses', losses, 'last_match_at', last_match_at))
                  from player_ratings where player_id = p.id),
      'history', coalesce((
          select jsonb_agg(jsonb_build_object(
            'match_id', e.match_id, 'format', e.format, 'played_at', e.played_at, 'won', e.won,
            'rating_before', e.rating_before, 'rating_after', e.rating_after, 'delta', e.delta,
            'games', r.games, 'team', e.team,
            'partners', (select jsonb_agg(pp.display_name) from match_players mp join profiles pp on pp.id = mp.player_id
                         where mp.match_id = e.match_id and mp.team = e.team and mp.player_id <> p.id),
            'opponents', (select jsonb_agg(pp.display_name) from match_players mp join profiles pp on pp.id = mp.player_id
                          where mp.match_id = e.match_id and mp.team <> e.team))
            order by e.played_at, e.id)
          from rating_events e join match_results r on r.id = e.result_id
          where e.player_id = p.id and e.snapshot_id is null), '[]'::jsonb),
      'clubs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'role', cm.role))
                from club_members cm join clubs c on c.id = cm.club_id where cm.user_id = p.id), '[]'::jsonb))
    from profiles p where p.id = p_player_id);
end $$;

-- ---------------------------------------------------------------------------
-- Venues
-- ---------------------------------------------------------------------------
create or replace function public._distance_km(lat1 double precision, lng1 double precision,
                                               lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select case when lat1 is null or lat2 is null then null else
    6371 * 2 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))) end
$$;

create or replace function public.list_venues(p_city text default null, p_query text default null,
  p_lat double precision default null, p_lng double precision default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(v) || jsonb_build_object(
      'distance_km', round(_distance_km(p_lat, p_lng, v.lat, v.lng)::numeric, 1),
      'open_matches', (select count(*) from matches m where m.venue_id = v.id and m.visibility = 'public'
                       and m.status = 'open' and m.starts_at > now()))
    order by _distance_km(p_lat, p_lng, v.lat, v.lng) nulls last, v.name), '[]'::jsonb)
  from venues v
  where (p_city is null or v.city ilike p_city)
    and (p_query is null or v.name ilike '%' || p_query || '%' or v.address ilike '%' || p_query || '%'
         or v.district ilike '%' || p_query || '%')
$$;

create or replace function public.get_venue(p_venue_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(v) || jsonb_build_object(
    'upcoming_matches', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'starts_at', m.starts_at,
         'format', m.format, 'free_slots', m.capacity - (select count(*) from match_players where match_id = m.id),
         'min_level', m.min_level, 'max_level', m.max_level) order by m.starts_at)
       from matches m where m.venue_id = v.id and m.visibility = 'public' and m.status = 'open' and m.starts_at > now()), '[]'::jsonb),
    'clubs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name)) from clubs c where c.home_venue_id = v.id), '[]'::jsonb))
  from venues v where v.id = p_venue_id
$$;

-- ---------------------------------------------------------------------------
-- Matches
-- ---------------------------------------------------------------------------
create or replace function public.create_match(
  p_format match_format, p_visibility match_visibility, p_venue_id uuid, p_starts_at timestamptz,
  p_court_label text default null, p_duration_min int default 90,
  p_min_level numeric default null, p_max_level numeric default null,
  p_rated boolean default true, p_best_of int default 1, p_target_points int default 11,
  p_win_by int default 2, p_notes text default null, p_invite_ids uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  m public.matches;
begin
  if p_starts_at < now() - interval '24 hours' then
    perform _err('invalid_time', 'Zápas může začínat nejdřív před 24 hodinami (zpětný zápis).');
  end if;
  if p_starts_at > now() + interval '90 days' then
    perform _err('invalid_time', 'Zápas lze naplánovat nejvýše 90 dní dopředu.');
  end if;
  if p_venue_id is null or not exists (select 1 from venues where id = p_venue_id) then
    perform _err('invalid_venue', 'Vyberte kurt.');
  end if;
  if p_min_level is not null and p_max_level is not null and p_min_level > p_max_level then
    perform _err('invalid_level', 'Minimální úroveň nesmí být vyšší než maximální.');
  end if;

  insert into matches (created_by, format, visibility, capacity, venue_id, court_label, starts_at,
    duration_min, min_level, max_level, rated, best_of, target_points, win_by, notes)
  values (v, p_format, p_visibility, case when p_format = 'singles' then 2 else 4 end, p_venue_id,
    nullif(trim(p_court_label), ''), p_starts_at, p_duration_min, p_min_level, p_max_level,
    p_rated, p_best_of, p_target_points, p_win_by, nullif(trim(p_notes), ''))
  returning * into m;

  insert into match_players (match_id, player_id, team, slot) values (m.id, v, 1, 1);

  if coalesce(array_length(p_invite_ids, 1), 0) > 0 then
    perform invite_players(m.id, p_invite_ids);
  end if;
  return jsonb_build_object('id', m.id, 'share_code', m.share_code);
end $$;

create or replace function public.join_match(p_match_id uuid, p_team int default null, p_share_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  m public.matches;
  v_invited boolean;
  v_rating numeric;
  v_team int;
  v_slot int;
  v_name text;
  v_cnt1 int; v_cnt2 int;
begin
  -- Row lock serialises all joins/leaves of this match: when two players race
  -- for the last seat, the second one waits here and then sees it taken.
  select * into m from matches where id = p_match_id for update;
  if not found then perform _err('not_found', 'Zápas neexistuje.'); end if;

  if exists (select 1 from match_players where match_id = m.id and player_id = v) then
    select team, slot into v_team, v_slot from match_players where match_id = m.id and player_id = v;
    return jsonb_build_object('status', 'already_joined', 'team', v_team, 'slot', v_slot);
  end if;
  if m.status = 'cancelled' then perform _err('match_cancelled', 'Zápas byl zrušen.'); end if;
  if m.status = 'completed' then perform _err('match_completed', 'Zápas už je odehraný.'); end if;
  -- late joins are allowed for a day after the match, so already-played
  -- matches can be logged (create_match accepts start times up to 24 h back)
  if now() > m.starts_at + make_interval(mins => m.duration_min) + interval '24 hours' then
    perform _err('match_over', 'Zápas už skončil.');
  end if;

  select exists (select 1 from match_invitations where match_id = m.id and invitee_id = v and status = 'pending')
    into v_invited;
  if m.visibility = 'private' and not v_invited and coalesce(p_share_code, '') <> m.share_code
     and not (m.club_id is not null and exists (select 1 from club_members where club_id = m.club_id and user_id = v)) then
    perform _err('private_match', 'Soukromý zápas – přidat se lze jen na pozvánku nebo přes sdílený odkaz.');
  end if;

  select rating into v_rating from player_ratings where player_id = v and format = m.format;
  if not v_invited and ((m.min_level is not null and v_rating < m.min_level - 0.25)
                     or (m.max_level is not null and v_rating > m.max_level + 0.25)) then
    perform _err('level_out_of_range', format('Zápas je pro úroveň %s–%s, váš rating je %s.',
      coalesce(to_char(m.min_level, 'FM0.00'), '…'), coalesce(to_char(m.max_level, 'FM0.00'), '…'), to_char(v_rating, 'FM0.00')));
  end if;

  select count(*) filter (where team = 1), count(*) filter (where team = 2) into v_cnt1, v_cnt2
  from match_players where match_id = m.id;
  if v_cnt1 + v_cnt2 >= m.capacity then
    perform _err('match_full', 'Zápas je už plný – poslední místo právě obsadil někdo jiný.');
  end if;

  v_team := coalesce(p_team, case when v_cnt1 <= v_cnt2 then 1 else 2 end);
  select s into v_slot from generate_series(1, m.capacity / 2) s
  where not exists (select 1 from match_players where match_id = m.id and team = v_team and slot = s)
  order by s limit 1;
  if v_slot is null then
    perform _err('team_full', 'V tomto týmu už není volné místo.');
  end if;

  insert into match_players (match_id, player_id, team, slot) values (m.id, v, v_team, v_slot);
  update match_invitations set status = 'accepted', responded_at = now()
    where match_id = m.id and invitee_id = v and status = 'pending';
  perform _refresh_match_status(m.id);

  select display_name into v_name from profiles where id = v;
  if m.created_by <> v then
    perform _notify(m.created_by, 'player_joined', v_name || ' se přidal(a) do zápasu',
      _fmt_when(m.starts_at), m.id);
  end if;
  return jsonb_build_object('status', 'joined', 'team', v_team, 'slot', v_slot);
end $$;

create or replace function public.leave_match(p_match_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  m public.matches;
begin
  select * into m from matches where id = p_match_id for update;
  if not found then perform _err('not_found', 'Zápas neexistuje.'); end if;
  if not exists (select 1 from match_players where match_id = m.id and player_id = v) then
    return jsonb_build_object('status', 'not_joined');
  end if;
  if m.created_by = v then
    perform _err('creator_cannot_leave', 'Organizátor se nemůže odhlásit – zápas můžete zrušit.');
  end if;
  if exists (select 1 from match_results where match_id = m.id and status in ('pending', 'confirmed', 'disputed')) then
    perform _err('result_exists', 'K zápasu už je zadaný výsledek, odhlásit se nelze.');
  end if;
  delete from match_players where match_id = m.id and player_id = v;
  perform _refresh_match_status(m.id);
  perform _notify(m.created_by, 'player_left',
    (select display_name from profiles where id = v) || ' se odhlásil(a) ze zápasu', _fmt_when(m.starts_at), m.id);
  return jsonb_build_object('status', 'left');
end $$;

create or replace function public.update_match(p_match_id uuid, p_starts_at timestamptz default null,
  p_venue_id uuid default null, p_court_label text default null, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  m public.matches;
  p record;
begin
  select * into m from matches where id = p_match_id for update;
  if not found then perform _err('not_found', 'Zápas neexistuje.'); end if;
  if m.created_by <> v then perform _err('forbidden', 'Zápas může upravit jen organizátor.'); end if;
  if m.status not in ('open', 'full') then perform _err('match_locked', 'Zápas už nelze upravit.'); end if;
  update matches set
    starts_at = coalesce(p_starts_at, starts_at),
    venue_id = coalesce(p_venue_id, venue_id),
    court_label = coalesce(nullif(trim(p_court_label), ''), court_label),
    notes = coalesce(p_notes, notes),
    updated_at = now()
  where id = m.id;
  if (p_starts_at is not null and p_starts_at <> m.starts_at) or (p_venue_id is not null and p_venue_id <> m.venue_id) then
    for p in select player_id from match_players where match_id = m.id and player_id <> v
             union select invitee_id from match_invitations where match_id = m.id and status = 'pending' loop
      perform _notify(p.player_id, 'time_change', 'Změna zápasu',
        'Nový termín: ' || _fmt_when(coalesce(p_starts_at, m.starts_at)) ||
        coalesce(', ' || (select name from venues where id = coalesce(p_venue_id, m.venue_id)), ''), m.id);
    end loop;
  end if;
  return jsonb_build_object('status', 'updated');
end $$;

create or replace function public.cancel_match(p_match_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  m public.matches;
  p record;
begin
  select * into m from matches where id = p_match_id for update;
  if not found then perform _err('not_found', 'Zápas neexistuje.'); end if;
  if m.created_by <> v then perform _err('forbidden', 'Zápas může zrušit jen organizátor.'); end if;
  if exists (select 1 from match_results where match_id = m.id and status = 'confirmed') then
    perform _err('match_locked', 'Zápas s potvrzeným výsledkem nelze zrušit.');
  end if;
  update matches set status = 'cancelled', updated_at = now() where id = m.id;
  for p in select player_id from match_players where match_id = m.id and player_id <> v loop
    perform _notify(p.player_id, 'match_cancelled', 'Zápas byl zrušen', _fmt_when(m.starts_at), m.id);
  end loop;
  return jsonb_build_object('status', 'cancelled');
end $$;

create or replace function public.invite_players(p_match_id uuid, p_player_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  m public.matches;
  pid uuid;
  n int := 0;
  v_name text;
begin
  select * into m from matches where id = p_match_id;
  if not found then perform _err('not_found', 'Zápas neexistuje.'); end if;
  if not is_match_participant(m.id, v) then
    perform _err('forbidden', 'Zvát mohou jen hráči zápasu.');
  end if;
  if m.status not in ('open', 'full') then perform _err('match_locked', 'Do tohoto zápasu už nelze zvát.'); end if;
  select display_name into v_name from profiles where id = v;
  foreach pid in array coalesce(p_player_ids, '{}') loop
    continue when pid = v or is_match_participant(m.id, pid)
      or not exists (select 1 from profiles where id = pid);
    insert into match_invitations (match_id, inviter_id, invitee_id)
    values (m.id, v, pid)
    on conflict (match_id, invitee_id) do update set status = 'pending', inviter_id = v, created_at = now()
      where match_invitations.status <> 'accepted';
    perform _notify(pid, 'invite', v_name || ' vás zve na zápas',
      (case when m.format = 'doubles' then 'Čtyřhra' else 'Dvouhra' end) || ', ' || _fmt_when(m.starts_at) ||
      coalesce(', ' || (select name from venues where id = m.venue_id), ''), m.id);
    n := n + 1;
  end loop;
  return jsonb_build_object('invited', n);
end $$;

create or replace function public.respond_invitation(p_invitation_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  i public.match_invitations;
begin
  select * into i from match_invitations where id = p_invitation_id;
  if not found or i.invitee_id <> v then perform _err('not_found', 'Pozvánka neexistuje.'); end if;
  if i.status <> 'pending' then return jsonb_build_object('status', i.status); end if;
  if p_accept then
    return join_match(i.match_id, null, null);
  end if;
  update match_invitations set status = 'declined', responded_at = now() where id = i.id;
  return jsonb_build_object('status', 'declined');
end $$;

create or replace function public._match_card(m public.matches)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', m.id, 'format', m.format, 'visibility', m.visibility, 'status', m.status,
    'starts_at', m.starts_at, 'duration_min', m.duration_min, 'capacity', m.capacity,
    'min_level', m.min_level, 'max_level', m.max_level, 'rated', m.rated, 'court_label', m.court_label,
    'event_id', m.event_id, 'round_no', m.round_no, 'is_demo', m.is_demo,
    'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'district', v.district,
                'lat', v.lat, 'lng', v.lng, 'indoor', v.indoor) from venues v where v.id = m.venue_id),
    'players', coalesce((select jsonb_agg(_player_json(mp.player_id, m.format) || jsonb_build_object('team', mp.team, 'slot', mp.slot)
                         order by mp.team, mp.slot) from match_players mp where mp.match_id = m.id), '[]'::jsonb),
    'free_slots', m.capacity - (select count(*) from match_players where match_id = m.id),
    'avg_rating', (select round(avg(pr.rating), 2) from match_players mp join player_ratings pr
                    on pr.player_id = mp.player_id and pr.format = m.format where mp.match_id = m.id),
    'result', (select jsonb_build_object('id', r.id, 'status', r.status, 'games', r.games, 'winner_team', r.winner_team,
                 'submitted_team', r.submitted_team)
               from match_results r where r.match_id = m.id and r.status in ('pending', 'disputed', 'confirmed')
               order by (r.status = 'confirmed') desc, r.version desc limit 1))
$$;

create or replace function public.list_open_matches(
  p_city text default null, p_venue_id uuid default null,
  p_from timestamptz default null, p_to timestamptz default null,
  p_min_level numeric default null, p_max_level numeric default null,
  p_format match_format default null,
  p_lat double precision default null, p_lng double precision default null, p_radius_km numeric default null,
  p_fits_me boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v uuid := _uid();
begin
  return coalesce((
    select jsonb_agg(_match_card(m) || jsonb_build_object(
             'distance_km', round(_distance_km(p_lat, p_lng, ve.lat, ve.lng)::numeric, 1),
             'joined', exists (select 1 from match_players mp where mp.match_id = m.id and mp.player_id = v))
           order by m.starts_at)
    from matches m
    join venues ve on ve.id = m.venue_id
    where m.visibility = 'public'
      and m.status = 'open'
      and m.event_id is null
      and m.starts_at >= coalesce(p_from, now() - interval '15 minutes')
      and (p_to is null or m.starts_at < p_to)
      and (p_city is null or ve.city ilike p_city)
      and (p_venue_id is null or ve.id = p_venue_id)
      and (p_format is null or m.format = p_format)
      -- level filter: the match's level window must overlap the requested one
      and (p_min_level is null or coalesce(m.max_level, 9) >= p_min_level)
      and (p_max_level is null or coalesce(m.min_level, 0) <= p_max_level)
      and (p_radius_km is null or p_lat is null or _distance_km(p_lat, p_lng, ve.lat, ve.lng) <= p_radius_km)
      and (not p_fits_me or exists (
            select 1 from player_ratings pr where pr.player_id = v and pr.format = m.format
              and pr.rating >= coalesce(m.min_level, 0) - 0.25 and pr.rating <= coalesce(m.max_level, 9) + 0.25))
  ), '[]'::jsonb);
end $$;

create or replace function public.list_my_matches()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v uuid := _uid();
begin
  return jsonb_build_object(
    'upcoming', coalesce((select jsonb_agg(_match_card(m) order by m.starts_at) from matches m
        where m.status in ('open', 'full') and m.starts_at + make_interval(mins => m.duration_min) >= now()
          and exists (select 1 from match_players mp where mp.match_id = m.id and mp.player_id = v)), '[]'::jsonb),
    'needs_result', coalesce((select jsonb_agg(_match_card(m) || jsonb_build_object(
          'needs_my_confirmation', exists (select 1 from match_results r join match_players mp on mp.match_id = r.match_id and mp.player_id = v
                                           where r.match_id = m.id and r.status = 'pending' and r.submitted_team <> mp.team))
        order by m.starts_at desc) from matches m
        where m.status in ('open', 'full') and m.starts_at <= now()
          and exists (select 1 from match_players mp where mp.match_id = m.id and mp.player_id = v)), '[]'::jsonb),
    'past', coalesce((select jsonb_agg(_match_card(m) order by m.starts_at desc) from (
        select * from matches m where m.status in ('completed', 'cancelled')
          and exists (select 1 from match_players mp where mp.match_id = m.id and mp.player_id = v)
        order by m.starts_at desc limit 30) m), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(_match_card(m) || jsonb_build_object('invitation_id', i.id,
          'inviter', (select display_name from profiles where id = i.inviter_id)) order by m.starts_at)
        from match_invitations i join matches m on m.id = i.match_id
        where i.invitee_id = v and i.status = 'pending' and m.status in ('open', 'full')), '[]'::jsonb));
end $$;

create or replace function public.get_match(p_match_id uuid, p_share_code text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v uuid := _uid();
  m public.matches;
  my_team int;
  active public.match_results;
  confirmed public.match_results;
begin
  select * into m from matches where id = p_match_id or (p_match_id is null and share_code = p_share_code);
  if not found then perform _err('not_found', 'Zápas neexistuje.'); end if;
  if not can_view_match(m.id) and coalesce(p_share_code, '') <> m.share_code then
    perform _err('forbidden', 'Tento zápas je soukromý.');
  end if;
  select team into my_team from match_players where match_id = m.id and player_id = v;
  select * into active from match_results where match_id = m.id and status in ('pending', 'disputed');
  select * into confirmed from match_results where match_id = m.id and status = 'confirmed';

  return _match_card(m) || jsonb_build_object(
    'created_by', m.created_by,
    'notes', m.notes,
    'best_of', m.best_of, 'target_points', m.target_points, 'win_by', m.win_by,
    'share_code', case when my_team is not null or m.visibility = 'public' then m.share_code end,
    'club', (select jsonb_build_object('id', c.id, 'name', c.name) from clubs c where c.id = m.club_id),
    'event', (select jsonb_build_object('id', e.id, 'title', e.title) from events e where e.id = m.event_id),
    'venue_full', (select to_jsonb(ve) from venues ve where ve.id = m.venue_id),
    'me', jsonb_build_object(
      'id', v,
      'team', my_team,
      'is_creator', m.created_by = v,
      'invitation_id', (select id from match_invitations where match_id = m.id and invitee_id = v and status = 'pending'),
      'can_join', my_team is null and m.status = 'open',
      'can_leave', my_team is not null and m.created_by <> v and active.id is null and confirmed.id is null and m.status in ('open', 'full'),
      'can_submit', my_team is not null and m.status in ('open', 'full', 'completed')
                    and (select count(*) from match_players where match_id = m.id) = m.capacity
                    and m.starts_at <= now()
                    and (active.id is null or active.status = 'disputed' or active.submitted_team = my_team),
      'can_confirm', my_team is not null and active.status = 'pending' and active.submitted_team <> my_team,
      'can_dispute', my_team is not null and active.status = 'pending' and active.submitted_team <> my_team),
    'active_result', case when active.id is null then null else jsonb_build_object(
        'id', active.id, 'version', active.version, 'games', active.games, 'winner_team', active.winner_team,
        'status', active.status, 'submitted_team', active.submitted_team,
        'submitted_by', (select display_name from profiles where id = active.submitted_by),
        'is_correction', active.corrects_result_id is not null,
        'dispute_reason', active.dispute_reason, 'created_at', active.created_at) end,
    'confirmed_result', case when confirmed.id is null then null else jsonb_build_object(
        'id', confirmed.id, 'version', confirmed.version, 'games', confirmed.games,
        'winner_team', confirmed.winner_team, 'confirmed_at', confirmed.confirmed_at,
        'submitted_by', (select display_name from profiles where id = confirmed.submitted_by),
        'confirmed_by', (select display_name from profiles where id = confirmed.confirmed_by)) end,
    'rating_changes', coalesce((select jsonb_agg(jsonb_build_object(
        'player_id', e.player_id, 'display_name', p.display_name, 'team', e.team, 'won', e.won,
        'rating_before', e.rating_before, 'rating_after', e.rating_after, 'delta', e.delta,
        'expected', e.expected, 'performance', e.performance, 'confidence_after', pmr_confidence(e.rd_after))
        order by e.team, p.display_name)
      from rating_events e join profiles p on p.id = e.player_id
      where e.match_id = m.id and e.snapshot_id is null), '[]'::jsonb),
    'audit', case when my_team is not null or m.created_by = v then coalesce((select jsonb_agg(jsonb_build_object(
        'action', a.action, 'at', a.created_at, 'actor', (select display_name from profiles where id = a.actor_id),
        'details', a.details) order by a.id) from result_audit a where a.match_id = m.id), '[]'::jsonb) end,
    'invitations', case when my_team is not null then coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'invitee', (select display_name from profiles where id = i.invitee_id), 'status', i.status))
        from match_invitations i where i.match_id = m.id), '[]'::jsonb) end);
end $$;

-- ---------------------------------------------------------------------------
-- Chat
-- ---------------------------------------------------------------------------
create or replace function public.list_match_messages(p_match_id uuid, p_after_id bigint default 0)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v uuid := _uid();
begin
  if not (is_match_participant(p_match_id, v)
          or exists (select 1 from matches where id = p_match_id and created_by = v)
          or exists (select 1 from match_invitations where match_id = p_match_id and invitee_id = v)) then
    perform _err('forbidden', 'Chat vidí jen hráči zápasu.');
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', mm.id, 'body', mm.body, 'created_at', mm.created_at,
      'author_id', mm.author_id, 'author', p.display_name, 'avatar_color', p.avatar_color) order by mm.id)
    from match_messages mm join profiles p on p.id = mm.author_id
    where mm.match_id = p_match_id and mm.id > coalesce(p_after_id, 0)), '[]'::jsonb);
end $$;

create or replace function public.send_match_message(p_match_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  new_id bigint;
begin
  if not is_match_participant(p_match_id, v) then
    perform _err('forbidden', 'Psát mohou jen hráči zápasu.');
  end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then perform _err('empty', 'Zpráva je prázdná.'); end if;
  insert into match_messages (match_id, author_id, body) values (p_match_id, v, trim(p_body)) returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

-- ---------------------------------------------------------------------------
-- Results: submit -> confirm / dispute, corrections with audit trail
-- ---------------------------------------------------------------------------
create or replace function public.submit_result(p_match_id uuid, p_games jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  m public.matches;
  my_team int;
  winner int;
  open_r public.match_results;
  conf_r public.match_results;
  v_version int;
  new_id uuid;
  p record;
  v_name text;
begin
  select * into m from matches where id = p_match_id for update;
  if not found then perform _err('not_found', 'Zápas neexistuje.'); end if;
  select team into my_team from match_players where match_id = m.id and player_id = v;
  if my_team is null then perform _err('not_participant', 'Výsledek může zadat jen hráč zápasu.'); end if;
  if m.status = 'cancelled' then perform _err('match_cancelled', 'Zápas byl zrušen.'); end if;
  if (select count(*) from match_players where match_id = m.id) < m.capacity then
    perform _err('match_not_full', 'Zápas nemá obsazená všechna místa.');
  end if;
  if m.starts_at > now() then perform _err('not_started', 'Zápas ještě nezačal.'); end if;

  winner := validate_games(p_games, m.best_of, m.target_points, m.win_by);

  select * into open_r from match_results where match_id = m.id and status in ('pending', 'disputed');
  select * into conf_r from match_results where match_id = m.id and status = 'confirmed';

  if open_r.id is not null then
    if open_r.status = 'pending' and open_r.submitted_team <> my_team then
      perform _err('result_pending_other', 'Soupeři už výsledek zadali – potvrďte ho, nebo ho rozporujte.');
    end if;
    -- own pending entry being edited, or a disputed one being re-entered
    update match_results set status = case when corrects_result_id is null then 'superseded'::result_status
                                           else 'rejected'::result_status end
    where id = open_r.id;
  end if;

  select coalesce(max(version), 0) + 1 into v_version from match_results where match_id = m.id;
  insert into match_results (match_id, version, games, winner_team, submitted_by, submitted_team, corrects_result_id)
  values (m.id, v_version, p_games, winner, v, my_team, conf_r.id)
  returning id into new_id;

  insert into result_audit (match_id, result_id, actor_id, action, details)
  values (m.id, new_id, v, case when conf_r.id is null then 'submitted' else 'correction_proposed' end,
          jsonb_build_object('games', p_games, 'winner_team', winner, 'version', v_version,
                             'replaces', open_r.id, 'corrects', conf_r.id,
                             'previous_games', coalesce(conf_r.games, open_r.games)));

  select display_name into v_name from profiles where id = v;
  for p in select player_id from match_players where match_id = m.id and team <> my_team loop
    perform _notify(p.player_id, 'result_pending',
      case when conf_r.id is null then 'Potvrďte výsledek zápasu' else 'Návrh opravy výsledku' end,
      v_name || ' zadal(a) ' || _games_text(p_games), m.id);
  end loop;
  return jsonb_build_object('id', new_id, 'version', v_version, 'winner_team', winner,
                            'status', 'pending', 'is_correction', conf_r.id is not null);
end $$;

create or replace function public.confirm_result(p_result_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  r public.match_results;
  m public.matches;
  my_team int;
  old_r public.match_results;
  applied boolean := false;
  v_snapshot bigint;
  p record;
begin
  select * into r from match_results where id = p_result_id;
  if not found then perform _err('not_found', 'Výsledek neexistuje.'); end if;
  -- lock the match, then re-read the result: concurrent confirmations queue here
  select * into m from matches where id = r.match_id for update;
  select * into r from match_results where id = p_result_id;
  select team into my_team from match_players where match_id = m.id and player_id = v;

  if my_team is null then
    perform _err('not_participant', 'Výsledek může potvrdit jen hráč zápasu.');
  end if;
  if r.status = 'confirmed' then
    -- idempotent: a repeated confirmation is a no-op, ratings do not move again
    return jsonb_build_object('status', 'confirmed', 'already', true, 'rating_applied', false);
  end if;
  if r.status <> 'pending' then
    perform _err('result_not_pending', 'Tento výsledek už nelze potvrdit.');
  end if;
  if my_team = r.submitted_team then
    perform _err('same_team', 'Výsledek musí potvrdit hráč ze soupeřova týmu.');
  end if;

  if r.corrects_result_id is not null then
    select * into old_r from match_results where id = r.corrects_result_id;
    update match_results set status = 'superseded' where id = old_r.id;
    update match_results set status = 'confirmed', confirmed_by = v, confirmed_at = now() where id = r.id;
    insert into result_audit (match_id, result_id, actor_id, action, details)
    values (m.id, r.id, v, 'corrected', jsonb_build_object(
      'old_result', old_r.id, 'old_games', old_r.games, 'new_games', r.games,
      'old_winner', old_r.winner_team, 'new_winner', r.winner_team));
    if m.rated and m.rating_seq is not null then
      v_snapshot := _recompute_ratings(m.format, 'correction', r.id);
      insert into result_audit (match_id, result_id, actor_id, action, details)
      values (m.id, r.id, v, 'rating_recomputed', jsonb_build_object('snapshot_id', v_snapshot, 'format', m.format));
      applied := true;
    elsif m.rated then
      applied := _apply_result_rating(r.id);
    end if;
  else
    update match_results set status = 'confirmed', confirmed_by = v, confirmed_at = now() where id = r.id;
    update matches set status = 'completed', updated_at = now() where id = m.id;
    insert into result_audit (match_id, result_id, actor_id, action, details)
    values (m.id, r.id, v, 'confirmed', jsonb_build_object('games', r.games, 'winner_team', r.winner_team));
    applied := _apply_result_rating(r.id);
  end if;

  update notifications set read_at = now()
   where match_id = m.id and type = 'result_pending' and read_at is null
     and user_id in (select player_id from match_players where match_id = m.id and team = my_team);
  for p in select player_id from match_players where match_id = m.id and player_id <> v loop
    perform _notify(p.player_id, 'result_confirmed',
      case when r.corrects_result_id is null then 'Výsledek potvrzen' else 'Oprava výsledku potvrzena' end,
      _games_text(r.games) || case when m.rated then ' · rating aktualizován' else '' end, m.id);
  end loop;

  return jsonb_build_object('status', 'confirmed', 'already', false, 'rating_applied', applied,
    'changes', (select jsonb_agg(jsonb_build_object('player_id', player_id, 'delta', delta, 'rating_after', rating_after))
                from rating_events where match_id = m.id and snapshot_id is null));
end $$;

create or replace function public.dispute_result(p_result_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  r public.match_results;
  m public.matches;
  my_team int;
  p record;
  new_status result_status;
begin
  select * into r from match_results where id = p_result_id;
  if not found then perform _err('not_found', 'Výsledek neexistuje.'); end if;
  select * into m from matches where id = r.match_id for update;
  select * into r from match_results where id = p_result_id;
  select team into my_team from match_players where match_id = m.id and player_id = v;
  if my_team is null then perform _err('not_participant', 'Rozporovat může jen hráč zápasu.'); end if;
  if r.status <> 'pending' then perform _err('result_not_pending', 'Tento výsledek už nelze rozporovat.'); end if;
  if my_team = r.submitted_team then perform _err('same_team', 'Rozporovat může jen soupeřův tým.'); end if;

  -- a rejected correction leaves the confirmed result in place
  new_status := case when r.corrects_result_id is null then 'disputed' else 'rejected' end;
  update match_results set status = new_status, disputed_by = v, dispute_reason = nullif(trim(p_reason), '')
  where id = r.id;
  insert into result_audit (match_id, result_id, actor_id, action, details)
  values (m.id, r.id, v, case when new_status = 'disputed' then 'disputed' else 'rejected' end,
          jsonb_build_object('reason', p_reason, 'games', r.games));
  for p in select player_id from match_players where match_id = m.id and team = r.submitted_team loop
    perform _notify(p.player_id, 'result_disputed',
      case when new_status = 'disputed' then 'Výsledek byl rozporován' else 'Oprava výsledku zamítnuta' end,
      coalesce(p_reason, 'Zadejte prosím výsledek znovu.'), m.id);
  end loop;
  return jsonb_build_object('status', new_status);
end $$;

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create or replace function public.list_notifications(p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v uuid := _uid();
begin
  return coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc, n.id desc) from (
    select * from notifications where user_id = v order by created_at desc, id desc limit least(p_limit, 200)) n), '[]'::jsonb);
end $$;

create or replace function public.mark_notifications_read(p_ids bigint[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _uid(); n int;
begin
  update notifications set read_at = now()
  where user_id = v and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return jsonb_build_object('marked', n);
end $$;
