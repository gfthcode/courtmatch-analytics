/** Build the local static data tree from fixed paths. No raw feeds, candidate files or development placeholders. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, lstat, mkdir, readFile, rename } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { constants } from 'node:fs';

const archives = ['players','teams','daily','matchups','player-stats','team-stats','playtypes','team-playtypes'];
const current = ['nba-schedule-2026-27','game-details-2026-27','season-changes','season-contracts','season-styles','season-teams','season-units','season-wire'];
const reviewed = ['manifest.json','news.json','mappings/team-id-map.json','mappings/player-id-map.json','reports/player-position-report.json'];
const assets = ['courtmatch-home-2026-27.png','courtmatch-preview.png','james-brooks-preview.png','jokic-gobert-preview.png'];

export function publicFiles(manifest, details) {
  assert(!manifest.isDemo && manifest.league==='NBA' && manifest.provider==='github-json','Expected published NBA catalogue');
  const names=[...archives,...current];
  assert.deepEqual(Object.keys(manifest.seasonPreview.files).sort(),names.slice().sort(),'Unreviewed payload');
  assert.equal(manifest.positionQualityReport,'reports/player-position-report.json');
  const paths=[...reviewed,...names.map(name=>name+'.json')];
  for (const {file} of manifest.matchupSeasons) {
    assert(/^tracking-202[4-7]-(regular|playoffs)\.json\.gz$/.test(file),'Unreviewed archive');
    paths.push(file);
  }
  assert.equal(manifest.matchupSeasons.length,7);
  for (const [id,game] of Object.entries(details.games)) {
    assert(/^[1-9]\d*$/.test(id) && game.scheduleId===Number(id) &&
      game.gameId==='00226'+id.padStart(5,'0') && game.status==='final','Unverified final');
    if (game.timelineHash!=null) {
      assert(/^[a-f0-9]{64}$/.test(game.timelineHash),'Unverified timeline');
      paths.push('events/'+id+'.json');
    }
  }
  assert.equal(Object.keys(details.games).length,manifest.seasonPreview.counts.finals);
  assert.equal(new Set(paths).size,paths.length,'Duplicate static path');
  return paths;
}

export async function checkedFile(root, name) {
  const path=resolve(root,name);
  assert(path.startsWith(root+sep) && !name.includes('..') && !name.includes('\\'),'Invalid file');
  for(let d=dirname(path);;d=dirname(d)){
    assert((await lstat(d)).isDirectory(),'Expected local directory');
    if(d===root)break;
  }
  assert((await lstat(path)).isFile(),'Expected regular file');
  return path;
}

async function build() {
  const data=resolve('data'), out=resolve('dist/data');
  const read=async name=>JSON.parse(await readFile(await checkedFile(data,name),'utf8'));
  const manifest=await read('manifest.json');
  const paths=publicFiles(manifest,await read('game-details-2026-27.json'));
  // Vite creates a clean build. Refuse to overlay stale payloads or follow a symlink.
  assert((await lstat(resolve('dist'))).isDirectory());
  await mkdir(out);
  for(const name of paths){
    const source=await checkedFile(data,name);
    const target=resolve(out,name);
    await mkdir(dirname(target),{recursive:true});
    await copyFile(source,target,constants.COPYFILE_EXCL);
  }
  for(const name of assets)await copyFile(await checkedFile(resolve('public'),name),resolve('dist',name),constants.COPYFILE_EXCL);
  await copyFile(await checkedFile(resolve('.'),'favicon.svg'),resolve('dist/favicon.svg'),constants.COPYFILE_EXCL);
  // Validate the actual artifacts before making the entry point available.
  for (const script of ['validate-data.mjs','validate-game-details.mjs']) {
    execFileSync(process.execPath,[resolve('scripts',script),out],{stdio:'inherit'});
  }
  await rename(resolve('dist/app.html'),resolve('dist/index.html'));
  console.log('Copied '+paths.length+' public data files into dist/data.');
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await build();
