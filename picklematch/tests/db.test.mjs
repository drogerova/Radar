// Backend tests: run against a fresh PostgreSQL database built from the
// Supabase migrations. Every call goes through the same RPC path as the app
// (role switch + JWT claims), so RLS and auth.uid() are exercised for real.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, gateway, makeUser, rpcAs, sqlAs, hoursAgo, hoursAhead } from './helpers.mjs';

let pool, callRpc, rpc, venueId;

before(async () => {
  resetDb();
  const g = await gateway();
  pool = g.pool;
  callRpc = g.callRpc;
  rpc = rpcAs(callRpc);
  const { rows } = await pool.query(
    `insert into venues (name, city, address, lat, lng) values ('Test hala', 'Praha', 'Testovací 1', 50.08, 14.42) returning id`);
  venueId = rows[0].id;
});
after(async () => { await pool.end(); });

async function rejects(promise, hint) {
  await assert.rejects(promise, (e) => {
    assert.equal(e.hint, hint, `expected hint ${hint}, got ${e.hint}: ${e.message}`);
    return true;
  });
}

/** creates a doubles match with all 4 seats filled; returns { id, t1:[a,b], t2:[c,d] } */
async function fullDoubles(levels = [3.5, 3.5, 3.5, 3.5], opts = {}) {
  const [a, b, c, d] = await Promise.all(levels.map((l, i) => makeUser(pool, `P${i}`, l)));
  const m = await rpc(a, 'create_match', {
    p_format: 'doubles', p_visibility: 'public', p_venue_id: venueId,
    p_starts_at: opts.startsAt || hoursAgo(1), p_rated: opts.rated ?? true,
    p_best_of: opts.bestOf || 1, p_target_points: opts.target || 11,
  });
  await rpc(b, 'join_match', { p_match_id: m.id, p_team: 1 });
  await rpc(c, 'join_match', { p_match_id: m.id, p_team: 2 });
  await rpc(d, 'join_match', { p_match_id: m.id, p_team: 2 });
  return { id: m.id, t1: [a, b], t2: [c, d], all: [a, b, c, d] };
}

const rating = async (user, format = 'doubles') =>
  Number((await pool.query('select rating from player_ratings where player_id = $1 and format = $2', [user.id, format])).rows[0].rating);

// ---------------------------------------------------------------------------
describe('score validation', () => {
  const ok = async (games, bestOf = 1, target = 11, winBy = 2) =>
    (await pool.query('select validate_games($1, $2, $3, $4) w', [JSON.stringify(games), bestOf, target, winBy])).rows[0].w;
  const bad = (games, bestOf = 1, target = 11, winBy = 2) =>
    assert.rejects(pool.query('select validate_games($1, $2, $3, $4)', [JSON.stringify(games), bestOf, target, winBy]));

  test('accepts valid scores', async () => {
    assert.equal(await ok([[11, 7]]), 1);
    assert.equal(await ok([[11, 7], [9, 11], [12, 10]], 3), 1);
    assert.equal(await ok([[5, 11], [11, 13]], 3), 2);
    assert.equal(await ok([[15, 13]], 1, 15), 1);
    assert.equal(await ok([[19, 21]], 1, 21), 2);
    assert.equal(await ok([[11, 10]], 1, 11, 1), 1);
  });
  test('rejects invalid scores', async () => {
    await bad([[11, 10]]);               // win by two required by default
    await bad([[13, 10]]);               // overtime must end exactly 2 apart
    await bad([[10, 8]]);                // target not reached
    await bad([[11, 11]]);               // tie
    await bad([[11, 7], [11, 5]]);       // two games in a best-of-1
    await bad([[11, 7], [11, 5], [5, 11]], 3); // decided after 2 games
    await bad([[11, 7]], 3);             // best-of-3 not finished
    await bad([[12, 10]], 1, 11, 1);     // win-by-1: first to 11
    await bad([[11, 9]], 1, 15);         // target 15
    await bad([[-1, 11]]);
  });
});

