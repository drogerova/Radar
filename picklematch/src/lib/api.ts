import { supabase } from './supabase';

export type Format = 'singles' | 'doubles';

export type PlayerRef = {
  id: string;
  display_name: string;
  avatar_color: string;
  city?: string;
  is_demo?: boolean;
  rating: number;
  rd?: number;
  confidence: number;
  matches_played?: number;
  team?: 1 | 2;
  slot?: number;
  role?: string;
};

export type Venue = {
  id: string;
  name: string;
  city: string;
  district: string | null;
  address: string;
  lat: number;
  lng: number;
  courts_count: number;
  indoor: boolean;
  surface: string | null;
  description: string | null;
  amenities: string[];
  booking_url: string | null;
  website: string | null;
  phone: string | null;
  price_hint: string | null;
  is_demo: boolean;
  distance_km?: number | null;
  open_matches?: number;
  upcoming_matches?: { id: string; starts_at: string; format: Format; free_slots: number; min_level: number | null; max_level: number | null }[];
  clubs?: { id: string; name: string }[];
};

export type MatchCard = {
  id: string;
  format: Format;
  visibility: 'public' | 'private';
  status: 'open' | 'full' | 'completed' | 'cancelled';
  starts_at: string;
  duration_min: number;
  capacity: number;
  min_level: number | null;
  max_level: number | null;
  rated: boolean;
  court_label: string | null;
  event_id: string | null;
  round_no: number | null;
  is_demo: boolean;
  venue: { id: string; name: string; district: string | null; lat: number; lng: number; indoor: boolean } | null;
  players: PlayerRef[];
  free_slots: number;
  avg_rating: number | null;
  result: { id: string; status: ResultStatus; games: number[][]; winner_team: 1 | 2; submitted_team: 1 | 2 } | null;
  distance_km?: number | null;
  joined?: boolean;
  needs_my_confirmation?: boolean;
  invitation_id?: string;
  inviter?: string;
};

export type ResultStatus = 'pending' | 'confirmed' | 'disputed' | 'superseded' | 'rejected';

export type RatingChange = {
  player_id: string;
  display_name: string;
  team: 1 | 2;
  won: boolean;
  rating_before: number;
  rating_after: number;
  delta: number;
  expected: number;
  performance: number;
  confidence_after: number;
};

export type MatchDetail = MatchCard & {
  created_by: string;
  notes: string | null;
  best_of: 1 | 3;
  target_points: 11 | 15 | 21;
  win_by: 1 | 2;
  share_code: string | null;
  club: { id: string; name: string } | null;
  event: { id: string; title: string } | null;
  venue_full: Venue | null;
  me: {
    id: string;
    team: 1 | 2 | null;
    is_creator: boolean;
    invitation_id: string | null;
    can_join: boolean;
    can_leave: boolean;
    can_submit: boolean;
    can_confirm: boolean;
    can_dispute: boolean;
  };
  active_result: null | {
    id: string; version: number; games: number[][]; winner_team: 1 | 2; status: ResultStatus;
    submitted_team: 1 | 2; submitted_by: string; is_correction: boolean; dispute_reason: string | null; created_at: string;
  };
  confirmed_result: null | {
    id: string; version: number; games: number[][]; winner_team: 1 | 2; confirmed_at: string;
    submitted_by: string; confirmed_by: string;
  };
  rating_changes: RatingChange[];
  audit: { action: string; at: string; actor: string | null; details: any }[] | null;
  invitations: { id: string; invitee: string; status: string }[] | null;
};

export type RatingSummary = {
  rating: number; rd: number; confidence: number; matches_played: number; wins: number; losses: number;
  initial_rating?: number; last_match_at?: string | null;
};

export type MyProfile = {
  id: string; display_name: string; city: string; self_level: number; bio: string | null;
  avatar_color: string; is_demo: boolean; onboarded: boolean; home_lat: number | null; home_lng: number | null;
  ratings: Record<Format, RatingSummary>;
  unread_notifications: number;
};

export type HistoryItem = {
  match_id: string; format: Format; played_at: string; won: boolean; rating_before: number; rating_after: number;
  delta: number; games: number[][]; team: 1 | 2; partners: string[] | null; opponents: string[] | null;
};

export type PlayerDetail = {
  profile: { id: string; display_name: string; city: string; bio: string | null; self_level: number; avatar_color: string; is_demo: boolean; created_at: string };
  ratings: Record<Format, RatingSummary>;
  history: HistoryItem[];
  clubs: { id: string; name: string; role: string }[];
};

export type PlayerSearchItem = {
  id: string; display_name: string; city: string; avatar_color: string; is_demo: boolean; self_level: number;
  doubles: { rating: number; confidence: number; matches_played: number };
  singles: { rating: number; confidence: number; matches_played: number };
};

export type Message = { id: number; body: string; created_at: string; author_id: string; author: string; avatar_color: string };

export type Notification = {
  id: number; type: string; title: string; body: string | null; match_id: string | null; event_id: string | null;
  club_id: string | null; read_at: string | null; created_at: string;
};

