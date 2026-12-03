-- ============================================================================
-- PickleMatch DEMO DATA for Praha.
-- Everything here is fictional and flagged (is_demo = true, "(demo)" in names
-- of venues/clubs). Venue names, addresses and booking links are illustrative,
-- not real businesses. Demo login password for all accounts: demo1234
-- ============================================================================

-- --- demo users --------------------------------------------------------------
create or replace function pg_temp.demo_user(p_id uuid, p_email text, p_name text, p_level numeric, p_color text, p_bio text)
returns void language plpgsql as $$
declare
  meta jsonb := jsonb_build_object('display_name', p_name, 'city', 'Praha', 'self_level', p_level, 'is_demo', true);
begin
  if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'instance_id') then
    -- real Supabase (GoTrue) schema
    execute $q$
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2,
        extensions.crypt('demo1234', extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', $3, now(), now(), '', '', '', '')
    $q$ using p_id, p_email, meta;
    execute $q$
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), $1, $1::text, jsonb_build_object('sub', $1::text, 'email', $2, 'email_verified', true),
              'email', now(), now(), now())
    $q$ using p_id, p_email;
  else
    -- local dev shim
    insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
    values (p_id, p_email, extensions.crypt('demo1234', extensions.gen_salt('bf')), meta);
  end if;
  update public.profiles set avatar_color = p_color, bio = p_bio, onboarded = true where id = p_id;
end $$;

select pg_temp.demo_user('a0000000-0000-4000-8000-000000000001', 'anna@demo.picklematch.app',   'Anna Nováková',   3.40, '#E4572E', 'Hraju hlavně čtyřhru na Letné. Hledám parťáky na večery.');
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000002', 'tomas@demo.picklematch.app',  'Tomáš Dvořák',    3.60, '#17BEBB', 'Bývalý tenista, teď pickleball 3× týdně.');
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000003', 'petra@demo.picklematch.app',  'Petra Svobodová', 3.20, '#7B2D8E', 'Začala jsem loni, baví mě dinky.');
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000004', 'jakub@demo.picklematch.app',  'Jakub Černý',     3.80, '#2E86AB', 'Organizuju středeční open play v Karlíně.');
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000005', 'lucie@demo.picklematch.app',  'Lucie Malá',      3.00, '#F18F01', null);
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000006', 'martin@demo.picklematch.app', 'Martin Král',     4.10, '#3D5A80', 'Turnajový hráč, rád pomůžu začátečníkům.');
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000007', 'eva@demo.picklematch.app',    'Eva Benešová',    3.50, '#C73E1D', null);
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000008', 'ondrej@demo.picklematch.app', 'Ondřej Veselý',   2.80, '#6A994E', 'Nováček, hledám pohodové zápasy.');
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000009', 'klara@demo.picklematch.app',  'Klára Horáková',  3.90, '#BC4B51', null);
select pg_temp.demo_user('a0000000-0000-4000-8000-00000000000a', 'filip@demo.picklematch.app',  'Filip Marek',     3.30, '#5B8E7D', null);

