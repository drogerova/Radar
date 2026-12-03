-- PickleMatch Rating (PMR) engine. See docs/RATING.md for the model.
-- This is PickleMatch's own rating. It is NOT DUPR and not affiliated with it.

alter table public.matches add column rating_seq bigint;          -- order in which matches entered the ledger
create sequence public.rating_seq;

alter table public.rating_events add column snapshot_id bigint references public.rating_snapshots (id);
-- exactly-once guarantee applies to the live ledger (archived rows keep history)
alter table public.rating_events drop constraint rating_events_result_id_player_id_key;
create unique index rating_events_live_once on public.rating_events (result_id, player_id) where snapshot_id is null;

-- ---------------------------------------------------------------------------
-- Error helper: Czech message for UI + stable machine code in HINT
-- ---------------------------------------------------------------------------
create or replace function public._err(p_code text, p_message text)
returns void language plpgsql as $$
begin
  raise exception '%', p_message using hint = p_code, errcode = 'P0001';
end $$;

-- ---------------------------------------------------------------------------
-- Score validation. games = [[t1,t2], ...]. Returns winning team (1|2).
-- Rules: best_of 1 -> exactly one game; best_of 3 -> stops as soon as a team
-- has 2 games. Winner reaches target. win_by=2: lead of 2, and a game that
-- went past the target must end exactly 2 apart (12:10, 15:13 ...).
-- win_by=1: first to target wins (11:10 valid, 12:10 invalid).
-- ---------------------------------------------------------------------------
create or replace function public.validate_games(p_games jsonb, p_best_of int, p_target int, p_win_by int)
returns int language plpgsql immutable as $$
declare
  n int;
  i int;
  a int; b int; hi int; lo int;
  w1 int := 0; w2 int := 0;
  need int := case when p_best_of = 3 then 2 else 1 end;
begin
  if p_games is null or jsonb_typeof(p_games) <> 'array' then
    perform _err('invalid_score', 'Výsledek musí obsahovat seznam her.');
  end if;
  n := jsonb_array_length(p_games);
  if n = 0 then perform _err('invalid_score', 'Zadejte alespoň jednu hru.'); end if;
  if n > p_best_of then
    perform _err('invalid_score', format('Zápas na %s hry nemůže mít %s her.', p_best_of, n));
  end if;
  for i in 0 .. n - 1 loop
    if w1 >= need or w2 >= need then
      perform _err('invalid_score', 'Zápas už byl rozhodnut, další hra je navíc.');
    end if;
    begin
      a := (p_games -> i ->> 0)::int;
      b := (p_games -> i ->> 1)::int;
    exception when others then
      perform _err('invalid_score', format('Hra %s má neplatné skóre.', i + 1));
    end;
    if a is null or b is null or a < 0 or b < 0 or a > 99 or b > 99 then
      perform _err('invalid_score', format('Hra %s má neplatné skóre.', i + 1));
    end if;
    hi := greatest(a, b); lo := least(a, b);
    if hi = lo then perform _err('invalid_score', format('Hra %s nemůže skončit remízou.', i + 1)); end if;
    if hi < p_target then
      perform _err('invalid_score', format('Hra %s: vítěz musí získat alespoň %s bodů.', i + 1, p_target));
    end if;
    if p_win_by = 2 then
      if hi - lo < 2 then
        perform _err('invalid_score', format('Hra %s: je potřeba vyhrát o dva body.', i + 1));
      end if;
      if hi > p_target and hi - lo <> 2 then
        perform _err('invalid_score', format('Hra %s: v prodloužení končí hra rozdílem přesně dvou bodů.', i + 1));
      end if;
    else
      if hi <> p_target then
        perform _err('invalid_score', format('Hra %s: hraje se do %s bodů.', i + 1, p_target));
      end if;
    end if;
    if a > b then w1 := w1 + 1; else w2 := w2 + 1; end if;
  end loop;
  if w1 < need and w2 < need then
    perform _err('invalid_score', 'Zápas ještě nemá vítěze – doplňte rozhodující hru.');
  end if;
  return case when w1 > w2 then 1 else 2 end;
