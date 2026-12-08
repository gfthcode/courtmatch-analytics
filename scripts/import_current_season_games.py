"""Incrementally import final 2026-27 NBA games and box scores from PBPStats."""
from __future__ import annotations

import json
import os
import ssl
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import certifi

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get('COURTMATCH_PUBLISHED_DATA_DIR', ROOT / 'data'))
SEASON = '2026-27'
API = 'https://api.pbpstats.com'
MAX_WORKERS = 4
TLS_CONTEXT = ssl.create_default_context(cafile=certifi.where())


def get_json(url: str, label: str, attempts: int = 3) -> dict:
    headers = {
        'Accept': 'application/json',
        'Origin': 'https://www.pbpstats.com',
        'Referer': 'https://www.pbpstats.com/',
        'User-Agent': 'CourtMatch-Analytics/2.0 (+https://gfthcode.github.io/courtmatch-analytics/)',
    }
    last_error = None
    for attempt in range(attempts):
        try:
            request = Request(url, headers=headers)
            with urlopen(request, timeout=45, context=TLS_CONTEXT) as response:
                payload = json.loads(response.read().decode('utf-8'))
            if not isinstance(payload, dict):
                raise ValueError('response is not a JSON object')
            return payload
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, ValueError) as error:
            last_error = error
            if attempt + 1 < attempts:
                time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f'{label} failed after {attempts} attempts: {last_error}') from last_error


def game_stats(game_id: str) -> dict:
    url = f'{API}/get-game-stats?{urlencode({"GameId": game_id, "Type": "Player"})}'
    return get_json(url, f'PBPStats game stats {game_id}')


def int_stat(row: dict, key: str) -> int:
    try:
        return int(float(row.get(key) or 0))
    except (TypeError, ValueError):
        return 0


def parse_boxscore(game_id: str, payload: dict) -> dict:
    stats = payload.get('stats') or {}
    team_results = payload.get('team_results') or {}
    away_code = str(payload.get('away_team_abbreviation') or '').upper()
    home_code = str(payload.get('home_team_abbreviation') or '').upper()
    if not away_code or not home_code or away_code == home_code:
        raise ValueError(f'PBPStats game {game_id} missing valid teams')
    away_total = (team_results.get('Away') or {}).get('FullGame') or {}
    home_total = (team_results.get('Home') or {}).get('FullGame') or {}
    away_score, home_score = int_stat(away_total, 'Points'), int_stat(home_total, 'Points')
    if away_score == home_score:
        raise ValueError(f'PBPStats game {game_id} returned an invalid tied final score')

    players = []
    for side, team in (('Away', away_code), ('Home', home_code)):
        full_game = ((stats.get(side) or {}).get('FullGame') or [])
        if not isinstance(full_game, list):
            raise ValueError(f'PBPStats game {game_id} has an invalid {side} player table')
        for row in full_game:
            player_id = str(row.get('EntityId') or '')
            name = str(row.get('Name') or '').strip()
            if not player_id.isdigit() or player_id == '0' or not name:
                continue
            fg2m, fg2a = int_stat(row, 'FG2M'), int_stat(row, 'FG2A')
            fg3m, fg3a = int_stat(row, 'FG3M'), int_stat(row, 'FG3A')
            # Plus/minus is not part of PBPStats' game-stats response; keep it unknown.
            plus_minus = row.get('PlusMinus')
            players.append({
                'playerId': player_id,
                'name': name,
                'team': team,
                'minutes': str(row.get('Minutes') or ''),
                'points': int_stat(row, 'Points'),
                'rebounds': int_stat(row, 'Rebounds'),
                'assists': int_stat(row, 'Assists'),
                'steals': int_stat(row, 'Steals'),
                'blocks': int_stat(row, 'Blocks'),
                'turnovers': int_stat(row, 'Turnovers'),
                'fgm': fg2m + fg3m,
                'fga': fg2a + fg3a,
                'fg3m': fg3m,
                'fg3a': fg3a,
                'ftm': int_stat(row, 'FtPoints'),
                'fta': int_stat(row, 'FTA'),
                'plusMinus': int(float(plus_minus)) if plus_minus is not None else None,
            })
    if not players:
        raise ValueError(f'PBPStats game {game_id} returned no player rows')
    players.sort(key=lambda player: (-player['points'], player['name']))
    return {
        'gameId': game_id,
        'status': 'final',
        'awayScore': away_score,
        'homeScore': home_score,
        'players': players,
    }


