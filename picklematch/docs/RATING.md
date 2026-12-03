# PickleMatch Rating (PMR)

PMR is PickleMatch's **own** level rating. It is **not DUPR**: it is not affiliated with DUPR, it is not an official rating, and it cannot be converted to one. In the app it always appears as "PMR".

Implementation: `supabase/migrations/20261203000300_rating_engine.sql` (all constants live in `pmr_const`).

## Basic properties
- Scale 1.0–8.0 (a pickleball-style scale). A new player picks a starting level (2.0–6.0) during onboarding. While they have no rated match, they can still change it.
- **Singles and doubles are separate ratings.** Each `(player, format)` pair has its own row in `player_ratings`.
- Each rating carries an **uncertainty `rd`** (0.80 for a new player, 0.15 minimum). The UI shows it as **confidence** = (0.80 − rd) / 0.65, in %.
- Only **confirmed** results of matches marked **rated** count.

## Calculation for one match
Δ = (average rating of team 1) − (average rating of team 2)

- Expected point share: `E_pts = logistic(0.8·Δ)`
- Expected win: `E_win = logistic(2.4·Δ)`
- Expected value: `E = 0.8·E_pts + 0.2·E_win`
- Actual performance: `P = 0.8·(team points / all points) + 0.2·[team won]`

So the result counts through **score closeness** (a narrow 10:12 loss costs much less than 2:11) and through **opponent strength** (beating a stronger opponent gives more than the same score against a weaker one).

- Evidence weight: `w = clamp(sqrt(points played / 20), 0.7, 1.5)`. A best-of-3 match carries more information than a single game.
- For each player: `rd_eff` = rd increased for inactivity (+0.06 per 30 days, in quadrature), `K = 0.5·rd_eff`, and
  `delta = K · w · (P_team − E_team)`
- After the match: `rd = max(0.15, rd_eff · 0.92)`. Confidence grows, so steps get smaller.

Teammates in one match get changes of the same sign. A player with a less certain rating moves more.

## Guarantees
- **Exactly once:** the rating is applied in `_apply_result_rating`. It runs under a lock on the match and a per-format advisory lock, and the unique index `rating_events(result_id, player_id) where snapshot_id is null` blocks a second application. Repeated or concurrent confirmations therefore have no effect. This is covered by tests.
- **Correcting a confirmed result:** a participant proposes a new score, and the opposing team must confirm it. The old result becomes `superseded`. The current `rating_events` ledger for that format is archived in `rating_snapshots`, and all confirmed matches of that format are recalculated in their original order (`matches.rating_seq`). The outcome is identical to a history where the correct score was entered from the start. `result_audit` records who proposed, confirmed or disputed what, and when, plus `corrected` and `rating_recomputed` entries with before/after values.
- Result states: `pending` → `confirmed` | `disputed`. A correction proposal can also be `rejected`. A replaced result becomes `superseded`.

## Known limitations
- A full recalculation of a format after a correction is O(number of matches). That is fine for a city-sized community; at large scale it would make sense to recalculate only from the corrected match onward.
- The constants are chosen by hand and have not been calibrated on real data.
