/** List a validated NBA candidate's changes before staging. No side effects. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const files = [
  'manifest.json', 'players.json', 'teams.json', 'daily.json', 'matchups.json',
  'player-stats.json', 'team-stats.json', 'playtypes.json', 'team-playtypes.json',
  'nba-schedule-2026-27.json', 'game-details-2026-27.json',
  'season-teams.json', 'season-contracts.json', 'season-styles.json',
  'season-wire.json', 'season-changes.json', 'season-units.json',
  'tracking-2027-regular.json.gz',
  'mappings/player-id-map.json', 'mappings/team-id-map.json', 'mappings/player-position-map.json',
  'reports/nba-api-data-report.json', 'reports/player-directory-report.json',
  'reports/player-position-report.json', 'reports/position-quality-report.json',
  'reports/unmapped_players.json', 'reports/unmapped_teams.json',
];

export function approvedChanges(paths, games) {
  const allowed = new Set(files.map(name => 'data/'+name));
  for (const [id, game] of Object.entries(games)) {
    assert(/^[1-9]\d*$/.test(id) && game.scheduleId === Number(id) &&
      game.gameId === '00226'+id.padStart(5,'0') && game.status === 'final',
      'Unverified game identity');
    if (typeof game.timelineHash==='string' && /^[a-f0-9]{64}$/.test(game.timelineHash)) {
      allowed.add('data/events/'+id+'.json');
    }
  }
  assert(paths.length===new Set(paths).size,'Duplicate path');
  for (const path of paths) assert(allowed.has(path),'Unapproved candidate path: '+JSON.stringify(path));
  if (paths.length) assert(paths.includes('data/manifest.json'),'Candidate changes require an updated manifest');
  return [...paths].sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const git = args => execFileSync('git',args,{encoding:'utf8'}).split('\0').filter(Boolean);
  assert(!git(['diff','--cached','--name-only','-z']).length,'Pre-existing staged files');
  assert(!git(['diff','--name-only','--diff-filter=DRT','-z','HEAD','--','data']).length,'Candidate deleted, renamed or replaced files');
  const changes = [
    ...git(['diff','--no-renames','--name-only','-z','HEAD','--','data']),
    ...git(['ls-files','--others','--exclude-standard','-z','--','data']),
  ];
  const {games} = JSON.parse(readFileSync('data/game-details-2026-27.json','utf8'));
  const paths=approvedChanges(changes,games);
  for(const path of paths) {
    const parts=path.split('/');
    for(let n=1;n<parts.length;n++) assert(lstatSync(parts.slice(0,n).join('/')).isDirectory(),'Invalid data folder');
    assert(lstatSync(path).isFile(),'Non-regular file '+path);
  }
  if (paths.length) process.stdout.write(paths.join('\0')+'\0');
}
