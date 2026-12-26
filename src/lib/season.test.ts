import {describe,expect,it} from 'vitest';
import { gameLogs,minutes,percentiles,ratio,runs,standings,summarizeUnits,taxScenario,type Game,type Unit } from './season';
import type {Dataset} from './types';

describe('Season analysis',()=>{
 it('counts ties together, dropping missing and constant samples',()=>{
  expect([...percentiles([null,12,5,5,9])]).toEqual([[5,0],[9,67],[12,100]]);
  expect(percentiles([null,3]).size).toBe(0);
  expect(percentiles([2,2]).size).toBe(0);
 });
 it('keeps zero made shots distinct from missing attempts',()=>{
  expect(ratio(0,3)).toBe(0);expect(ratio(0,0)).toBeNull();
  expect(minutes('7:30')).toBe(7.5);expect(minutes('')).toBeNaN();
 });
 it('weights ratings by offensive and defensive possessions separately',()=>{
  const sample=[{op:5,dp:3,sec:90,pts:5,opp:7},{op:15,dp:17,sec:120,pts:18,opp:15}] as Unit[];
  expect(summarizeUnits(sample)).toMatchObject({min:3.5,off:115,def:110,net:5});
  expect(summarizeUnits([]).net).toBeNull();
 });
 it('retains original team and result on the ET game date',()=>{
  const log=gameLogs([{gameId:'1234',id:1,home:'DEN',away:'LAC',dateET:'2026-12-01',homeScore:91,awayScore:92,
   players:[{playerId:'123',team:'LAC',minutes:'18:30',starter:false}]}] as Game[],[{id:'9',abbreviation:'LAC'}] as Dataset['teams']);
  expect(log[0]).toMatchObject({date:'2026-12-01',teamId:'9',opponent:'DEN',matchup:'LAC @ DEN',result:'W',minutes:18.5,starter:false,scheduleId:1});
 });
 it('uses only that club’s games in chronological splits and streaks',()=>{
  const game=(d:number,home:string,away:string)=>({home,away,dateET:'2026-11-0'+d,homeScore:99,awayScore:95}) as Game;
  expect(standings([game(4,'DEN','SAS'),game(1,'GSW','DEN'),game(2,'DEN','NYK'),game(5,'NYK','GSW')],'DEN'))
    .toMatchObject({w:2,l:1,streak:2,home:'2–0',away:'0–1',last:'2–1'});
  expect(standings([],'DEN')).toMatchObject({pct:null,streak:0});
 });
 it('ignores a tie until the other team takes the lead',()=>{
  expect(runs([[1,'11:20',2,0,'1'],[1,'11:00',2,2,'2'],[1,'10:24',2,5,'2'],[1,'10:11',4,5,'1']]))
   .toEqual({changes:1,best:[2,5],lead:[2,3]});
 });
 it('does not apply the next marginal tax rate to the entire payroll',()=>{
  expect(taxScenario(6064100,false)).toBe(6064125);
  expect(taxScenario(6064100,true)).toBe(6064125+2*6064100);
  expect(taxScenario(-1,false)).toBeNull();
  expect(taxScenario(0,false)).toBe(0);
 });
});