end $$;

-- ---------------------------------------------------------------------------
-- Model constants (documented in docs/RATING.md)
-- ---------------------------------------------------------------------------
create or replace function public.pmr_const(p_name text) returns numeric
language sql immutable as $$
  select case p_name
    when 'rd_new' then 0.800        -- uncertainty of a brand-new player
    when 'rd_min' then 0.150        -- floor: rating never becomes "certain"
    when 'rd_decay' then 0.920      -- rd multiplier after each rated match
    when 'rd_drift' then 0.060      -- rd growth per 30 days of inactivity (in quadrature)
    when 'k_factor' then 0.500      -- step size = k_factor * rd
    when 'pts_slope' then 0.800     -- logistic slope for expected point share
    when 'win_slope' then 2.400     -- logistic slope for expected win probability
    when 'w_points' then 0.800      -- weight of point share in performance
    when 'w_win' then 0.200         -- weight of the win itself
    when 'rating_min' then 1.000
    when 'rating_max' then 8.000
  end
$$;

-- Effective uncertainty after inactivity.
create or replace function public.pmr_effective_rd(p_rd numeric, p_last timestamptz, p_at timestamptz)
returns numeric language sql immutable as $$
  select least(pmr_const('rd_new'),
    sqrt(p_rd ^ 2 + pmr_const('rd_drift') ^ 2 *
         greatest(0, extract(epoch from (p_at - coalesce(p_last, p_at))) / 86400.0 / 30.0)))
$$;

-- Confidence 0-100 % shown in UI.
create or replace function public.pmr_confidence(p_rd numeric) returns int
language sql immutable as $$
  select greatest(0, least(100, round(100 * (pmr_const('rd_new') - p_rd) / (pmr_const('rd_new') - pmr_const('rd_min')))))::int
$$;

