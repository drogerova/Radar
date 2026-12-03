-- PickleMatch: Row Level Security + grants.
-- Principle: clients may READ what they are allowed to see directly (RLS),
-- every WRITE goes through a SECURITY DEFINER RPC with explicit checks.
-- Only chat messages and club posts may also be inserted directly (RLS-guarded),
-- so Supabase Realtime/insert flows keep working.

alter table public.profiles enable row level security;
alter table public.player_ratings enable row level security;
alter table public.venues enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.match_invitations enable row level security;
alter table public.match_messages enable row level security;
alter table public.match_results enable row level security;
alter table public.result_audit enable row level security;
alter table public.rating_events enable row level security;
alter table public.rating_snapshots enable row level security;
alter table public.notifications enable row level security;
alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.club_posts enable row level security;
alter table public.events enable row level security;
alter table public.event_registrations enable row level security;

-- Wipe whatever the platform granted by default, then grant explicitly.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on all tables in schema public to authenticated;
grant select on public.venues to anon;
grant insert on public.match_messages, public.club_posts to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- profiles / ratings: visible to signed-in players
create policy profiles_read on public.profiles for select to authenticated using (true);
create policy ratings_read on public.player_ratings for select to authenticated using (true);
create policy venues_read on public.venues for select to anon, authenticated using (true);

-- matches & everything hanging off them follow match visibility
create policy matches_read on public.matches for select to authenticated using (public.can_view_match(id));
create policy match_players_read on public.match_players for select to authenticated using (public.can_view_match(match_id));
create policy match_results_read on public.match_results for select to authenticated using (public.can_view_match(match_id));
create policy rating_events_read on public.rating_events for select to authenticated using (public.can_view_match(match_id));
create policy result_audit_read on public.result_audit for select to authenticated
  using (public.is_match_participant(match_id, auth.uid()));
create policy invitations_read on public.match_invitations for select to authenticated
  using (invitee_id = auth.uid() or inviter_id = auth.uid() or public.is_match_participant(match_id, auth.uid()));

-- chat: only the players of the match
create policy messages_read on public.match_messages for select to authenticated
  using (public.is_match_participant(match_id, auth.uid()));
create policy messages_insert on public.match_messages for insert to authenticated
  with check (author_id = auth.uid() and public.is_match_participant(match_id, auth.uid()));

-- notifications: own only
create policy notifications_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_mark on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- community
create policy clubs_read on public.clubs for select to authenticated using (true);
create policy club_members_read on public.club_members for select to authenticated using (true);
create policy club_posts_read on public.club_posts for select to authenticated
  using (public.is_club_member(club_id) or exists (select 1 from public.clubs c where c.id = club_id and c.is_open));
create policy club_posts_insert on public.club_posts for insert to authenticated
  with check (author_id = auth.uid() and public.is_club_member(club_id));
create policy events_read on public.events for select to authenticated using (true);
create policy event_registrations_read on public.event_registrations for select to authenticated using (true);
-- rating_snapshots: no policy -> not readable by clients (internal audit)

-- Public API (callable by signed-in users)
grant execute on function
  public.get_my_profile(), public.update_profile(text, text, numeric, text, double precision, double precision, text),
  public.search_players(text, text, numeric, numeric, int), public.get_player(uuid),
  public.list_venues(text, text, double precision, double precision), public.get_venue(uuid),
  public.create_match(match_format, match_visibility, uuid, timestamptz, text, int, numeric, numeric, boolean, int, int, int, text, uuid[]),
  public.join_match(uuid, int, text), public.leave_match(uuid), public.update_match(uuid, timestamptz, uuid, text, text),
  public.cancel_match(uuid), public.invite_players(uuid, uuid[]), public.respond_invitation(uuid, boolean),
  public.list_open_matches(text, uuid, timestamptz, timestamptz, numeric, numeric, match_format, double precision, double precision, numeric, boolean),
  public.list_my_matches(), public.get_match(uuid, text),
  public.list_match_messages(uuid, bigint), public.send_match_message(uuid, text),
  public.submit_result(uuid, jsonb), public.confirm_result(uuid), public.dispute_result(uuid, text),
  public.list_notifications(int), public.mark_notifications_read(bigint[]),
  public.list_clubs(text, text), public.create_club(text, text, text, uuid, boolean), public.join_club(uuid),
  public.leave_club(uuid), public.set_member_role(uuid, uuid, club_role), public.create_club_post(uuid, text),
  public.get_club(uuid),
  public.create_event(uuid, event_kind, text, timestamptz, int, tournament_format, text, uuid, int, int, boolean, int, int, numeric, numeric),
  public.register_event(uuid, uuid), public.withdraw_event(uuid), public.manage_registration(uuid, text),
  public.update_event(uuid, timestamptz, int, uuid, text), public.start_event(uuid), public.finish_event(uuid),
  public.cancel_event(uuid), public.get_event(uuid), public.event_standings(uuid),
  public.validate_games(jsonb, int, int, int), public.pmr_confidence(numeric)
to authenticated;

-- Helpers used inside RLS policies must be executable by the querying role.
grant execute on function public.can_view_match(uuid), public.is_match_participant(uuid, uuid),
  public.is_club_member(uuid) to authenticated;
grant execute on function public.list_venues(text, text, double precision, double precision), public.get_venue(uuid) to anon;

-- Internal functions (_apply_result_rating, _recompute_ratings, _rate_match,
-- _notify, ...) stay non-executable for clients: only callable from inside
-- the SECURITY DEFINER API above.

-- Realtime: stream chat + notifications to subscribed clients (Supabase only).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.match_messages, public.notifications;
  end if;
end $$;

-- tiny pure helpers reachable from invoker functions granted above
grant execute on function public._err(text, text), public.pmr_const(text) to authenticated;