-- --- venues (fictional, demo) --------------------------------------------------
insert into public.venues (id, name, city, district, address, lat, lng, courts_count, indoor, surface, description, amenities, booking_url, website, phone, price_hint, is_demo) values
('b0000000-0000-4000-8000-000000000001', 'Letenská pláň – kurty (demo)', 'Praha', 'Praha 7 – Letná', 'Letenské sady (ilustrační adresa)', 50.0991, 14.4189, 4, false, 'Asfalt s nástřikem', 'Venkovní kurty s výhledem na město, večer osvětlené.', '{osvětlení,šatny,parkování}', 'https://example.com/demo/letna-rezervace', null, null, '250 Kč / hod', true),
('b0000000-0000-4000-8000-000000000002', 'Holešovická hala Dink (demo)', 'Praha', 'Praha 7 – Holešovice', 'Bubenská (ilustrační adresa)', 50.1032, 14.4437, 6, true, 'Sportovní PVC', 'Krytá hala, ideální na zimní sezónu. Půjčovna pálek.', '{krytá hala,půjčovna,občerstvení,sprchy}', 'https://example.com/demo/holesovice-rezervace', 'https://example.com/demo/holesovice', '+420 000 000 002', '380 Kč / hod', true),
('b0000000-0000-4000-8000-000000000003', 'Smíchov Riverside (demo)', 'Praha', 'Praha 5 – Smíchov', 'Hořejší nábřeží (ilustrační adresa)', 50.0702, 14.4041, 3, false, 'Akrylát', 'Kurty u řeky, víkendové open play.', '{osvětlení,parkování}', null, null, null, 'zdarma', true),
('b0000000-0000-4000-8000-000000000004', 'Vinohradská tělocvična (demo)', 'Praha', 'Praha 2 – Vinohrady', 'Slezská (ilustrační adresa)', 50.0768, 14.4447, 2, true, 'Parkety', 'Školní tělocvična pronajímaná večer.', '{krytá hala,šatny}', 'https://example.com/demo/vinohrady-rezervace', null, null, '300 Kč / hod', true),
('b0000000-0000-4000-8000-000000000005', 'Karlín Pickle Club (demo)', 'Praha', 'Praha 8 – Karlín', 'Pobřežní (ilustrační adresa)', 50.0936, 14.4563, 4, true, 'Sportovní PVC', 'Klubová hala s ligou a středečním open play.', '{krytá hala,bar,sprchy,půjčovna}', 'https://example.com/demo/karlin-rezervace', 'https://example.com/demo/karlin', '+420 000 000 005', '420 Kč / hod', true),
('b0000000-0000-4000-8000-000000000006', 'Žižkov Parukářka (demo)', 'Praha', 'Praha 3 – Žižkov', 'Parukářka (ilustrační adresa)', 50.0858, 14.4655, 2, false, 'Asfalt', 'Veřejné kurty v parku, bez rezervace.', '{}', null, null, null, 'zdarma', true),
('b0000000-0000-4000-8000-000000000007', 'Strahov Sport (demo)', 'Praha', 'Praha 6 – Strahov', 'Vaníčkova (ilustrační adresa)', 50.0806, 14.3870, 3, false, 'Umělý povrch', 'Kurty u stadionu, klidné dopoledne.', '{parkování,šatny}', 'https://example.com/demo/strahov-rezervace', null, null, '200 Kč / hod', true),
('b0000000-0000-4000-8000-000000000008', 'Chodov Arena (demo)', 'Praha', 'Praha 4 – Chodov', 'Roztylská (ilustrační adresa)', 50.0318, 14.4905, 5, true, 'Sportovní PVC', 'Velká hala na jihu Prahy, turnaje každý měsíc.', '{krytá hala,parkování,občerstvení}', 'https://example.com/demo/chodov-rezervace', null, '+420 000 000 008', '350 Kč / hod', true);

-- --- rating history: past confirmed matches -----------------------------------
create or replace function pg_temp.demo_past(p_format match_format, p_venue int, p_days_ago int,
  t1 int[], t2 int[], p_games jsonb)
returns void language plpgsql as $$
declare
  mid uuid;
  rid uuid;
  w int;
  i int;
  pid uuid;
begin
  insert into public.matches (created_by, format, visibility, status, capacity, venue_id, starts_at, rated, is_demo)
  values (('a0000000-0000-4000-8000-00000000000' || to_hex(t1[1]))::uuid, p_format, 'public', 'completed',
          case when p_format = 'singles' then 2 else 4 end,
          ('b0000000-0000-4000-8000-00000000000' || p_venue)::uuid,
          (date_trunc('day', now() at time zone 'Europe/Prague') - make_interval(days => p_days_ago) + interval '18 hours') at time zone 'Europe/Prague',
          true, true)
  returning id into mid;
  for i in 1 .. array_length(t1, 1) loop
    insert into public.match_players (match_id, player_id, team, slot)
    values (mid, ('a0000000-0000-4000-8000-00000000000' || to_hex(t1[i]))::uuid, 1, i);
  end loop;
  for i in 1 .. array_length(t2, 1) loop
    insert into public.match_players (match_id, player_id, team, slot)
    values (mid, ('a0000000-0000-4000-8000-00000000000' || to_hex(t2[i]))::uuid, 2, i);
  end loop;
  w := public.validate_games(p_games, 1 + 2 * (jsonb_array_length(p_games) > 1)::int, 11, 2);
  insert into public.match_results (match_id, version, games, winner_team, submitted_by, submitted_team,
                                    status, confirmed_by, confirmed_at)
  values (mid, 1, p_games, w, ('a0000000-0000-4000-8000-00000000000' || to_hex(t1[1]))::uuid, 1, 'confirmed',
          ('a0000000-0000-4000-8000-00000000000' || to_hex(t2[1]))::uuid, now())
  returning id into rid;
  update public.matches set best_of = case when jsonb_array_length(p_games) > 1 then 3 else 1 end where id = mid;
  insert into public.result_audit (match_id, result_id, actor_id, action, details)
  values (mid, rid, null, 'confirmed', jsonb_build_object('seed', true, 'games', p_games));
  perform public._apply_result_rating(rid);
end $$;