// ---------------------------------------------------------------------------
describe('joining matches', () => {
  test('two players racing for the last seat: exactly one wins (x20)', async () => {
    for (let round = 0; round < 20; round++) {
      const [a, b, c, x, y] = await Promise.all(['A', 'B', 'C', 'X', 'Y'].map((n) => makeUser(pool, n)));
      const m = await rpc(a, 'create_match', { p_format: 'doubles', p_visibility: 'public', p_venue_id: venueId, p_starts_at: hoursAhead(5) });
      await rpc(b, 'join_match', { p_match_id: m.id });
      await rpc(c, 'join_match', { p_match_id: m.id });
      const results = await Promise.allSettled([
        rpc(x, 'join_match', { p_match_id: m.id }),
        rpc(y, 'join_match', { p_match_id: m.id }),
      ]);
      const ok = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r) => r.status === 'rejected');
      assert.equal(ok.length, 1, 'exactly one join succeeds');
      assert.equal(failed[0].reason.hint, 'match_full');
      const { rows } = await pool.query('select count(*)::int n, (select status from matches where id = $1) s from match_players where match_id = $1', [m.id]);
      assert.equal(rows[0].n, 4);
      assert.equal(rows[0].s, 'full');
    }
  });

  test('eight players racing for three seats: exactly three get in', async () => {
    const owner = await makeUser(pool, 'Owner');
    const racers = await Promise.all(Array.from({ length: 8 }, (_, i) => makeUser(pool, `R${i}`)));
    const m = await rpc(owner, 'create_match', { p_format: 'doubles', p_visibility: 'public', p_venue_id: venueId, p_starts_at: hoursAhead(5) });
    const results = await Promise.allSettled(racers.map((u) => rpc(u, 'join_match', { p_match_id: m.id })));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 3);
    const seats = (await pool.query('select team, slot from match_players where match_id = $1 order by team, slot', [m.id])).rows;
    assert.deepEqual(seats, [{ team: 1, slot: 1 }, { team: 1, slot: 2 }, { team: 2, slot: 1 }, { team: 2, slot: 2 }]);
  });

  test('double tap on join is idempotent; leave frees the seat', async () => {
    const [a, b] = await Promise.all([makeUser(pool, 'A'), makeUser(pool, 'B')]);
    const m = await rpc(a, 'create_match', { p_format: 'singles', p_visibility: 'public', p_venue_id: venueId, p_starts_at: hoursAhead(3) });
    const r = await Promise.all([rpc(b, 'join_match', { p_match_id: m.id }), rpc(b, 'join_match', { p_match_id: m.id })]);
    assert.deepEqual(r.map((x) => x.status).sort(), ['already_joined', 'joined']);
    await rpc(b, 'leave_match', { p_match_id: m.id });
    const g = await rpc(a, 'get_match', { p_match_id: m.id });
    assert.equal(g.free_slots, 1);
    assert.equal(g.status, 'open');
  });

  test('private match: invisible to outsiders, joinable by invite or share code', async () => {
    const [a, outsider, invited, linkUser] = await Promise.all(['A', 'O', 'I', 'L'].map((n) => makeUser(pool, n)));
    const m = await rpc(a, 'create_match', { p_format: 'doubles', p_visibility: 'private', p_venue_id: venueId,
      p_starts_at: hoursAhead(4), p_invite_ids: [invited.id] });
    await rejects(rpc(outsider, 'get_match', { p_match_id: m.id }), 'forbidden');
    await rejects(rpc(outsider, 'join_match', { p_match_id: m.id }), 'private_match');
    assert.equal((await sqlAs(pool, outsider, 'select id from matches where id = $1', [m.id])).length, 0, 'RLS hides private match');
    const open = await rpc(outsider, 'list_open_matches', {});
    assert.ok(!open.some((x) => x.id === m.id));
    // invitation -> notification -> accept
    const notes = await rpc(invited, 'list_notifications', {});
    assert.ok(notes.some((n) => n.type === 'invite' && n.match_id === m.id));
    const mine = await rpc(invited, 'list_my_matches', {});
    await rpc(invited, 'respond_invitation', { p_invitation_id: mine.invitations[0].invitation_id, p_accept: true });
    // share link
    await rpc(linkUser, 'get_match', { p_match_id: null, p_share_code: m.share_code });
    await rpc(linkUser, 'join_match', { p_match_id: m.id, p_share_code: m.share_code });
    const g = await rpc(a, 'get_match', { p_match_id: m.id });
    assert.equal(g.free_slots, 1);
  });

  test('level window is enforced (with 0.25 tolerance)', async () => {
    const [a, weak, ok] = await Promise.all([makeUser(pool, 'A', 4.0), makeUser(pool, 'W', 2.5), makeUser(pool, 'K', 3.6)]);
    const m = await rpc(a, 'create_match', { p_format: 'doubles', p_visibility: 'public', p_venue_id: venueId,
      p_starts_at: hoursAhead(4), p_min_level: 3.75, p_max_level: 4.5 });
    await rejects(rpc(weak, 'join_match', { p_match_id: m.id }), 'level_out_of_range');
    await rpc(ok, 'join_match', { p_match_id: m.id });
  });
});

