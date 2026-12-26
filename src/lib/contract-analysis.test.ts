import { describe,expect,it } from 'vitest';
import { compareNullable, groupKey, salaryRanks,teamFigures } from './contract-analysis';
import { dailyAwards } from './daily-awards';
import { bestScoringSpans,type Finance,type Payroll } from './season';
import type { DailyGameLog } from './types';

function row(team:string,id:string,salary:number,inactive=false):Payroll{
 return {id,name:id,team,years:[salary,null,null,null,null,null],options:Array(6).fill(null),guaranteed:null,shared:id==='B',inactive};
}
const ledger:Finance={contracts:[row('NYK','A',10),row('NYK','B',20),row('NYK','C',30),row('BOS','B',50,true),row('BOS','D',40)],
 totals:{NYK:[60,0],BOS:[90,0]},exceptions:{BOS:[91,0]},inactive:{},playerTotals:{}};
describe('Salary ledger',()=>{
 it('uses stable identities and omits off-roster charges from active ranks',()=>{
   const all=salaryRanks(ledger,0,false),local=salaryRanks(ledger,0,true);
   expect(all.get(groupKey(ledger.contracts[1]))).toBe(33);
   expect(local.get('NYK-B')).toBe(50);
   expect(local.has('BOS-B')).toBe(false);
   expect(local.has('BOS-D')).toBe(false);
   expect(salaryRanks(ledger,1,false).size).toBe(0);
 });
 it('uses the full payroll as denominator and identifies disputed teams',()=>{
   expect(teamFigures(ledger,'NYK',40,false)).toMatchObject({share:100,disputed:false,tax:20,last:60});
   expect(teamFigures(ledger,'BOS',40,true)).toMatchObject({share:null,disputed:true,inactive:50,last:40});
 });
 it('sorts missing years after reported salaries in either direction',()=>{
   for(const ascending of [false,true]){
     expect([null,4,null,0,6].sort((a,b)=>compareNullable(a,b,ascending))).toEqual([...(ascending?[0,4,6]:[6,4,0]),null,null]);
   }
 });
});
describe('Daily highlights',()=>{
 it('does not guess reserves and keeps ties',()=>{
   const base={points:8,rebounds:2,assists:1,steals:1,blocks:1,turnovers:2};
   const winners=dailyAwards([base,{...base,starter:false}] as DailyGameLog[]);
   expect(winners.length).toBe(8);
   expect(winners[5].leaders).toHaveLength(1);
   expect(winners[7].leaders).toHaveLength(2);
   expect(winners[7].top).toBe(15.9);
   expect(dailyAwards([base] as DailyGameLog[]).some(x=>x.en==='Bench scoring')).toBe(false);
   expect(dailyAwards([])).toEqual([]);
 });
 it('finds the first tied scoring run including changes across quarters',()=>{
   expect(bestScoringSpans([[1,'00:03',2,0,'a'],[2,'11:30',5,0,'b'],[2,'11:15',5,3,'c'],[2,'11:10',7,3,'a'],[2,'11:00',10,3,'a']])).toEqual([[0,1,5],[2,2,3]]);
 });
});
