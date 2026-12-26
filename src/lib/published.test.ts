import { afterEach, describe,expect,it,vi } from 'vitest';
import { createHash } from 'node:crypto';
import { publishedManifest,readReleaseFile,releaseFile } from './published';
const body='[{"points":2}]';
const digest=createHash('sha256').update(body).digest('hex');
const m={provider:'github-json',league:'NBA',status:'stale',isDemo:false};
const keys={players:'players',teams:'teams',daily:'daily',matchups:'matchups',playerStats:'player-stats',teamStats:'team-stats',playtypes:'playtypes',teamPlaytypes:'team-playtypes'};
const season={...m,...Object.fromEntries(Object.entries(keys).map(([key,file])=>[key,file+'.json'])),playerStatsSource:'NBA verified boxes',playerStatsSeason:'2026-27',seasonPreview:{season:'2026-27',through:'2026-12-25',advancedThrough:'2026-12-23',counts:{finals:457},files:Object.fromEntries(Object.values(keys).map(k=>[k,digest]))}};
afterEach(()=>vi.unstubAllGlobals());
describe('Release loader',()=>{
 it('makes one manifest request and shares identical in-flight responses',async()=>{
   const fetch=vi.fn().mockResolvedValueOnce(Response.json(season)).mockResolvedValueOnce(new Response(body));
   vi.stubGlobal('fetch',fetch);
   const [a,b]=await Promise.all([releaseFile('players','/ok'),releaseFile('players','/ok')]);
   expect(a).toBe(b);
   expect(a).toEqual([{points:2}]);
   expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('evicts failed requests, rejects mixed payloads and retries only the named file',async()=>{
   const fetch=vi.fn().mockResolvedValueOnce(Response.json(season)).mockResolvedValueOnce(new Response('[]')).mockResolvedValueOnce(new Response(body));
   vi.stubGlobal('fetch',fetch);
   await expect(releaseFile('players','/mixed')).rejects.toThrow('Mixed release');
   await expect(releaseFile('players','/mixed')).resolves.toEqual([{points:2}]);
   await expect(releaseFile('unknown','/mixed')).rejects.toThrow('Unlisted');
   expect(fetch).toHaveBeenCalledTimes(3);
 });
 it('rejects mismatched sample cutoffs and impossible result counts',async()=>{
   const fetch=vi.fn();
   for(const bad of [{through:'2026-02-30'},{advancedThrough:'2026-12-26'},{counts:{finals:1231}},{counts:{finals:0}}]){
     fetch.mockResolvedValueOnce(Response.json({...season,seasonPreview:{...season.seasonPreview,...bad}}));
   }
   vi.stubGlobal('fetch',fetch);
   for(let i=0;i<4;i++)await expect(publishedManifest('/invalid-period')).rejects.toThrow('Invalid season catalogue');
   expect(fetch).toHaveBeenCalledTimes(4);
 });
 it('rejects missing catalogues, demo conflicts and unsafe filenames',async()=>{
   const fetch=vi.fn().mockResolvedValueOnce(new Response('',{status:503})).mockResolvedValueOnce(Response.json({...m,isDemo:true})).mockResolvedValueOnce(Response.json({...season,players:'evil.json'}));
   vi.stubGlobal('fetch',fetch);
   for(const msg of ['unavailable','Invalid NBA','Missing entry'])await expect(publishedManifest('/bad')).rejects.toThrow(msg);
   for(const name of ['../events/90','events//90','https://unsafe.invalid','events/-1','a\\b'])await expect(readReleaseFile(name,digest)).rejects.toThrow('Unlisted');
   expect(fetch).toHaveBeenCalledTimes(3);
 });
});