// ---------------------------------------------------------------------------
describe('result confirmation permissions', () => {
  test('only the opposing team can confirm; outsiders can do nothing', async () => {
    const m = await fullDoubles();
    const outsider = await makeUser(pool, 'Outsider');
    await rejects(rpc(outsider, 'submit_result', { p_match_id: m.id, p_games: [[11, 7]] }), 'not_participant');
    const r = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 7]] });
    await rejects(rpc(m.t1[0], 'confirm_result', { p_result_id: r.id }), 'same_team');      // submitter
    await rejects(rpc(m.t1[1], 'confirm_result', { p_result_id: r.id }), 'same_team');      // submitter's partner
    await rejects(rpc(outsider, 'confirm_result', { p_result_id: r.id }), 'not_participant');
    await rejects(rpc(m.t2[0], 'submit_result', { p_match_id: m.id, p_games: [[7, 11]] }), 'result_pending_other');
    const before = await rating(m.t1[0]);
    assert.equal(before, 3.5, 'no rating change while pending');
    const c = await rpc(m.t2[1], 'confirm_result', { p_result_id: r.id });
    assert.equal(c.status, 'confirmed');
    assert.equal(c.rating_applied, true);
  });

  test('clients cannot bypass the RPCs', async () => {
    const m = await fullDoubles();
    const [a] = m.t1;
    const r = await rpc(a, 'submit_result', { p_match_id: m.id, p_games: [[11, 3]] });
    // direct writes are refused by grants/RLS
    await assert.rejects(sqlAs(pool, a, `update match_results set status = 'confirmed' where id = $1`, [r.id]));
    await assert.rejects(sqlAs(pool, a, `update player_ratings set rating = 7 where player_id = $1`, [a.id]));
    await assert.rejects(sqlAs(pool, a, `insert into match_players (match_id, player_id, team, slot) values ($1, $2, 1, 1)`, [m.id, a.id]));
    // internal functions are not executable by clients
    await assert.rejects(sqlAs(pool, a, 'select _apply_result_rating($1)', [r.id]), /permission denied/);
    await assert.rejects(sqlAs(pool, a, `select _recompute_ratings('doubles', 'x', null)`), /permission denied/);
    const viaApi = await callRpc('_apply_result_rating', { p_result_id: r.id }, { sub: a.id, role: 'authenticated' });
    assert.equal(viaApi.status, 404);
    // anonymous callers cannot use the API at all
    const anon = await callRpc('list_open_matches', {}, { role: 'anon' });
    assert.equal(anon.status, 403);
    assert.equal(await rating(a), 3.5);
  });

  test('dispute -> re-entry -> confirmation', async () => {
    const m = await fullDoubles();
    const r1 = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 2]] });
    await rpc(m.t2[0], 'dispute_result', { p_result_id: r1.id, p_reason: 'Bylo to 11:9' });
    let g = await rpc(m.t1[0], 'get_match', { p_match_id: m.id });
    assert.equal(g.active_result.status, 'disputed');
    // the disputing team may now enter the right score
    const r2 = await rpc(m.t2[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 9]] });
    await rpc(m.t1[1], 'confirm_result', { p_result_id: r2.id });
    g = await rpc(m.t1[0], 'get_match', { p_match_id: m.id });
    assert.equal(g.confirmed_result.version, 2);
    assert.deepEqual(g.audit.map((x) => x.action), ['submitted', 'disputed', 'submitted', 'confirmed', 'rating_applied']);
    assert.equal(g.rating_changes.length, 4);
  });
});

