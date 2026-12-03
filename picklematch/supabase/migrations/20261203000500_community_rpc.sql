-- PickleMatch: clubs, posts, events, tournaments (fixed pairs + rotating partners)

create or replace function public._club_role(p_club_id uuid, p_user uuid)
returns club_role language sql stable security definer set search_path = public as $$
  select role from club_members where club_id = p_club_id and user_id = p_user
$$;

create or replace function public.is_club_member(p_club_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from club_members where club_id = p_club_id and user_id = auth.uid())
$$;

create or replace function public._require_organizer(p_club_id uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid := _uid();
begin
  if coalesce(_club_role(p_club_id, v)::text, '') not in ('owner', 'organizer') then
    perform _err('forbidden', 'Tuto akci může provést jen organizátor klubu.');
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Clubs
-- ---------------------------------------------------------------------------
create or replace function public.list_clubs(p_city text default null, p_query text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'city', c.city, 'description', c.description, 'accent_color', c.accent_color,
      'is_open', c.is_open, 'is_demo', c.is_demo,
      'venue', (select name from venues where id = c.home_venue_id),
      'members', (select count(*) from club_members where club_id = c.id),
      'my_role', _club_role(c.id, auth.uid()),
      'next_event', (select jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at)
                     from events e where e.club_id = c.id and e.starts_at > now() and e.status <> 'cancelled'
                     order by e.starts_at limit 1))
    order by (_club_role(c.id, auth.uid()) is null), c.name), '[]'::jsonb)
  from clubs c
  where (p_city is null or c.city ilike p_city)
    and (p_query is null or c.name ilike '%' || p_query || '%')
$$;