-- ---------------------------------------------------------------------------
-- Core: rate one match against the CURRENT state of player_ratings.
-- Caller must hold the per-format advisory lock.
-- ---------------------------------------------------------------------------
create or replace function public._rate_match(p_match_id uuid, p_result_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m public.matches;
  r public.match_results;
  pts1 int := 0; pts2 int := 0;
  g jsonb;
  team1 numeric; team2 numeric;
  e_pts numeric; e_win numeric; expected1 numeric; perf1 numeric;
  weight numeric;
  p record;
  rd_eff numeric; k numeric; exp_i numeric; perf_i numeric; delta numeric; new_rating numeric; new_rd numeric;
begin
  select * into m from matches where id = p_match_id;
  select * into r from match_results where id = p_result_id;

  for g in select * from jsonb_array_elements(r.games) loop
    pts1 := pts1 + (g ->> 0)::int;
    pts2 := pts2 + (g ->> 1)::int;
  end loop;

  select avg(pr.rating) filter (where mp.team = 1), avg(pr.rating) filter (where mp.team = 2)
    into team1, team2
  from match_players mp
  join player_ratings pr on pr.player_id = mp.player_id and pr.format = m.format
  where mp.match_id = m.id;

  e_pts := 1 / (1 + exp(-pmr_const('pts_slope') * (team1 - team2)));
  e_win := 1 / (1 + exp(-pmr_const('win_slope') * (team1 - team2)));
  expected1 := pmr_const('w_points') * e_pts + pmr_const('w_win') * e_win;
  perf1 := pmr_const('w_points') * (pts1::numeric / greatest(1, pts1 + pts2))
         + pmr_const('w_win') * (case when r.winner_team = 1 then 1 else 0 end);
  -- more rallies = more evidence; ~20 points (one game to 11) = weight 1.0
  weight := least(1.5, greatest(0.7, sqrt((pts1 + pts2) / 20.0)));

  for p in
    select mp.player_id, mp.team, pr.rating, pr.rd, pr.last_match_at
    from match_players mp
    join player_ratings pr on pr.player_id = mp.player_id and pr.format = m.format
    where mp.match_id = m.id
    order by mp.team, mp.slot
    for update of pr
  loop
    rd_eff := pmr_effective_rd(p.rd, p.last_match_at, m.starts_at);
    k := pmr_const('k_factor') * rd_eff;
    exp_i := case when p.team = 1 then expected1 else 1 - expected1 end;
    perf_i := case when p.team = 1 then perf1 else 1 - perf1 end;
    delta := round(k * weight * (perf_i - exp_i), 3);
    new_rating := least(pmr_const('rating_max'), greatest(pmr_const('rating_min'), p.rating + delta));
    new_rd := greatest(pmr_const('rd_min'), rd_eff * pmr_const('rd_decay'));

    insert into rating_events (match_id, result_id, player_id, format, team, won,
      rating_before, rating_after, rd_before, rd_after, delta, expected, performance, played_at)
    values (m.id, r.id, p.player_id, m.format, p.team, p.team = r.winner_team,
      p.rating, new_rating, p.rd, new_rd, new_rating - p.rating, exp_i, perf_i, m.starts_at);

    update player_ratings set
      rating = new_rating,
      rd = new_rd,
      matches_played = matches_played + 1,
      wins = wins + (case when p.team = r.winner_team then 1 else 0 end),
      losses = losses + (case when p.team = r.winner_team then 0 else 1 end),
      last_match_at = greatest(coalesce(last_match_at, m.starts_at), m.starts_at),
      updated_at = now()
    where player_id = p.player_id and format = m.format;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Apply a freshly confirmed result. Idempotent: calling it twice (retries,
-- double taps, concurrent confirmations) changes ratings exactly once.
-- ---------------------------------------------------------------------------
create or replace function public._apply_result_rating(p_result_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  r public.match_results;
  m public.matches;
begin
  select * into r from match_results where id = p_result_id;
  select * into m from matches where id = r.match_id for update;
  if r.status <> 'confirmed' or not m.rated then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtext('pmr:' || m.format::text));
  if exists (select 1 from rating_events where result_id = r.id and snapshot_id is null) then
    return false;  -- already applied
  end if;
  if m.rating_seq is null then
    update matches set rating_seq = nextval('rating_seq') where id = m.id;
  end if;
  perform _rate_match(m.id, r.id);
  insert into result_audit (match_id, result_id, actor_id, action, details)
  values (m.id, r.id, null, 'rating_applied',
          jsonb_build_object('format', m.format,
            'changes', (select jsonb_agg(jsonb_build_object('player_id', player_id, 'delta', delta) order by team)
                        from rating_events where result_id = r.id and snapshot_id is null)));
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Full deterministic replay of one format. Used after a confirmed result was
-- corrected. The previous ledger is archived (rating_events.snapshot_id),
-- so every historical rating change stays auditable.
-- ---------------------------------------------------------------------------
create or replace function public._recompute_ratings(p_format match_format, p_reason text, p_result_id uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_snapshot bigint;
  rec record;
  v_players int;
begin
  perform pg_advisory_xact_lock(hashtext('pmr:' || p_format::text));

  select count(distinct player_id) into v_players
  from rating_events where format = p_format and snapshot_id is null;

  insert into rating_snapshots (reason, format, triggered_by_result, affected_players)
  values (p_reason, p_format, p_result_id, v_players)
  returning id into v_snapshot;

  update rating_events set snapshot_id = v_snapshot
  where format = p_format and snapshot_id is null;

  update player_ratings set
    rating = initial_rating, rd = pmr_const('rd_new'),
    matches_played = 0, wins = 0, losses = 0, last_match_at = null, updated_at = now()
  where format = p_format;

  for rec in
    select m.id as match_id, r.id as result_id
    from matches m
    join match_results r on r.match_id = m.id and r.status = 'confirmed'
    where m.format = p_format and m.rated and m.rating_seq is not null
    order by m.rating_seq
  loop
    perform _rate_match(rec.match_id, rec.result_id);
  end loop;
  return v_snapshot;
end $$;