// ---------------------------------------------------------------------------
describe('rating is applied exactly once', () => {
  test('repeated confirmation does not move ratings again', async () => {
    const m = await fullDoubles();
    const r = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 7]] });
    const first = await rpc(m.t2[0], 'confirm_result', { p_result_id: r.id });
    const after1 = await Promise.all(m.all.map((u) => rating(u)));
    const second = await rpc(m.t2[0], 'confirm_result', { p_result_id: r.id });
    const third = await rpc(m.t2[1], 'confirm_result', { p_result_id: r.id });
    assert.equal(first.rating_applied, true);
    assert.equal(second.already, true);
    assert.equal(third.rating_applied, false);
    assert.deepEqual(await Promise.all(m.all.map((u) => rating(u))), after1);
    const { rows } = await pool.query('select count(*)::int n from rating_events where match_id = $1', [m.id]);
    assert.equal(rows[0].n, 4);
    const pr = (await pool.query('select matches_played from player_ratings where player_id = $1 and format = $2', [m.t1[0].id, 'doubles'])).rows[0];
    assert.equal(pr.matches_played, 1);
  });

  test('both opponents confirming at the same instant -> one application', async () => {
    for (let i = 0; i < 10; i++) {
      const m = await fullDoubles();
      const r = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 8]] });
      const res = await Promise.all([
        rpc(m.t2[0], 'confirm_result', { p_result_id: r.id }),
        rpc(m.t2[1], 'confirm_result', { p_result_id: r.id }),
      ]);
      assert.equal(res.filter((x) => x.rating_applied).length, 1);
      const { rows } = await pool.query('select count(*)::int n from rating_events where match_id = $1', [m.id]);
      assert.equal(rows[0].n, 4);
    }
  });

  test('internal re-processing of the same result is a no-op', async () => {
    const m = await fullDoubles();
    const r = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 5]] });
    await rpc(m.t2[0], 'confirm_result', { p_result_id: r.id });
    const before = await Promise.all(m.all.map((u) => rating(u)));
    const again = await pool.query('select _apply_result_rating($1) applied', [r.id]);
    assert.equal(again.rows[0].applied, false);
    assert.deepEqual(await Promise.all(m.all.map((u) => rating(u))), before);
  });

  test('unrated matches never touch ratings', async () => {
    const m = await fullDoubles(undefined, { rated: false });
    const r = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 1]] });
    const c = await rpc(m.t2[0], 'confirm_result', { p_result_id: r.id });
    assert.equal(c.rating_applied, false);
    assert.equal(await rating(m.t1[0]), 3.5);
  });
});

