"""Refresh completed 2026-27 schedule games and player box scores from NBA Stats."""
from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
DATA = Path(os.environ.get('COURTMATCH_PUBLISHED_DATA_DIR', ROOT / 'data'))
SEASON = '2026-27'


def rows(endpoint):
    result = endpoint.get_dict()['resultSets'][0]
    return [dict(zip(result['headers'], item)) for item in result['rowSet']]


def main():
    from nba_api.stats.endpoints import leaguegamelog
    from nba_api_retry import retry_nba_request

    schedule = json.loads((DATA / 'nba-schedule-2026-27.json').read_text())
    team_rows = retry_nba_request(
        lambda: rows(leaguegamelog.LeagueGameLog(
            season=SEASON,
            season_type_all_star='Regular Season',
            player_or_team_abbreviation='T', timeout=120,
        )), label=f'LeagueGameLog(teams,{SEASON})')
    player_rows = retry_nba_request(
        lambda: rows(leaguegamelog.LeagueGameLog(
            season=SEASON,
            season_type_all_star='Regular Season',
            player_or_team_abbreviation='P', timeout=120,
        )), label=f'LeagueGameLog(players,{SEASON})')

    stamp = datetime.now(timezone.utc).isoformat()
    schedule_by_matchup = {
        (str(game['dateET'])[:10], game['away'], game['home']): game
        for game in schedule['games']
    }
    nba_games = {}
    for row in team_rows:
        game_id = str(row.get('GAME_ID') or '')
        matchup = str(row.get('MATCHUP') or '')
        team = str(row.get('TEAM_ABBREVIATION') or '')
        if not game_id or not team:
            continue
        if ' @ ' in matchup:
            away, home = team, matchup.split(' @ ', 1)[1].strip()
        elif ' vs. ' in matchup:
            home, away = team, matchup.split(' vs. ', 1)[1].strip()
        else:
            continue
        game = nba_games.setdefault(game_id, {
            'gameId': game_id,
            'dateET': str(row.get('GAME_DATE') or '')[:10],
            'away': away,
            'home': home,
            'teamScores': {},
        })
        # A second team row must agree with the matchup derived from the first.
        if game['away'] != away or game['home'] != home:
            continue
        game['teamScores'][team] = int(float(row.get('PTS') or 0))

    schedule_id_by_game_id = {}
    output_games = {}
    for game_id, game in nba_games.items():
        scheduled = schedule_by_matchup.get((game['dateET'], game['away'], game['home']))
        scores = game['teamScores']
        if not scheduled or game['away'] not in scores or game['home'] not in scores:
            continue
        if scores[game['away']] == scores[game['home']]:
            continue
        schedule_id = str(scheduled['id'])
        schedule_id_by_game_id[game_id] = schedule_id
        output_games[schedule_id] = {
            'scheduleId': scheduled['id'],
            'gameId': game_id,
            'status': 'final',
            'updatedAt': stamp,
            'awayScore': scores[game['away']],
            'homeScore': scores[game['home']],
            'players': [],
        }

    for row in player_rows:
        game_id = str(row.get('GAME_ID') or '')
        schedule_id = schedule_id_by_game_id.get(game_id)
        player_id = str(row.get('PLAYER_ID') or '')
        if schedule_id is None or not player_id:
            continue
        output_games[schedule_id]['players'].append({
            'playerId': player_id,
            'name': str(row.get('PLAYER_NAME') or ''),
            'team': str(row.get('TEAM_ABBREVIATION') or ''),
            'minutes': str(row.get('MIN') or ''),
            'points': int(float(row.get('PTS') or 0)),
            'rebounds': int(float(row.get('REB') or 0)),
            'assists': int(float(row.get('AST') or 0)),
            'steals': int(float(row.get('STL') or 0)),
            'blocks': int(float(row.get('BLK') or 0)),
            'turnovers': int(float(row.get('TOV') or 0)),
            'fgm': int(float(row.get('FGM') or 0)),
            'fga': int(float(row.get('FGA') or 0)),
            'fg3m': int(float(row.get('FG3M') or 0)),
            'fg3a': int(float(row.get('FG3A') or 0)),
            'ftm': int(float(row.get('FTM') or 0)),
            'fta': int(float(row.get('FTA') or 0)),
            'plusMinus': float(row.get('PLUS_MINUS') or 0),
        })

    for game in output_games.values():
        game['players'].sort(key=lambda player: (-player['points'], player['name']))
    if not output_games:
        raise RuntimeError('NBA Stats returned no final games matching the published 2026-27 schedule')
    payload = {
        'season': SEASON,
        'source': 'NBA Stats API LeagueGameLog',
        'updatedAt': stamp,
        'gamesUpdated': len(output_games),
        'games': output_games,
    }
    (DATA / 'game-details-2026-27.json').write_text(json.dumps(payload, separators=(',', ':')))
    print(json.dumps({key: value for key, value in payload.items() if key != 'games'}))


if __name__ == '__main__':
    main()
