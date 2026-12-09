/** Gate manual data publication on an explicit, fully verified Live candidate. */
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'data');
const fail = (message) => { throw new Error(`Live candidate rejected: ${message}`); };
const path = resolve(root, 'manifest.json');
if (!path.startsWith(`${root}${sep}`)) fail('manifest path escaped candidate directory');
const manifest = JSON.parse(await readFile(path, 'utf8'));
if (manifest.status !== 'live' || manifest.isDemo !== false || manifest.refreshMode !== 'live') fail('status, isDemo, and refreshMode must explicitly certify Live data');
if (!Array.isArray(manifest.staleReasons) || manifest.staleReasons.length !== 0) fail('staleReasons must be an empty array');
if (manifest.positionMappingRate !== 100 || manifest.positionUnknownCount !== 0) fail('player position mapping must be complete with zero unknowns');
if (!manifest.playerStatsSeason || !manifest.teamStatsSeason) fail('current-season player and team statistics are required');
if (!manifest.sourceAgeDays || Array.isArray(manifest.sourceAgeDays) || typeof manifest.sourceAgeDays !== 'object' || Object.keys(manifest.sourceAgeDays).length === 0) fail('sourceAgeDays metadata is required');
for (const [source, age] of Object.entries(manifest.sourceAgeDays)) if (!Number.isInteger(age) || age < 0 || age > 30) fail(`${source} is missing, invalid, or older than 30 days`);
const seasonSource = manifest.seasonDataSources?.[manifest.playerStatsSeason];
if (!seasonSource?.updatedAt || !Number.isInteger(seasonSource.playerRows) || seasonSource.playerRows < 1) fail('season source provenance or player rows are missing');
const seasonSourceAge = Math.floor((Date.now() - Date.parse(seasonSource.updatedAt)) / 86400000);
if (!Number.isFinite(seasonSourceAge) || seasonSourceAge < 0 || seasonSourceAge > 30) fail('current-season source snapshot is missing, future-dated, or older than 30 days');
if (manifest.playerStatsRecordCount !== seasonSource.playerRows || seasonSource.teamRows !== 30) fail('current-season source row counts do not match a complete 30-team release');
console.log(`Live candidate approved for publication: ${manifest.version}; ${manifest.playerStatsSeason} season data present.`);
