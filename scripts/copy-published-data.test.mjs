import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { checkedFile, publicFiles } from './copy-published-data.mjs';

const get=async name=>JSON.parse(await readFile(resolve(import.meta.dirname,'../data',name+'.json'),'utf8'));
const manifest=await get('manifest');
const details=await get('game-details-2026-27');
test('only reviewed data and real game references enter the static build',()=>{
  const files=publicFiles(manifest,details);
  assert(files.includes('news.json') && files.includes('events/14.json') && files.includes('tracking-2027-regular.json.gz'));
  assert.equal(files.filter(f=>f.startsWith('events/')).length,Object.values(details.games).filter(g=>g.timelineHash).length);
  assert(!files.some(name=>/processed|raw|\.gitkeep|candidate|salaries\.json/.test(name)));
});
test('rejects unreviewed files, duplicate archives and untrusted event paths',()=>{
  const m=structuredClone(manifest);
  m.matchupSeasons[0].file='../raw/file.json';
  assert.throws(()=>publicFiles(m,details),/Unreviewed archive/);
  m.matchupSeasons[0].file=m.matchupSeasons[1].file;
  assert.throws(()=>publicFiles(m,details),/Duplicate static path/);
  m.seasonPreview.files['../raw/new']='x';
  assert.throws(()=>publicFiles(m,details),/Unreviewed payload/);
  assert.throws(()=>publicFiles(manifest,{games:{'../old':details.games['14']}}),/Unverified final/);
});
test('staging refuses symlinks and paths outside the data tree',async t=>{
  const dir=await mkdtemp(resolve(tmpdir(),'cm-static-files-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(resolve(dir,'ok.json'),'{}');
  await symlink('ok.json',resolve(dir,'link.json'));
  await symlink('.',resolve(dir,'link'));
  assert.equal(await checkedFile(dir,'ok.json'),resolve(dir,'ok.json'));
  await assert.rejects(checkedFile(dir,'../bad.json'),/Invalid file/);
  await assert.rejects(checkedFile(dir,'link.json'),/Expected regular file/);
  await assert.rejects(checkedFile(dir,'link/ok.json'),/Expected local directory/);
});