create or replace function public.create_club(p_name text, p_city text, p_description text default null,
  p_home_venue_id uuid default null, p_is_open boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _uid(); new_id uuid;
begin
  insert into clubs (name, city, description, home_venue_id, is_open, created_by)
  values (trim(p_name), trim(p_city), nullif(trim(p_description), ''), p_home_venue_id, p_is_open, v)
  returning id into new_id;
  insert into club_members (club_id, user_id, role) values (new_id, v, 'owner');
  return jsonb_build_object('id', new_id);
end $$;

create or replace function public.join_club(p_club_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _uid(); c public.clubs;
begin
  select * into c from clubs where id = p_club_id;
  if not found then perform _err('not_found', 'Klub neexistuje.'); end if;
  if not c.is_open then perform _err('club_closed', 'Do klubu přijímá členy organizátor.'); end if;
  insert into club_members (club_id, user_id) values (c.id, v) on conflict do nothing;
  return jsonb_build_object('status', 'member');
end $$;

create or replace function public.leave_club(p_club_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _uid();
begin
  if _club_role(p_club_id, v) = 'owner' then
    perform _err('owner_cannot_leave', 'Zakladatel klub opustit nemůže.');
  end if;
  delete from club_members where club_id = p_club_id and user_id = v;
  return jsonb_build_object('status', 'left');
end $$;

create or replace function public.set_member_role(p_club_id uuid, p_user_id uuid, p_role club_role)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _uid();
begin
  if _club_role(p_club_id, v) is distinct from 'owner' then
    perform _err('forbidden', 'Role může měnit jen zakladatel klubu.');
  end if;
  if p_role = 'owner' then perform _err('forbidden', 'Zakladatel je jen jeden.'); end if;
  update club_members set role = p_role where club_id = p_club_id and user_id = p_user_id and role <> 'owner';
  return jsonb_build_object('status', 'ok');
end $$;

create or replace function public.create_club_post(p_club_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _uid(); new_id bigint;
begin
  if _club_role(p_club_id, v) is null then perform _err('forbidden', 'Příspěvky mohou psát jen členové.'); end if;
  insert into club_posts (club_id, author_id, body) values (p_club_id, v, trim(p_body)) returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

create or replace function public.get_club(p_club_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v uuid := _uid(); c public.clubs; v_role club_role;
begin
  select * into c from clubs where id = p_club_id;
  if not found then perform _err('not_found', 'Klub neexistuje.'); end if;
  v_role := _club_role(c.id, v);
  return to_jsonb(c) || jsonb_build_object(
    'my_role', v_role,
    'venue', (select jsonb_build_object('id', ve.id, 'name', ve.name, 'address', ve.address) from venues ve where ve.id = c.home_venue_id),
    'member_count', (select count(*) from club_members where club_id = c.id),
    'members', coalesce((select jsonb_agg(_player_json(cm.user_id, 'doubles') || jsonb_build_object('role', cm.role)
        order by cm.role, cm.joined_at) from club_members cm where cm.club_id = c.id), '[]'::jsonb),
    'posts', case when v_role is not null or c.is_open then coalesce((select jsonb_agg(jsonb_build_object(
        'id', po.id, 'body', po.body, 'created_at', po.created_at, 'pinned', po.pinned,
        'author', p.display_name, 'author_id', p.id, 'avatar_color', p.avatar_color) order by po.pinned desc, po.created_at desc)
      from (select * from club_posts where club_id = c.id order by pinned desc, created_at desc limit 30) po
      join profiles p on p.id = po.author_id), '[]'::jsonb) else '[]'::jsonb end,
    'events', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'title', e.title, 'kind', e.kind, 'tournament_format', e.tournament_format,
        'starts_at', e.starts_at, 'capacity', e.capacity, 'status', e.status,
        'registered', (select coalesce(sum(case when r.partner_id is null then 1 else 2 end), 0) from event_registrations r
                       where r.event_id = e.id and r.status = 'registered'),
        'venue', (select name from venues where id = e.venue_id)) order by e.starts_at)
      from events e where e.club_id = c.id and e.status <> 'cancelled' and e.starts_at > now() - interval '14 days'), '[]'::jsonb),
    'leaderboard', coalesce((select jsonb_agg(x order by (x->>'rating')::numeric desc) from (
        select jsonb_build_object('player_id', p.id, 'display_name', p.display_name, 'avatar_color', p.avatar_color,
          'rating', pr.rating, 'confidence', pmr_confidence(pr.rd), 'matches_played', pr.matches_played,
          'wins', pr.wins, 'losses', pr.losses) as x
        from club_members cm join profiles p on p.id = cm.user_id
        join player_ratings pr on pr.player_id = p.id and pr.format = 'doubles'
        where cm.club_id = c.id) t), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
create or replace function public.create_event(
  p_club_id uuid, p_kind event_kind, p_title text, p_starts_at timestamptz, p_capacity int,
  p_tournament_format tournament_format default null, p_description text default null,
  p_venue_id uuid default null, p_courts int default 2, p_round_minutes int default 20,
  p_rated boolean default false, p_target_points int default 11, p_rounds int default null,
  p_min_level numeric default null, p_max_level numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _require_organizer(p_club_id); new_id uuid; c public.clubs; mem record;
begin
  if p_kind = 'tournament' and p_tournament_format is null then
    perform _err('invalid_event', 'U turnaje vyberte formát.');
  end if;
  if p_kind = 'tournament' and p_tournament_format = 'fixed_pairs' and p_capacity % 2 <> 0 then
    perform _err('invalid_event', 'Turnaj dvojic potřebuje sudou kapacitu hráčů.');
  end if;
  select * into c from clubs where id = p_club_id;
  insert into events (club_id, organizer_id, kind, tournament_format, title, description, venue_id, starts_at,
                      capacity, courts, round_minutes, rated, target_points, rounds, min_level, max_level)
  values (p_club_id, v, p_kind, case when p_kind = 'tournament' then p_tournament_format end, trim(p_title),
          nullif(trim(p_description), ''), coalesce(p_venue_id, c.home_venue_id), p_starts_at, p_capacity,
          p_courts, p_round_minutes, p_rated, p_target_points, p_rounds, p_min_level, p_max_level)
  returning id into new_id;
  for mem in select user_id from club_members where club_id = p_club_id and user_id <> v loop
    perform _notify(mem.user_id, 'event_update', 'Nová akce: ' || trim(p_title), c.name || ', ' || _fmt_when(p_starts_at),
                    null, new_id, p_club_id);
  end loop;
  return jsonb_build_object('id', new_id);
end $$;

create or replace function public._event_used(p_event_id uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when partner_id is null then 1 else 2 end), 0)::int
  from event_registrations where event_id = p_event_id and status = 'registered'
$$;

create or replace function public.register_event(p_event_id uuid, p_partner_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v uuid := _uid();
  e public.events;
  c public.clubs;
  need int;
  st registration_status;
  v_rating numeric;
begin
  select * into e from events where id = p_event_id for update;   -- serialises capacity checks
  if not found then perform _err('not_found', 'Akce neexistuje.'); end if;
  if e.status <> 'registration' then perform _err('registration_closed', 'Registrace je uzavřená.'); end if;
  select * into c from clubs where id = e.club_id;
  if _club_role(c.id, v) is null then
    if not c.is_open then perform _err('forbidden', 'Akce je jen pro členy klubu.'); end if;
    insert into club_members (club_id, user_id) values (c.id, v) on conflict do nothing;
  end if;
  if exists (select 1 from event_registrations where event_id = e.id and status in ('registered', 'waitlisted')
             and (user_id = v or partner_id = v)) then
    perform _err('already_registered', 'Na akci už jste přihlášeni.');
  end if;
  if e.tournament_format = 'fixed_pairs' then
    if p_partner_id is null or p_partner_id = v then
      perform _err('partner_required', 'Turnaj stálých dvojic vyžaduje spoluhráče.');
    end if;
    if exists (select 1 from event_registrations where event_id = e.id and status in ('registered', 'waitlisted')
               and (user_id = p_partner_id or partner_id = p_partner_id)) then
      perform _err('partner_taken', 'Spoluhráč už je přihlášen v jiné dvojici.');
    end if;
    need := 2;
  else
    need := 1;
  end if;
  select rating into v_rating from player_ratings where player_id = v and format = 'doubles';
  if (e.min_level is not null and v_rating < e.min_level - 0.25) or (e.max_level is not null and v_rating > e.max_level + 0.25) then
    perform _err('level_out_of_range', 'Akce je určena pro jinou úroveň.');
  end if;
  st := case when _event_used(e.id) + need <= e.capacity then 'registered' else 'waitlisted' end;
  insert into event_registrations (event_id, user_id, partner_id, status)
  values (e.id, v, case when need = 2 then p_partner_id end, st)
  on conflict (event_id, user_id) do update set partner_id = excluded.partner_id, status = excluded.status,
     created_at = clock_timestamp();
  if need = 2 then
    perform _notify(p_partner_id, 'event_update', 'Přihlášení do turnaje',
      (select display_name from profiles where id = v) || ' vás přihlásil(a) jako spoluhráče: ' || e.title, null, e.id, e.club_id);
  end if;
  return jsonb_build_object('status', st);
end $$;

create or replace function public._promote_waitlist(p_event_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; w record;
begin
  select * into e from events where id = p_event_id;
  for w in select * from event_registrations where event_id = e.id and status = 'waitlisted' order by created_at loop
    exit when _event_used(e.id) + (case when w.partner_id is null then 1 else 2 end) > e.capacity;
    update event_registrations set status = 'registered' where id = w.id;
    perform _notify(w.user_id, 'event_update', 'Postup z náhradníků', 'Jste přihlášeni: ' || e.title, null, e.id, e.club_id);
  end loop;
end $$;

create or replace function public.withdraw_event(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := _uid(); e public.events;
begin
  select * into e from events where id = p_event_id for update;
  if e.status <> 'registration' then perform _err('registration_closed', 'Akce už běží, odhlášení není možné.'); end if;
  update event_registrations set status = 'cancelled'
  where event_id = e.id and (user_id = v or partner_id = v) and status in ('registered', 'waitlisted');
  perform _promote_waitlist(e.id);
  return jsonb_build_object('status', 'cancelled');
end $$;

create or replace function public.manage_registration(p_registration_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.event_registrations; e public.events;
begin
  select * into r from event_registrations where id = p_registration_id;
  if not found then perform _err('not_found', 'Přihláška neexistuje.'); end if;
  select * into e from events where id = r.event_id for update;
  perform _require_organizer(e.club_id);
  if p_action = 'remove' then
    update event_registrations set status = 'removed' where id = r.id;
    perform _notify(r.user_id, 'event_update', 'Přihláška zrušena organizátorem', e.title, null, e.id, e.club_id);
    perform _promote_waitlist(e.id);
  elsif p_action = 'promote' then
    update event_registrations set status = 'registered' where id = r.id;
    update events set capacity = greatest(capacity, _event_used(e.id)) where id = e.id;
    perform _notify(r.user_id, 'event_update', 'Jste přihlášeni', e.title, null, e.id, e.club_id);
  else
    perform _err('invalid_action', 'Neznámá akce.');
  end if;
  return jsonb_build_object('status', 'ok');
end $$;

create or replace function public.update_event(p_event_id uuid, p_starts_at timestamptz default null,
  p_capacity int default null, p_venue_id uuid default null, p_description text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.events; r record;
begin
  select * into e from events where id = p_event_id for update;
  if not found then perform _err('not_found', 'Akce neexistuje.'); end if;
  perform _require_organizer(e.club_id);
  if p_capacity is not null and p_capacity < _event_used(e.id) then
    perform _err('invalid_event', 'Kapacita nemůže být menší než počet přihlášených.');
  end if;
  update events set starts_at = coalesce(p_starts_at, starts_at), capacity = coalesce(p_capacity, capacity),
    venue_id = coalesce(p_venue_id, venue_id), description = coalesce(p_description, description)
  where id = e.id;
  if p_capacity is not null and p_capacity > e.capacity then perform _promote_waitlist(e.id); end if;
  if p_starts_at is not null and p_starts_at <> e.starts_at then
    -- shift generated rounds as well
    update matches set starts_at = starts_at + (p_starts_at - e.starts_at), updated_at = now()
    where event_id = e.id and status in ('open', 'full');
    for r in select user_id as uid from event_registrations where event_id = e.id and status in ('registered', 'waitlisted')
             union select partner_id from event_registrations where event_id = e.id and status in ('registered', 'waitlisted') and partner_id is not null loop
      perform _notify(r.uid, 'time_change', 'Změna času akce', e.title || ': ' || _fmt_when(p_starts_at), null, e.id, e.club_id);
    end loop;
  end if;
  return jsonb_build_object('status', 'updated');
end $$;

-- Create one event match with fixed seats.
create or replace function public._event_match(e public.events, p_round int, p_court int,
  a1 uuid, a2 uuid, b1 uuid, b2 uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  insert into matches (created_by, format, visibility, status, capacity, venue_id, court_label, starts_at,
                       duration_min, rated, best_of, target_points, win_by, club_id, event_id, round_no, is_demo)
  values (e.organizer_id, 'doubles', 'private', 'full', 4, e.venue_id, 'Kurt ' || p_court,
          e.starts_at + make_interval(mins => (p_round - 1) * e.round_minutes), e.round_minutes,
          e.rated, 1, e.target_points, 2, e.club_id, e.id, p_round, e.is_demo)
  returning id into mid;
  insert into match_players (match_id, player_id, team, slot)
  values (mid, a1, 1, 1), (mid, a2, 1, 2), (mid, b1, 2, 1), (mid, b2, 2, 2);
  return mid;
end $$;

-- Rotating partners: pick pairs for one round. Tries several deterministic
-- shuffles, greedily pairs each player with the least-repeated partner and
-- keeps the arrangement with the fewest repeated partnerships.
-- Returns a flat array [p1a, p1b, p2a, p2b, ...]; consecutive pairs face each other.
create or replace function public._rotation_pairs(p_active uuid[], p_pc jsonb, p_round int)
returns uuid[] language plpgsql immutable as $$
declare
  n int := array_length(p_active, 1);
  attempt int; i int; k int; best_k int; sc int; best_sc int; cost int;
  ord uuid[]; used boolean[]; cur uuid[]; best uuid[]; best_cost int;
  key text;
begin
  for attempt in 0 .. 60 loop
    if attempt = 0 then ord := p_active;
    else ord := array(select x from unnest(p_active) x order by md5(attempt::text || ':' || p_round::text || ':' || x::text));
    end if;
    used := array_fill(false, array[n]);
    cur := array[]::uuid[];
    cost := 0;
    for i in 1 .. n loop
      continue when used[i];
      used[i] := true;
      best_k := null; best_sc := null;
      for k in 1 .. n loop
        continue when used[k];
        key := least(ord[i]::text, ord[k]::text) || '|' || greatest(ord[i]::text, ord[k]::text);
        sc := coalesce((p_pc ->> key)::int, 0);
        if best_sc is null or sc < best_sc then best_sc := sc; best_k := k; end if;
      end loop;
      used[best_k] := true;
      cur := cur || ord[i] || ord[best_k];
      cost := cost + best_sc;
    end loop;
    if best is null or cost < best_cost then best := cur; best_cost := cost; end if;
    exit when best_cost = 0;
  end loop;
  return best;
end $$;

create or replace function public.start_event(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e public.events;
  teams uuid[][];                 -- fixed pairs: [[p1,p2], ...]
  t_ids uuid[];                   -- registration ids, index = team no.
  n int; rounds int; r int; i int; k int; court int;
  rot int[]; ta int; tb int;
  players uuid[];
  active uuid[];
  sit int; np int;
  pc jsonb := '{}'::jsonb;        -- partner counts "a|b" -> n
  oc jsonb := '{}'::jsonb;        -- opponent counts
  pairs uuid[][];
  flat uuid[];
  a uuid; b uuid;
  created int := 0;
  rg record;
begin
  select * into e from events where id = p_event_id for update;
  if not found then perform _err('not_found', 'Akce neexistuje.'); end if;
  perform _require_organizer(e.club_id);
  if e.kind <> 'tournament' then perform _err('invalid_event', 'Rozpis se generuje jen pro turnaje.'); end if;
  if e.status <> 'registration' then perform _err('already_started', 'Turnaj už byl spuštěn.'); end if;

  if e.tournament_format = 'fixed_pairs' then
    select array_agg(array[user_id, partner_id] order by created_at), array_agg(id order by created_at)
      into teams, t_ids
    from event_registrations where event_id = e.id and status = 'registered' and partner_id is not null;
    n := coalesce(array_length(t_ids, 1), 0);
    if n < 2 then perform _err('not_enough_players', 'Na turnaj jsou potřeba alespoň dvě dvojice.'); end if;
    -- circle method round robin; index n+1 = bye when odd
    np := n + (n % 2);
    rot := array(select generate_series(1, np));
    for r in 1 .. np - 1 loop
      court := 0;
      for i in 1 .. np / 2 loop
        ta := rot[i]; tb := rot[np + 1 - i];
        continue when ta > n or tb > n;
        court := court + 1;
        perform _event_match(e, r, ((court - 1) % e.courts) + 1,
          teams[ta][1], teams[ta][2], teams[tb][1], teams[tb][2]);
        created := created + 1;
      end loop;
      -- rotate all but the first element
      rot := array[rot[1]] || array[rot[np]] || rot[2:np - 1];
    end loop;
  else
    select array_agg(r2.user_id order by pr.rating desc, r2.created_at) into players
    from event_registrations r2 join player_ratings pr on pr.player_id = r2.user_id and pr.format = 'doubles'
    where r2.event_id = e.id and r2.status = 'registered';
    n := coalesce(array_length(players, 1), 0);
    if n < 4 then perform _err('not_enough_players', 'Na rotaci spoluhráčů jsou potřeba alespoň 4 hráči.'); end if;
    rounds := coalesce(e.rounds, least(n - 1, 7));
    sit := n % 4;
    for r in 1 .. rounds loop
      -- rotate who sits out
      active := array(select players[((j - 1 + (r - 1) * sit) % n) + 1] from generate_series(1, n) j);
      active := active[1:n - sit];
      -- partner selection minimising repeated partnerships (see _rotation_pairs)
      flat := _rotation_pairs(active, pc, r);
      pairs := array[]::uuid[][];
      i := 1;
      while i < array_length(flat, 1) loop
        pairs := pairs || array[array[flat[i], flat[i + 1]]];
        a := least(flat[i]::text, flat[i + 1]::text)::uuid; b := greatest(flat[i]::text, flat[i + 1]::text)::uuid;
        pc := jsonb_set(pc, array[a::text || '|' || b::text], to_jsonb(coalesce((pc ->> (a::text || '|' || b::text))::int, 0) + 1));
        i := i + 2;
      end loop;
      court := 0;
      i := 1;
      while i < array_length(pairs, 1) loop
        court := court + 1;
        perform _event_match(e, r, ((court - 1) % e.courts) + 1, pairs[i][1], pairs[i][2], pairs[i + 1][1], pairs[i + 1][2]);
        created := created + 1;
        i := i + 2;
      end loop;
    end loop;
  end if;

  update events set status = 'in_progress' where id = e.id;
  for rg in select user_id as uid from event_registrations where event_id = e.id and status = 'registered'
            union select partner_id from event_registrations where event_id = e.id and status = 'registered' and partner_id is not null loop
    perform _notify(rg.uid, 'event_update', 'Turnaj začíná – rozpis je hotový', e.title, null, e.id, e.club_id);
  end loop;
  return jsonb_build_object('matches', created);
end $$;

create or replace function public.finish_event(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.events;
begin
  select * into e from events where id = p_event_id for update;
  perform _require_organizer(e.club_id);
  update events set status = 'completed' where id = e.id;
  return jsonb_build_object('status', 'completed');
end $$;

create or replace function public.cancel_event(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.events; r record;
begin
  select * into e from events where id = p_event_id for update;
  perform _require_organizer(e.club_id);
  update events set status = 'cancelled' where id = e.id;
  update matches set status = 'cancelled' where event_id = e.id and status in ('open', 'full');
  for r in select user_id from event_registrations where event_id = e.id and status in ('registered', 'waitlisted') loop
    perform _notify(r.user_id, 'event_update', 'Akce zrušena', e.title, null, e.id, e.club_id);
  end loop;
  return jsonb_build_object('status', 'cancelled');
end $$;

create or replace function public.get_event(p_event_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v uuid := _uid(); e public.events;
begin
  select * into e from events where id = p_event_id;
  if not found then perform _err('not_found', 'Akce neexistuje.'); end if;
  return to_jsonb(e) || jsonb_build_object(
    'club', (select jsonb_build_object('id', c.id, 'name', c.name, 'is_open', c.is_open) from clubs c where c.id = e.club_id),
    'venue', (select jsonb_build_object('id', ve.id, 'name', ve.name, 'address', ve.address) from venues ve where ve.id = e.venue_id),
    'my_role', _club_role(e.club_id, v),
    'is_organizer', coalesce(_club_role(e.club_id, v)::text, '') in ('owner', 'organizer'),
    'used', _event_used(e.id),
    'my_registration', (select jsonb_build_object('id', r.id, 'status', r.status, 'partner_id', r.partner_id)
                        from event_registrations r where r.event_id = e.id and (r.user_id = v or r.partner_id = v)
                          and r.status in ('registered', 'waitlisted') limit 1),
    'registrations', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'status', r.status, 'created_at', r.created_at,
        'player', _player_json(r.user_id, 'doubles'),
        'partner', case when r.partner_id is not null then _player_json(r.partner_id, 'doubles') end)
        order by r.status, r.created_at)
      from event_registrations r where r.event_id = e.id and r.status in ('registered', 'waitlisted')), '[]'::jsonb),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('round', rn, 'matches', ms) order by rn) from (
        select m.round_no as rn, jsonb_agg(_match_card(m) order by m.court_label) as ms
        from matches m where m.event_id = e.id group by m.round_no) t), '[]'::jsonb),
    'standings', event_standings(e.id));
end $$;

create or replace function public.event_standings(p_event_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with res as (
    select m.id, mp.player_id, mp.team, r.winner_team,
      (select sum(case when mp.team = 1 then (g->>0)::int else (g->>1)::int end) from jsonb_array_elements(r.games) g) as pf,
      (select sum(case when mp.team = 1 then (g->>1)::int else (g->>0)::int end) from jsonb_array_elements(r.games) g) as pa
    from matches m
    join match_results r on r.match_id = m.id and r.status = 'confirmed'
    join match_players mp on mp.match_id = m.id
    where m.event_id = p_event_id
  ),
  ev as (select * from events where id = p_event_id),
  units as (
    -- fixed pairs: one unit per registered team; rotating: one unit per player
    select r.id as unit_id, array[r.user_id, r.partner_id] as members
    from event_registrations r, ev
    where r.event_id = ev.id and r.status = 'registered' and ev.tournament_format = 'fixed_pairs'
    union all
    select r.id, array[r.user_id]
    from event_registrations r, ev
    where r.event_id = ev.id and r.status = 'registered' and coalesce(ev.tournament_format::text, '') <> 'fixed_pairs'
  ),
  agg as (
    select u.unit_id, u.members,
      count(distinct res.id) as played,
      count(distinct res.id) filter (where res.team = res.winner_team) as wins,
      coalesce(sum(res.pf), 0) as pf,
      coalesce(sum(res.pa), 0) as pa
    from units u
    left join res on res.player_id = u.members[1]
    group by u.unit_id, u.members
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'unit_id', unit_id,
      'names', (select jsonb_agg(p.display_name order by array_position(agg.members, p.id)) from profiles p where p.id = any (agg.members)),
      'played', played, 'wins', wins, 'losses', played - wins, 'points_for', pf, 'points_against', pa,
      'diff', pf - pa) order by wins desc, (pf - pa) desc, pf desc), '[]'::jsonb)
  from agg
$$;
