"""Validate official-ID mapping files without using display names as primary keys."""
from __future__ import annotations
import json, os
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
DATA=Path(os.environ.get('COURTMATCH_ID_DATA_DIR', ROOT/'data'))
MAPPINGS=Path(os.environ.get('COURTMATCH_ID_MAPPINGS_DIR', DATA/'mappings'))

def load_rows(name:str)->list[dict]:
    value=json.loads((DATA/name).read_text(encoding='utf8'))
    if not isinstance(value,list) or not value:
        raise ValueError(f'Expected a non-empty array in {DATA/name}')
    return value

def build_team_id_map(teams:list[dict])->dict[str,str]:
    """The published team catalogue already carries verified NBA Stats IDs."""
    ids=[str(team.get('id','')).strip() for team in teams]
    abbreviations=[str(team.get('abbreviation','')).strip().upper() for team in teams]
    if any(not value.isdigit() for value in ids):
        raise ValueError('Every team must have a numeric official NBA ID')
    if len(set(ids))!=len(ids):
        raise ValueError('Duplicate official NBA team ID')
    if any(not value for value in abbreviations) or len(set(abbreviations))!=len(abbreviations):
        raise ValueError('Every team must have a unique abbreviation')
    return {team_id:team_id for team_id in ids}

def validate_id_map(value: dict, expected_ids: set[str], label: str) -> None:
    if not isinstance(value, dict) or not value:
        raise ValueError(f"{label} ID map must be a non-empty object")
    invalid = {
        source: target for source, target in value.items()
        if not str(source).isdigit() or not str(target).isdigit() or str(target) not in expected_ids
    }
    if invalid:
        raise ValueError(f"{label} ID map contains non-numeric or unverified official IDs: {list(invalid.items())[:5]}")
    missing = expected_ids - set(map(str, value.values()))
    if missing:
        raise ValueError(f"{label} ID map is incomplete; missing {len(missing)} verified entities")
    missing_identity = {official_id for official_id in expected_ids if value.get(official_id) != official_id}
    if missing_identity:
        raise ValueError(f"{label} ID map missing canonical identity mappings: {list(missing_identity)[:5]}")


def main():
    MAPPINGS.mkdir(parents=True,exist_ok=True)
    teams=load_rows('teams.json')
    players=load_rows('players.json')
    expected_player_ids={str(player.get('id','')).strip() for player in players}
    if '' in expected_player_ids or len(expected_player_ids)!=len(players) or any(not value.isdigit() for value in expected_player_ids):
        raise ValueError('Player catalogue must contain unique numeric official NBA IDs')
    expected_team_map=build_team_id_map(teams)
    for name in ('player-id-map.json','team-id-map.json'):
        path=MAPPINGS/name
        if not path.is_file(): raise ValueError(f'Required official ID map is missing: {path}')
        value=json.loads(path.read_text(encoding='utf8'))
        if not isinstance(value,dict): raise ValueError(f'Invalid ID map: {path}')
        if name=='player-id-map.json':
            validate_id_map(value, expected_player_ids, 'Player')
        else:
            validate_id_map(value, set(expected_team_map.values()), 'Team')
    print('ID maps validated; empty maps are not sufficient to publish Live Data.')

if __name__=='__main__': main()