// ---------------------------------------------------------------------------
describe('correcting a confirmed result', () => {
  async function scenario(firstScore) {
    // same four (fresh) players play two matches in a row, start times fixed
    const [a, b, c, d] = await Promise.all([3.4, 3.6, 3.5, 3.3].map((l, i) => makeUser(pool, `C${i}`, l)));
    const m1 = await rpc(a, 'create_match', { p_format: 'doubles', p_visibility: 'public', p_venue_id: venueId, p_starts_at: hoursAgo(5) });
    await rpc(b, 'join_match', { p_match_id: m1.id, p_team: 1 });
    await rpc(c, 'join_match', { p_match_id: m1.id, p_team: 2 });
    await rpc(d, 'join_match', { p_match_id: m1.id, p_team: 2 });
    const r1 = await rpc(a, 'submit_result', { p_match_id: m1.id, p_games: firstScore });
    await rpc(c, 'confirm_result', { p_result_id: r1.id });
    const m2 = await rpc(c, 'create_match', { p_format: 'doubles', p_visibility: 'public', p_venue_id: venueId, p_starts_at: hoursAgo(2) });
    await rpc(a, 'join_match', { p_match_id: m2.id, p_team: 1 });
    await rpc(d, 'join_match', { p_match_id: m2.id, p_team: 2 });
    await rpc(b, 'join_match', { p_match_id: m2.id, p_team: 2 });
    const r2 = await rpc(a, 'submit_result', { p_match_id: m2.id, p_games: [[11, 9]] });
    await rpc(b, 'confirm_result', { p_result_id: r2.id });
    return { players: [a, b, c, d], m1, m2, r1 };
  }

  test('correction is audited and ratings equal a history that had the right score from the start', async () => {
    const wrong = await scenario([[11, 3]]);       // entered by mistake
    const right = await scenario([[9, 11]]);       // what really happened
    const ratingsBefore = await Promise.all(wrong.players.map((u) => rating(u)));

    // propose a correction (a participant), confirmed by the other side
    const fix = await rpc(wrong.players[2], 'submit_result', { p_match_id: wrong.m1.id, p_games: [[9, 11]] });
    assert.equal(fix.is_correction, true);
    assert.deepEqual(await Promise.all(wrong.players.map((u) => rating(u))), ratingsBefore, 'nothing changes until confirmed');
    await rejects(rpc(wrong.players[3], 'confirm_result', { p_result_id: fix.id }), 'same_team');
    const done = await rpc(wrong.players[1], 'confirm_result', { p_result_id: fix.id });
    assert.equal(done.rating_applied, true);

    const fixed = await Promise.all(wrong.players.map((u) => rating(u)));
    const expected = await Promise.all(right.players.map((u) => rating(u)));
    assert.deepEqual(fixed, expected, 'replay gives the same ratings as the correct history');
    assert.notDeepEqual(fixed, ratingsBefore);

    // live ledger: rating = initial + sum(deltas) for every player
    for (const u of wrong.players) {
      const { rows } = await pool.query(
        `select pr.initial_rating + coalesce(sum(e.delta), 0) as calc, pr.rating, pr.matches_played
           from player_ratings pr left join rating_events e on e.player_id = pr.player_id and e.format = pr.format and e.snapshot_id is null
          where pr.player_id = $1 and pr.format = 'doubles' group by pr.player_id, pr.format`, [u.id]);
      assert.equal(Number(rows[0].calc).toFixed(3), Number(rows[0].rating).toFixed(3));
      assert.equal(rows[0].matches_played, 2);
    }

    // audit trail keeps the old score, the new score and who did what
    const g = await rpc(wrong.players[0], 'get_match', { p_match_id: wrong.m1.id });
    assert.deepEqual(g.audit.map((x) => x.action),
      ['submitted', 'confirmed', 'rating_applied', 'correction_proposed', 'corrected', 'rating_recomputed']);
    const corrected = g.audit.find((x) => x.action === 'corrected');
    assert.deepEqual(corrected.details.old_games, [[11, 3]]);
    assert.deepEqual(corrected.details.new_games, [[9, 11]]);
    const versions = (await pool.query('select version, status from match_results where match_id = $1 order by version', [wrong.m1.id])).rows;
    assert.deepEqual(versions, [{ version: 1, status: 'superseded' }, { version: 2, status: 'confirmed' }]);
    const archived = (await pool.query('select count(*)::int n from rating_events where match_id = $1 and snapshot_id is not null', [wrong.m1.id])).rows[0].n;
    assert.ok(archived >= 4, 'previous rating events are archived, not deleted');
  });

  test('a rejected correction leaves the confirmed result and ratings untouched', async () => {
    const m = await fullDoubles();
    const r = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 6]] });
    await rpc(m.t2[0], 'confirm_result', { p_result_id: r.id });
    const before = await Promise.all(m.all.map((u) => rating(u)));
    const fix = await rpc(m.t2[0], 'submit_result', { p_match_id: m.id, p_games: [[6, 11]] });
    await rpc(m.t1[1], 'dispute_result', { p_result_id: fix.id, p_reason: 'Nesouhlasíme' });
    assert.deepEqual(await Promise.all(m.all.map((u) => rating(u))), before);
    const g = await rpc(m.t1[0], 'get_match', { p_match_id: m.id });
    assert.equal(g.confirmed_result.id, r.id);
    assert.equal(g.active_result, null);
  });
});