-- players: 1 Anna, 2 Tomáš, 3 Petra, 4 Jakub, 5 Lucie, 6 Martin, 7 Eva, 8 Ondřej, 9 Klára, 10 Filip
select pg_temp.demo_past('doubles', 1, 60, '{6,5}', '{9,8}', '[[11,6]]');
select pg_temp.demo_past('doubles', 2, 56, '{7,10}', '{6,8}', '[[9,11]]');
select pg_temp.demo_past('doubles', 5, 52, '{9,7}', '{10,5}', '[[11,8]]');
select pg_temp.demo_past('doubles', 2, 47, '{6,8}', '{9,5}', '[[11,9],[8,11],[11,7]]');
select pg_temp.demo_past('singles', 7, 45, '{6}', '{10}', '[[11,5]]');
select pg_temp.demo_past('doubles', 5, 40, '{9,10}', '{7,6}', '[[7,11]]');
select pg_temp.demo_past('doubles', 1, 33, '{1,3}', '{5,8}', '[[11,7]]');
select pg_temp.demo_past('doubles', 2, 27, '{2,4}', '{6,7}', '[[9,11],[11,9],[9,11]]');
select pg_temp.demo_past('doubles', 5, 21, '{1,2}', '{9,10}', '[[11,9]]');
select pg_temp.demo_past('singles', 3, 18, '{4}', '{2}', '[[11,8]]');
select pg_temp.demo_past('doubles', 1, 14, '{3,4}', '{1,7}', '[[8,11]]');
select pg_temp.demo_past('doubles', 2, 10, '{4,1}', '{6,5}', '[[11,6]]');
select pg_temp.demo_past('doubles', 5, 7, '{2,3}', '{8,10}', '[[11,4]]');
select pg_temp.demo_past('singles', 7, 5, '{1}', '{3}', '[[11,9]]');
select pg_temp.demo_past('doubles', 1, 3, '{9,6}', '{4,2}', '[[11,13]]');

-- --- open matches in the coming days ----------------------------------------
-- local (Prague) wall-clock time p_day days from today at p_hour:00
create or replace function pg_temp.local_at(p_day int, p_hour int) returns timestamptz language sql as $$
  select (date_trunc('day', now() at time zone 'Europe/Prague') + make_interval(days => p_day, hours => p_hour))
         at time zone 'Europe/Prague'
$$;

create or replace function pg_temp.demo_open(p_creator int, p_format match_format, p_venue int, p_day int, p_hour int,
  p_min numeric, p_max numeric, p_others int[], p_visibility match_visibility default 'public',
  p_notes text default null, p_best_of int default 1, p_target int default 11)
returns uuid language plpgsql as $$
declare mid uuid; i int; t int; s int;
begin
  insert into public.matches (created_by, format, visibility, capacity, venue_id, court_label, starts_at,
    min_level, max_level, rated, best_of, target_points, notes, is_demo)
  values (('a0000000-0000-4000-8000-00000000000' || to_hex(p_creator))::uuid, p_format, p_visibility,
    case when p_format = 'singles' then 2 else 4 end, ('b0000000-0000-4000-8000-00000000000' || p_venue)::uuid,
    'Kurt ' || (1 + p_hour % 3), pg_temp.local_at(p_day, p_hour),
    p_min, p_max, true, p_best_of, p_target, p_notes, true)
  returning id into mid;
  insert into public.match_players (match_id, player_id, team, slot)
  values (mid, ('a0000000-0000-4000-8000-00000000000' || to_hex(p_creator))::uuid, 1, 1);
  for i in 1 .. coalesce(array_length(p_others, 1), 0) loop
    t := case when i % 2 = 1 then 2 else 1 end;
    s := case when i <= 2 then 1 else 2 end;
    if i = 1 then t := 2; s := 1; elsif i = 2 then t := 1; s := 2; else t := 2; s := 2; end if;
    insert into public.match_players (match_id, player_id, team, slot)
    values (mid, ('a0000000-0000-4000-8000-00000000000' || to_hex(p_others[i]))::uuid, t, s);
  end loop;
  perform public._refresh_match_status(mid);
  return mid;
end $$;

