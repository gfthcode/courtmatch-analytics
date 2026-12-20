"""Validate and derive offensive team stints without changing official totals."""
from collections import defaultdict
from itertools import combinations
from math import comb, isclose


def _tenths(value):
    scaled = value * 10
    if not isclose(scaled, round(scaled), rel_tol=0, abs_tol=1e-7):
        raise ValueError("Non-tenth precision in game matchup")
    return round(scaled)


def reconcile_stints(total, candidates):
    """Use only one exact decomposition of the published totals into games.

    Game tracking and season totals have different refresh times. A game may
    appear only in the former. Never impute stats, or choose between ties.
    """
    off, defender, gp = total[:3]
    if len({row[0] for row in candidates}) != len(candidates):
        raise ValueError(f"Repeated game for {off}/{defender}")
    if gp < 2 or gp > len(candidates) or comb(len(candidates), gp) > 2000:
        raise ValueError(f"Inconsistent game count for {off}/{defender}")
    for game, team, metrics in candidates:
        if (not game or not team or len(metrics) != len(total) - 3 or
                any(type(x) is not int or x < 0 for x in metrics)):
            raise ValueError("Invalid game metrics")
    unique = None
    for games in combinations(candidates, gp):
        if [sum(g[2][i] for g in games) for i in range(len(total)-3)] != total[3:]:
            continue
        if unique is not None:
            raise ValueError(f"Ambiguous team split for {off}/{defender}")
        unique = games
    if unique is None:
        raise ValueError(f"Game metrics disagree with season totals for {off}/{defender}")
    groups = defaultdict(list)
    for _, team, metrics in unique:
        groups[team].append(metrics)
    if len(groups) < 2:
        # A team that appears only outside the snapshot is not a second stint.
        return []
    return [[off, defender, team, len(rows), *map(sum, zip(*rows))]
            for team, rows in sorted(groups.items())]


def offense_team_splits(db, digit, rows):
    """Expand only the directional pairs with more than one offensive team."""
    events = db.execute("""
        WITH traded AS (
          SELECT off_person_id, def_person_id FROM games WHERE season_type_id=?
          GROUP BY off_person_id, def_person_id HAVING count(DISTINCT off_team_id)>1
        )
        SELECT g.off_person_id,g.def_person_id,game_id,off_team_id,
          partial_possessions,player_points,matchup_assists,matchup_turnovers,
          matchup_blocks,matchup_field_goals_made,matchup_field_goals_attempted,
          matchup_three_pointers_made,matchup_three_pointers_attempted,
          matchup_free_throws_made,matchup_free_throws_attempted,matchup_minutes_sort,
          team_points,shooting_fouls
        FROM games g JOIN traded USING(off_person_id,def_person_id)
        WHERE season_type_id=? ORDER BY g.off_person_id,g.def_person_id,game_id
    """, [digit, digit]).fetchall()
    candidates = defaultdict(list)
    for off, defender, game, team, *raw in events:
        if any(v is None or v < 0 or (i not in (0, 11) and not float(v).is_integer())
               for i, v in enumerate(raw)):
            raise ValueError(f"Invalid team split for {off}/{defender}")
        metrics = [_tenths(v) if i in (0, 11) else int(v) for i, v in enumerate(raw)]
        candidates[off, defender].append((game, team, metrics))
    result = []
    for total in rows:
        found = candidates.get((total[0], total[1]))
        if found and total[2] > 1:
            result.extend(reconcile_stints(total, found))
    return result