// ---------------------------------------------------------------------------
describe('rating model properties', () => {
  async function play(levels, games, opts) {
    const m = await fullDoubles(levels, opts);
    const r = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: games });
    await rpc(m.t2[0], 'confirm_result', { p_result_id: r.id });
    return (await rpc(m.t1[0], 'get_match', { p_match_id: m.id })).rating_changes;
  }
  const d = (changes, team) => Number(changes.find((c) => c.team === team).delta);

  test('winner gains, loser loses, symmetric for equal players', async () => {
    const ch = await play([3.5, 3.5, 3.5, 3.5], [[11, 7]]);
    assert.ok(d(ch, 1) > 0 && d(ch, 2) < 0);
    assert.equal(d(ch, 1), -d(ch, 2));
  });
  test('closer score means a smaller change', async () => {
    const big = await play([3.5, 3.5, 3.5, 3.5], [[11, 2]]);
    const close = await play([3.5, 3.5, 3.5, 3.5], [[12, 10]]);
    assert.ok(d(big, 1) > d(close, 1));
  });
  test('beating stronger opponents is worth more', async () => {
    const vsStrong = await play([3.5, 3.5, 4.2, 4.2], [[11, 9]]);
    const vsWeak = await play([3.5, 3.5, 2.8, 2.8], [[11, 9]]);
    assert.ok(d(vsStrong, 1) > d(vsWeak, 1));
  });
  test('singles and doubles ratings are separate', async () => {
    const [a, b] = await Promise.all([makeUser(pool, 'S1'), makeUser(pool, 'S2')]);
    const m = await rpc(a, 'create_match', { p_format: 'singles', p_visibility: 'public', p_venue_id: venueId, p_starts_at: hoursAgo(1) });
    await rpc(b, 'join_match', { p_match_id: m.id });
    const r = await rpc(a, 'submit_result', { p_match_id: m.id, p_games: [[11, 4]] });
    await rpc(b, 'confirm_result', { p_result_id: r.id });
    assert.ok((await rating(a, 'singles')) > 3.5);
    assert.equal(await rating(a, 'doubles'), 3.5);
  });
  test('confidence grows with matches played', async () => {
    const m = await fullDoubles();
    const p0 = await rpc(m.t1[0], 'get_player', { p_player_id: m.t1[0].id });
    const r = await rpc(m.t1[0], 'submit_result', { p_match_id: m.id, p_games: [[11, 7]] });
    await rpc(m.t2[0], 'confirm_result', { p_result_id: r.id });
    const p1 = await rpc(m.t1[0], 'get_player', { p_player_id: m.t1[0].id });
    assert.ok(p1.ratings.doubles.confidence > p0.ratings.doubles.confidence);
    assert.equal(p1.history.length, 1);
  });
});

// ---------------------------------------------------------------------------
describe('notifications', () => {
  test('time change and pending result notify the right people', async () => {
    const [a, b] = await Promise.all([makeUser(pool, 'NA'), makeUser(pool, 'NB')]);
    const m = await rpc(a, 'create_match', { p_format: 'singles', p_visibility: 'public', p_venue_id: venueId, p_starts_at: hoursAhead(30) });
    await rpc(b, 'join_match', { p_match_id: m.id });
    await rejects(rpc(b, 'update_match', { p_match_id: m.id, p_starts_at: hoursAhead(40) }), 'forbidden');
    await rpc(a, 'update_match', { p_match_id: m.id, p_starts_at: hoursAgo(1) });
    let nb = await rpc(b, 'list_notifications', {});
    assert.ok(nb.some((n) => n.type === 'time_change'));
    await rpc(a, 'submit_result', { p_match_id: m.id, p_games: [[11, 6]] });
    nb = await rpc(b, 'list_notifications', {});
    assert.ok(nb.some((n) => n.type === 'result_pending'));
    const na = await rpc(a, 'list_notifications', {});
    assert.ok(!na.some((n) => n.type === 'result_pending'), 'submitter is not asked to confirm');
  });
});

