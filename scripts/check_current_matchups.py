"""Read-only, disposable preflight of the regular-season tracking candidate.

Online: python scripts/check_current_matchups.py
Offline: add --cache <folder containing the two parquet exports and assets.json>.
Exits nonzero for missing files, regressions or mismatches. Does not run a release.
"""
import argparse
import json
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from import_matchup_seasons import (
    ORIGIN, ROOT, TAGS, build_period, filenames, get_bytes, verified_assets,
)

PERIOD = 2027, 'regular'
NAMES = filenames(*PERIOD)


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def download(folder):
    items = []
    for tag, name in zip(TAGS, NAMES):
        endpoint = 'https://api.github.com/repos/sportsdataverse/sportsdataverse-data/releases/tags/' + tag
        assets = json.loads(get_bytes(endpoint))['assets']
        matched = [a for a in assets if a['name'] == name]
        url = ORIGIN + tag + '/' + name
        if len(matched) != 1 or matched[0]['browser_download_url'] != url:
            raise ValueError('Missing, duplicated or unexpected release asset ' + name)
        (folder / name).write_bytes(get_bytes(url))
        items.append(matched[0])
    return items


def check_progress(current, previous):
    if (current['season'], current['type']) != (previous['season'], previous['type']):
        raise ValueError('Season or stage changed')
    for key in ('sourceUpdatedAt', 'rosterUpdatedAt'):
        if datetime.fromisoformat(current[key].replace('Z', '+00:00')) < datetime.fromisoformat(previous[key].replace('Z', '+00:00')):
            raise ValueError('Source timestamp regressed: ' + key)
    for key in ('playerCount', 'recordCount', 'splitPairCount', 'splitRowCount'):
        if current[key] < previous[key]:
            raise ValueError('Regression: ' + key)


def preflight(cache=None):
    import duckdb
    directory = ROOT / 'data'
    manifest = read(directory / 'manifest.json')
    if manifest['league'] != 'NBA' or manifest['isDemo'] or manifest['teams'] != 'teams.json':
        raise ValueError('An NBA catalogue with a verified team directory is required')
    prior, = [p for p in manifest['matchupSeasons'] if p['season'] == '2026-27' and p['type'] == 'regular']
    teams = {t['id']: t['abbreviation'] for t in read(directory / 'teams.json')}
    if len(teams) != 30 or len(set(teams.values())) != 30:
        raise ValueError('Incomplete team directory')
    print(f"Retained {prior['season']} · {prior['recordCount']:,} positive matchups · {prior['sourceUpdatedAt']}", flush=True)
    with TemporaryDirectory(prefix='courtmatch-tracking-') as temp:
        stage = Path(temp)
        folder = cache or stage
        items = list(read(folder / 'assets.json').values()) if cache else download(folder)
        files = verified_assets(folder, files=items, periods=[PERIOD])
        if set(files) != set(NAMES):
            raise ValueError('Invalid candidate inventory')
        with duckdb.connect(config={'threads': 2}) as db:
            for filename in NAMES:
                print('Verified', filename, files[filename]['updated_at'], flush=True)
            db.read_parquet(str(folder / NAMES[0])).create_view('season_rows')
            db.read_parquet(str(folder / NAMES[1])).create_view('game_rows')
            counts = db.execute('''select count(*), countif(partial_poss>0),
                count(distinct(off_player_id,def_player_id)),countif(off_player_id=def_player_id)
                from season_rows''').fetchone()
            if counts[2] != counts[0] or counts[3] or not counts[1]:
                raise ValueError('Nonunique or invalid matchup identities')
            actual = {str(x[0]) for x in db.execute(
                "select distinct game_id from game_rows where season_type_id='2'").fetchall()}
            finals = {x['gameId'] for x in read(directory / 'game-details-2026-27.json')['games'].values()}
            print(f'Candidate {counts[1]:,} positive / {counts[0]:,} total · tracking {len(actual)} games · '
                  f'{len(finals - actual)} checked finals not tracked · {len(actual - finals)} other games', flush=True)
            if finals != actual:
                print('Missing game IDs:', ', '.join(sorted(finals - actual)[:20]) or 'none', flush=True)
            candidate = build_period(db, *PERIOD, folder, stage, files, teams, {})
            check_progress(candidate, prior)
            if actual != finals:
                raise ValueError('Game coverage differs from the verified box scores')
            print('Candidate reconciled. Full catalogue and portrait checks are still required before approval.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path)
    try:
        preflight(parser.parse_args().cache)
    except Exception as exc:
        raise SystemExit(f'Candidate rejected. Existing data retained. {exc}') from exc