select pg_temp.demo_open(6, 'doubles', 2, 1, 18, 3.5, 4.5, '{9,7}', 'public', 'Rychlá hra, kdo dorazí dřív, rozcvička.');
select pg_temp.demo_open(5, 'doubles', 1, 1, 19, 2.5, 3.5, '{8}', 'public', 'Pohodová čtyřhra pro začátečníky.');
select pg_temp.demo_open(10, 'singles', 7, 2, 17, 3.0, 4.0, '{}', 'public', null, 3, 11);
select pg_temp.demo_open(9, 'doubles', 5, 2, 20, 3.0, 4.2, '{10,7}', 'public', 'Best of 3, hrajeme do 11.', 3, 11);
select pg_temp.demo_open(7, 'doubles', 3, 3, 10, null, null, '{}', 'public', 'Pro všechny úrovně.');
select pg_temp.demo_open(8, 'doubles', 8, 4, 18, 2.5, 3.5, '{5}', 'public');
select pg_temp.demo_open(6, 'doubles', 4, 5, 19, 3.8, 5.0, '{9}', 'private', 'Soukromý trénink – jen na pozvánku.');

-- --- clubs & community ----------------------------------------------------------
insert into public.clubs (id, name, city, description, home_venue_id, accent_color, is_open, created_by, is_demo) values
('c0000000-0000-4000-8000-000000000001', 'Karlínští dinkeři (demo)', 'Praha',
 'Komunita hráčů z Karlína a okolí. Každou středu open play, jednou měsíčně turnaj. Vítáme všechny úrovně.',
 'b0000000-0000-4000-8000-000000000005', '#2E86AB', true, 'a0000000-0000-4000-8000-000000000004', true),
('c0000000-0000-4000-8000-000000000002', 'Letná Pickleball Crew (demo)', 'Praha',
 'Venkovní hraní na Letné od jara do podzimu, v zimě se přesouváme do Holešovic.',
 'b0000000-0000-4000-8000-000000000001', '#E4572E', true, 'a0000000-0000-4000-8000-000000000006', true);

insert into public.club_members (club_id, user_id, role) values
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000004', 'owner'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'organizer'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'member'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'member'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000005', 'member'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000007', 'member'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000008', 'member'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-00000000000a', 'member'),
('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000006', 'owner'),
('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000009', 'organizer'),
('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'member'),
('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000005', 'member');

insert into public.club_posts (club_id, author_id, body, pinned, created_at) values
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000004',
 'Vítejte v klubu! Středeční open play začíná v 18:00, pálky se dají půjčit na baru.', true, now() - interval '20 days'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
 'Kdo má zájem o trénink kitchen line, ozvěte se v komentářích – domluvíme sobotu.', false, now() - interval '3 days'),
('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003',
 'Díky za včerejšek, bylo to super! Fotky nahraju večer.', false, now() - interval '1 day'),
('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000006',
 'Zimní sezóna: od prosince hrajeme v Holešovické hale, rezervace přes odkaz u kurtu.', true, now() - interval '5 days');

insert into public.events (id, club_id, organizer_id, kind, tournament_format, title, description, venue_id, starts_at,
  round_minutes, courts, capacity, rated, target_points, rounds, is_demo) values
('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000004',
 'open_play', null, 'Středeční open play', 'Přijďte si zahrát, střídáme se po hrách. Vhodné pro všechny úrovně.',
 'b0000000-0000-4000-8000-000000000005', (date_trunc('day', now() at time zone 'Europe/Prague') + interval '6 days 18 hours') at time zone 'Europe/Prague', 20, 4, 16, false, 11, null, true),
('e0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000004',
 'tournament', 'rotating_partners', 'Prosincový Americano', 'Každé kolo nový spoluhráč, body se sčítají jednotlivcům.',
 'b0000000-0000-4000-8000-000000000005', (date_trunc('day', now() at time zone 'Europe/Prague') + interval '10 days 10 hours') at time zone 'Europe/Prague', 20, 2, 12, true, 11, 5, true),
('e0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000006',
 'tournament', 'fixed_pairs', 'Turnaj dvojic Letná Cup', 'Každý s každým, hraje se do 11, výhra o 2 body.',
 'b0000000-0000-4000-8000-000000000002', (date_trunc('day', now() at time zone 'Europe/Prague') + interval '14 days 9 hours') at time zone 'Europe/Prague', 20, 3, 12, true, 11, null, true);

insert into public.event_registrations (event_id, user_id, partner_id, status) values
('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', null, 'registered'),
('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000005', null, 'registered'),
('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000007', null, 'registered'),
('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', null, 'registered'),
('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003', null, 'registered'),
('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000005', null, 'registered'),
('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000007', null, 'registered'),
('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000008', null, 'registered'),
('e0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000009', 'registered'),
('e0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000005', 'registered');

-- a couple of inbox items so the notification centre is not empty
insert into public.notifications (user_id, type, title, body, event_id, club_id) values
('a0000000-0000-4000-8000-000000000001', 'event_update', 'Nová akce: Prosincový Americano', 'Karlínští dinkeři (demo)',
 'e0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001');
