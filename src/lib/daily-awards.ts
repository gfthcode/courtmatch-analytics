import type { DailyGameLog } from './types';

type Rule={en:string;zh:string;value:(row:DailyGameLog)=>number|null};
const rules:Rule[]=[
 {en:'Points',zh:'得分',value:p=>p.points},
 {en:'Rebounds',zh:'篮板',value:p=>p.rebounds},
 {en:'Assists',zh:'助攻',value:p=>p.assists},
 {en:'Steals',zh:'抢断',value:p=>p.steals},
 {en:'Blocks',zh:'盖帽',value:p=>p.blocks},
 {en:'Bench scoring',zh:'替补得分',value:p=>p.starter===false?p.points:null},
 {en:'Steals + blocks',zh:'抢断与盖帽之和',value:p=>p.steals+p.blocks},
 {en:'Fantasy leader',zh:'范特西最佳',value:p=>(10*p.points+12*p.rebounds+15*p.assists+30*(p.steals+p.blocks)-10*p.turnovers)/10}
];

export function dailyAwards(logs:DailyGameLog[]){
 return rules.flatMap(rule=>{
   const values=logs.map(rule.value);
   const top=Math.max(0,...values.filter((n):n is number=>n!=null&&Number.isFinite(n)));
   return top>0?[{en:rule.en,zh:rule.zh,top,leaders:logs.filter((_,i)=>values[i]===top)}]:[];
 });
}