def main() -> None:
    schedule = json.loads((DATA / 'nba-schedule-2026-27.json').read_text(encoding='utf8'))
    old_path = DATA / 'game-details-2026-27.json'
    old_payload = json.loads(old_path.read_text(encoding='utf8')) if old_path.exists() else None
    games = dict(old_payload.get('games', {})) if old_payload and old_payload.get('season') == SEASON else {}
    schedule_by_matchup = {
        (str(game['dateET'])[:10], game['away'], game['home']): game
        for game in schedule['games']
    }
    known_game_ids = {str(game.get('gameId')) for game in games.values()}

    url = f'{API}/get-games/nba?{urlencode({"Season": SEASON, "SeasonType": "Regular Season"})}'
    game_payload = get_json(url, f'PBPStats completed game list {SEASON}')
    completed = game_payload.get('results')
    if not isinstance(completed, list) or len(completed) < 300:
        raise RuntimeError(f'PBPStats returned an implausible final game list: {len(completed) if isinstance(completed, list) else "invalid"}')

    additions = []
    seen_game_ids = set()
    for item in completed:
        game_id = str(item.get('GameId') or '')
        date_et = str(item.get('Date') or '')[:10]
        away = str(item.get('AwayTeamAbbreviation') or '').upper()
        home = str(item.get('HomeTeamAbbreviation') or '').upper()
        if not game_id or game_id in seen_game_ids:
            if game_id:
                raise RuntimeError(f'duplicate PBPStats game ID {game_id}')
            continue
        seen_game_ids.add(game_id)
        scheduled = schedule_by_matchup.get((date_et, away, home))
        if not scheduled:
            # NBA Cup games are not yet part of this published regular-season schedule.
            continue
        schedule_id = str(scheduled['id'])
        if game_id in known_game_ids:
            existing = games.get(schedule_id) or {}
            if str(existing.get('gameId')) != game_id:
                raise RuntimeError(f'conflicting game ID for scheduled matchup {schedule_id}')
            continue
        additions.append((schedule_id, scheduled, item))

    if len(known_game_ids) > len(schedule['games']) or len(seen_game_ids) > len(schedule['games']) + 30:
        raise RuntimeError('PBPStats game list is larger than the published schedule coverage')

    new_rows = {}
    if additions:
        with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
            futures = {executor.submit(game_stats, str(item['GameId'])): (schedule_id, scheduled, item)
                       for schedule_id, scheduled, item in additions}
            for future in as_completed(futures):
                schedule_id, scheduled, item = futures[future]
                details = parse_boxscore(str(item['GameId']), future.result())
                if details['gameId'] != str(item['GameId']):
                    raise RuntimeError(f'game stats ID mismatch for scheduled matchup {schedule_id}')
                if details['awayScore'] != int(item.get('AwayPoints') or 0) or details['homeScore'] != int(item.get('HomePoints') or 0):
                    raise RuntimeError(f'box-score points do not match final game list for {details["gameId"]}')
                if len({player['playerId'] for player in details['players']}) != len(details['players']):
                    raise RuntimeError(f'duplicate player row in game {details["gameId"]}')
                details.update({
                    'scheduleId': scheduled['id'],
                    'updatedAt': datetime.now(timezone.utc).isoformat(),
                    'source': 'PBPStats get-game-stats API',
                })
                new_rows[schedule_id] = details

    games.update(new_rows)
    stamp = datetime.now(timezone.utc).isoformat()
    payload = {
        'season': SEASON,
        'source': 'NBA Stats API and PBPStats game logs',
        'updatedAt': stamp,
        'gamesUpdated': len(games),
        'games': games,
    }
    if not games:
        raise RuntimeError('No final games are available to publish')
    old_path.write_text(json.dumps(payload, separators=(',', ':')), encoding='utf8')
    print(json.dumps({
        'season': SEASON,
        'source': 'PBPStats API',
        'completedGames': len(games),
        'gamesAddedThisRun': len(new_rows),
        'playersAddedThisRun': sum(len(game['players']) for game in new_rows.values()),
        'updatedAt': stamp,
    }))


if __name__ == '__main__':
    main()
