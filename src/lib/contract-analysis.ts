import {percentiles,taxScenario,type Finance,type Payroll} from './season';

export const groupKey=(p:Payroll)=>p.team+'-'+p.id;
export const views=['current','next','tax','share','last','inactive'] as const;
export type RankView=typeof views[number];

export function teamFigures(data:Finance,club:string,threshold:number,repeat:boolean) {
  const records=data.contracts.filter(p=>p.team===club);
  const total=data.totals[club][0]!;
  const active=records.filter(p=>!p.inactive);
  const sum=(rows:Payroll[])=>rows.reduce((n,p)=>n+(p.years[0]??0),0);
  const top=active.slice().sort((a,b)=>b.years[0]!-a.years[0]!).slice(0,3);
  return {
    club, disputed: Boolean(data.exceptions[club]),current:total,next:data.totals[club][1],
    tax:taxScenario(Math.max(0,total-threshold),repeat),
    share:total>0&&top.length===3?100*sum(top)/total:null,
    last:sum(active.filter(p=>p.years.slice(1).every(v=>v===null))),
    inactive:sum(records.filter(p=>p.inactive))
  };
}

export function compareNullable(a:number|null,b:number|null,asc:boolean){
  if (a==null || b==null) return Number(a==null)-Number(b==null);
  return asc ? a-b : b-a;
}

export function salaryRanks(data:Finance,year:number,byTeam:boolean){
  const buckets=new Map<string,Payroll[]>();
  for(const p of data.contracts){
    if (p.inactive) continue;
    const k=byTeam?p.team:'league';
    if (!buckets.has(k)) buckets.set(k,[]);
    buckets.get(k)!.push(p);
  }
  const result=new Map<string,number>();
  for(const rows of buckets.values()){
    const ranked=percentiles(rows.map(p=>p.years[year]));
    for(const p of rows) {
      const value=p.years[year];
      if(value!=null&&ranked.has(value))result.set(groupKey(p),ranked.get(value)!);
    }
  }
  return result;
}