export type ClubListItem = {
  id: string; name: string; city: string; description: string | null; accent_color: string; is_open: boolean;
  is_demo: boolean; venue: string | null; members: number; my_role: string | null;
  next_event: { id: string; title: string; starts_at: string } | null;
};

export type EventKind = 'open_play' | 'tournament';
export type TournamentFormat = 'fixed_pairs' | 'rotating_partners';

export type ClubDetail = {
  id: string; name: string; city: string; description: string | null; accent_color: string; is_open: boolean; is_demo: boolean;
  my_role: 'owner' | 'organizer' | 'member' | null;
  venue: { id: string; name: string; address: string } | null;
  member_count: number;
  members: PlayerRef[];
  posts: { id: number; body: string; created_at: string; pinned: boolean; author: string; author_id: string; avatar_color: string }[];
  events: { id: string; title: string; kind: EventKind; tournament_format: TournamentFormat | null; starts_at: string; capacity: number; status: string; registered: number; venue: string | null }[];
  leaderboard: { player_id: string; display_name: string; avatar_color: string; rating: number; confidence: number; matches_played: number; wins: number; losses: number }[];
};

export type EventDetail = {
  id: string; club_id: string; title: string; description: string | null; kind: EventKind; tournament_format: TournamentFormat | null;
  starts_at: string; capacity: number; courts: number; round_minutes: number; rated: boolean; target_points: number;
  rounds: { round: number; matches: MatchCard[] }[]; status: 'registration' | 'in_progress' | 'completed' | 'cancelled';
  is_demo: boolean; min_level: number | null; max_level: number | null;
  club: { id: string; name: string; is_open: boolean };
  venue: { id: string; name: string; address: string } | null;
  my_role: string | null; is_organizer: boolean; used: number;
  my_registration: { id: string; status: string; partner_id: string | null } | null;
  registrations: { id: string; status: 'registered' | 'waitlisted'; created_at: string; player: PlayerRef; partner: PlayerRef | null }[];
  standings: { unit_id: string; names: string[]; played: number; wins: number; losses: number; points_for: number; points_against: number; diff: number }[];
};

export class ApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new ApiError(error.message || 'Něco se nepovedlo.', (error as any).hint ?? error.code);
  return data as T;
}