// ---------------------------------------------------------------------------
describe('clubs and tournaments', () => {
  async function club() {
    const owner = await makeUser(pool, 'Owner');
    const c = await rpc(owner, 'create_club', { p_name: 'Testovací klub', p_city: 'Praha' });
    return { owner, id: c.id };
  }

  test('only organizers create events; capacity overflows to the waitlist', async () => {
    const c = await club();
    const member = await makeUser(pool, 'Member');
    await rpc(member, 'join_club', { p_club_id: c.id });
    await rejects(rpc(member, 'create_event', { p_club_id: c.id, p_kind: 'open_play', p_title: 'Hraní', p_starts_at: hoursAhead(24), p_capacity: 4 }), 'forbidden');
    const ev = await rpc(c.owner, 'create_event', { p_club_id: c.id, p_kind: 'open_play', p_title: 'Hraní', p_starts_at: hoursAhead(24), p_capacity: 3 });
    const players = await Promise.all(Array.from({ length: 5 }, (_, i) => makeUser(pool, `E${i}`)));
    const res = await Promise.all(players.map((p) => rpc(p, 'register_event', { p_event_id: ev.id })));
    assert.equal(res.filter((r) => r.status === 'registered').length, 3);
    assert.equal(res.filter((r) => r.status === 'waitlisted').length, 2);
    const registered = players.filter((_, i) => res[i].status === 'registered');
    await rpc(registered[0], 'withdraw_event', { p_event_id: ev.id });
    const e = await rpc(c.owner, 'get_event', { p_event_id: ev.id });
    assert.equal(e.registrations.filter((r) => r.status === 'registered').length, 3, 'waitlist promoted');
    // organizer moves the time -> registrants notified
    await rpc(c.owner, 'update_event', { p_event_id: ev.id, p_starts_at: hoursAhead(48) });
    const n = await rpc(registered[1], 'list_notifications', {});
    assert.ok(n.some((x) => x.type === 'time_change'));
  });

  test('fixed pairs: round robin, each pair meets every other pair once', async () => {
    const c = await club();
    const ev = await rpc(c.owner, 'create_event', { p_club_id: c.id, p_kind: 'tournament', p_tournament_format: 'fixed_pairs',
      p_title: 'Dvojice', p_starts_at: hoursAgo(2), p_capacity: 8, p_rated: true });
    const ps = await Promise.all(Array.from({ length: 8 }, (_, i) => makeUser(pool, `F${i}`)));
    for (let i = 0; i < 8; i += 2) await rpc(ps[i], 'register_event', { p_event_id: ev.id, p_partner_id: ps[i + 1].id });
    await rejects(rpc(ps[1], 'register_event', { p_event_id: ev.id, p_partner_id: ps[0].id }), 'already_registered');
    const started = await rpc(c.owner, 'start_event', { p_event_id: ev.id });
    assert.equal(started.matches, 6);
    const e = await rpc(c.owner, 'get_event', { p_event_id: ev.id });
    assert.equal(e.rounds.length, 3);
    const meetings = new Set();
    for (const r of e.rounds) for (const m of r.matches) {
      const t1 = m.players.filter((p) => p.team === 1).map((p) => p.id).sort().join();
      const t2 = m.players.filter((p) => p.team === 2).map((p) => p.id).sort().join();
      meetings.add([t1, t2].sort().join('|'));
    }
    assert.equal(meetings.size, 6);
    // play one match and check standings
    const m0 = e.rounds[0].matches[0];
    const p1 = ps.find((p) => p.id === m0.players.find((x) => x.team === 1).id);
    const p2 = ps.find((p) => p.id === m0.players.find((x) => x.team === 2).id);
    const r = await rpc(p1, 'submit_result', { p_match_id: m0.id, p_games: [[11, 4]] });
    await rpc(p2, 'confirm_result', { p_result_id: r.id });
    const st = (await rpc(c.owner, 'get_event', { p_event_id: ev.id })).standings;
    assert.equal(st[0].wins, 1);
    assert.equal(st[0].diff, 7);
  });

  test('rotating partners: nobody plays twice in a round, partners rotate', async () => {
    const c = await club();
    const ev = await rpc(c.owner, 'create_event', { p_club_id: c.id, p_kind: 'tournament', p_tournament_format: 'rotating_partners',
      p_title: 'Americano', p_starts_at: hoursAhead(2), p_capacity: 9, p_rounds: 5 });
    const ps = await Promise.all(Array.from({ length: 9 }, (_, i) => makeUser(pool, `R${i}`, 3 + i * 0.1)));
    for (const p of ps) await rpc(p, 'register_event', { p_event_id: ev.id });
    await rpc(c.owner, 'start_event', { p_event_id: ev.id });
    const e = await rpc(c.owner, 'get_event', { p_event_id: ev.id });
    assert.equal(e.rounds.length, 5);
    const partners = new Map();
    const sitOuts = new Map();
    for (const r of e.rounds) {
      assert.equal(r.matches.length, 2);
      const ids = r.matches.flatMap((m) => m.players.map((p) => p.id));
      assert.equal(new Set(ids).size, 8, 'each player at most once per round');
      for (const p of ps) if (!ids.includes(p.id)) sitOuts.set(p.id, (sitOuts.get(p.id) || 0) + 1);
      for (const m of r.matches) for (const t of [1, 2]) {
        const key = m.players.filter((p) => p.team === t).map((p) => p.id).sort().join();
        partners.set(key, (partners.get(key) || 0) + 1);
      }
    }
    assert.ok([...partners.values()].every((n) => n === 1), 'no repeated partnership in 5 rounds');
    assert.ok([...sitOuts.values()].every((n) => n <= 1), 'sit-outs are spread');
  });
});