export const api = {
  // players
  myProfile: () => call<MyProfile>('get_my_profile'),
  updateProfile: (p: { display_name: string; city: string; self_level: number; bio?: string | null; avatar_color?: string; home_lat?: number | null; home_lng?: number | null }) =>
    call<MyProfile>('update_profile', {
      p_display_name: p.display_name, p_city: p.city, p_self_level: p.self_level, p_bio: p.bio ?? null,
      p_avatar_color: p.avatar_color ?? null, p_home_lat: p.home_lat ?? null, p_home_lng: p.home_lng ?? null,
    }),
  searchPlayers: (q: { query?: string; city?: string; min?: number; max?: number }) =>
    call<PlayerSearchItem[]>('search_players', {
      p_query: q.query || null, p_city: q.city || null, p_min_level: q.min ?? null, p_max_level: q.max ?? null,
    }),
  player: (id: string) => call<PlayerDetail>('get_player', { p_player_id: id }),

  // venues
  venues: (q: { city?: string; query?: string; lat?: number; lng?: number } = {}) =>
    call<Venue[]>('list_venues', { p_city: q.city || null, p_query: q.query || null, p_lat: q.lat ?? null, p_lng: q.lng ?? null }),
  venue: (id: string) => call<Venue>('get_venue', { p_venue_id: id }),

  // matches
  openMatches: (f: {
    city?: string | null; venueId?: string | null; from?: string | null; to?: string | null; min?: number | null; max?: number | null;
    format?: Format | null; lat?: number | null; lng?: number | null; radiusKm?: number | null; fitsMe?: boolean;
  }) =>
    call<MatchCard[]>('list_open_matches', {
      p_city: f.city ?? null, p_venue_id: f.venueId ?? null, p_from: f.from ?? null, p_to: f.to ?? null,
      p_min_level: f.min ?? null, p_max_level: f.max ?? null, p_format: f.format ?? null,
      p_lat: f.lat ?? null, p_lng: f.lng ?? null, p_radius_km: f.radiusKm ?? null, p_fits_me: f.fitsMe ?? false,
    }),
  myMatches: () => call<{ upcoming: MatchCard[]; needs_result: MatchCard[]; past: MatchCard[]; invitations: MatchCard[] }>('list_my_matches'),
  match: (id: string | null, shareCode?: string) => call<MatchDetail>('get_match', { p_match_id: id, p_share_code: shareCode ?? null }),
  createMatch: (m: {
    format: Format; visibility: 'public' | 'private'; venueId: string; startsAt: string; courtLabel?: string; durationMin?: number;
    min?: number | null; max?: number | null; rated: boolean; bestOf: 1 | 3; target: 11 | 15 | 21; winBy: 1 | 2; notes?: string; inviteIds?: string[];
  }) =>
    call<{ id: string; share_code: string }>('create_match', {
      p_format: m.format, p_visibility: m.visibility, p_venue_id: m.venueId, p_starts_at: m.startsAt,
      p_court_label: m.courtLabel || null, p_duration_min: m.durationMin ?? 90, p_min_level: m.min ?? null, p_max_level: m.max ?? null,
      p_rated: m.rated, p_best_of: m.bestOf, p_target_points: m.target, p_win_by: m.winBy, p_notes: m.notes || null,
      p_invite_ids: m.inviteIds ?? [],
    }),
  joinMatch: (id: string, team?: 1 | 2, shareCode?: string) =>
    call<{ status: string; team: number; slot: number }>('join_match', { p_match_id: id, p_team: team ?? null, p_share_code: shareCode ?? null }),
  leaveMatch: (id: string) => call('leave_match', { p_match_id: id }),
  cancelMatch: (id: string) => call('cancel_match', { p_match_id: id }),
  updateMatch: (id: string, p: { startsAt?: string; venueId?: string; courtLabel?: string }) =>
    call('update_match', { p_match_id: id, p_starts_at: p.startsAt ?? null, p_venue_id: p.venueId ?? null, p_court_label: p.courtLabel ?? null }),
  invite: (id: string, playerIds: string[]) => call<{ invited: number }>('invite_players', { p_match_id: id, p_player_ids: playerIds }),
  respondInvitation: (invitationId: string, accept: boolean) => call('respond_invitation', { p_invitation_id: invitationId, p_accept: accept }),

  // chat
  messages: (matchId: string, afterId = 0) => call<Message[]>('list_match_messages', { p_match_id: matchId, p_after_id: afterId }),
  sendMessage: (matchId: string, body: string) => call('send_match_message', { p_match_id: matchId, p_body: body }),

  // results
  submitResult: (matchId: string, games: number[][]) =>
    call<{ id: string; version: number; winner_team: number; status: string; is_correction: boolean }>('submit_result', { p_match_id: matchId, p_games: games }),
  confirmResult: (resultId: string) =>
    call<{ status: string; already: boolean; rating_applied: boolean }>('confirm_result', { p_result_id: resultId }),
  disputeResult: (resultId: string, reason?: string) => call('dispute_result', { p_result_id: resultId, p_reason: reason ?? null }),

  // notifications
  notifications: () => call<Notification[]>('list_notifications', { p_limit: 100 }),
  markRead: (ids?: number[]) => call('mark_notifications_read', { p_ids: ids ?? null }),

  // community
  clubs: (q: { city?: string; query?: string } = {}) => call<ClubListItem[]>('list_clubs', { p_city: q.city || null, p_query: q.query || null }),
  club: (id: string) => call<ClubDetail>('get_club', { p_club_id: id }),
  createClub: (p: { name: string; city: string; description?: string; venueId?: string | null; isOpen: boolean }) =>
    call<{ id: string }>('create_club', { p_name: p.name, p_city: p.city, p_description: p.description ?? null, p_home_venue_id: p.venueId ?? null, p_is_open: p.isOpen }),
  joinClub: (id: string) => call('join_club', { p_club_id: id }),
  leaveClub: (id: string) => call('leave_club', { p_club_id: id }),
  post: (clubId: string, body: string) => call('create_club_post', { p_club_id: clubId, p_body: body }),
  setRole: (clubId: string, userId: string, role: 'organizer' | 'member') => call('set_member_role', { p_club_id: clubId, p_user_id: userId, p_role: role }),
  createEvent: (p: {
    clubId: string; kind: EventKind; title: string; startsAt: string; capacity: number; format?: TournamentFormat | null;
    description?: string; venueId?: string | null; courts: number; roundMinutes: number; rated: boolean; target: number; rounds?: number | null;
  }) =>
    call<{ id: string }>('create_event', {
      p_club_id: p.clubId, p_kind: p.kind, p_title: p.title, p_starts_at: p.startsAt, p_capacity: p.capacity,
      p_tournament_format: p.kind === 'tournament' ? p.format : null, p_description: p.description ?? null,
      p_venue_id: p.venueId ?? null, p_courts: p.courts, p_round_minutes: p.roundMinutes, p_rated: p.rated,
      p_target_points: p.target, p_rounds: p.rounds ?? null,
    }),
  event: (id: string) => call<EventDetail>('get_event', { p_event_id: id }),
  registerEvent: (id: string, partnerId?: string | null) => call<{ status: string }>('register_event', { p_event_id: id, p_partner_id: partnerId ?? null }),
  withdrawEvent: (id: string) => call('withdraw_event', { p_event_id: id }),
  manageRegistration: (registrationId: string, action: 'remove' | 'promote') =>
    call('manage_registration', { p_registration_id: registrationId, p_action: action }),
  updateEvent: (id: string, p: { startsAt?: string; capacity?: number }) =>
    call('update_event', { p_event_id: id, p_starts_at: p.startsAt ?? null, p_capacity: p.capacity ?? null }),
  startEvent: (id: string) => call<{ matches: number }>('start_event', { p_event_id: id }),
  finishEvent: (id: string) => call('finish_event', { p_event_id: id }),
  cancelEvent: (id: string) => call('cancel_event', { p_event_id: id }),
};
