import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const sha=/^[a-f0-9]{64}$/;
const season='2026-27';
const sum=(a,fn=x=>x)=>a.reduce((n,v)=>n+fn(v),0);
const unique=(a,key)=>assert.equal(new Set(a.map(key)).size,a.length,'duplicate identity');
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const finite=Number.isFinite;
const approx=(a,b,tol=1e-7)=>assert(finite(a)&&finite(b)&&Math.abs(a-b)<=tol,'expected '+b+', received '+a);
const sec=m=>{assert(/^\d+(:[0-5]\d)?$/.test(m),'invalid minutes');const [min,s=0]=m.split(':').map(Number);return min*60+s};
const hash=b=>createHash('sha256').update(b).digest('hex');
const pct=(a,b)=>b?a/b:null;
const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.test(v)&&finite(Date.parse(v))&&new Date(v.slice(0,10)+'T00:00:00Z').toISOString().startsWith(v.slice(0,10));
const timestamp=v=>date(v)&&v.length>10&&Date.parse(v)<=Date.now();
export function checkSources(cat){
  assert(timestamp(cat.checkedAt),'invalid check timestamp');
  const sources=cat.sources;
  const known={
    'player_boxscores_2027.parquet':'nba_stats_player_boxscores',
    'nba_play_by_play_2027.parquet':'nba_stats_pbp',
    'nba_lineups_2027.parquet':'nba_stats_game_lineups',
    'shots_2027.parquet':'nba_stats_shots',
    'nba_playtype_2027.parquet':'nba_playtype',
    'lineups_2027.parquet':'nba_stats_lineups',
  };
  const styles=Object.keys(sources).filter(name=>/^regular-season_[a-z]+_(offensive|defensive)_totals_2027\.parquet$/.test(name));
  assert.equal(styles.length,18,'expected 18 Synergy extracts');
  for(const name of styles){
    known[name]='nba_stats_synergy';
    known[name.replace('_totals_', '_pergame_')]='nba_stats_synergy';
  }
  assert.deepEqual(Object.keys(sources).sort(),Object.keys(known).sort(),'incomplete source inventory');
  for(const [name,tag] of Object.entries(known)){
    const x=sources[name];
    assert(timestamp(x.updatedAt)&&Date.parse(x.updatedAt)<=Date.parse(cat.checkedAt)&&sha.test(x.sha256),'invalid source metadata '+name);
    assert.equal(x.url,'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/'+tag+'/'+name,'untrusted source '+name);
  }
}
export function checkStyleSources(styles,cat) {
  assert.equal(styles.teamUpdated,cat.sources['nba_playtype_2027.parquet'].updatedAt,'team play type source date mismatch');
  const expected=Object.keys(cat.sources).filter(name=>name.startsWith('regular-season_')&&name.includes('_totals_'));
  const seen=new Set();
  for(const p of styles.rows) {
    const filename='regular-season_'+p.playType.toLowerCase()+'_'+p.grouping+'_totals_2027.parquet';
    assert(expected.includes(filename) && cat.sources[filename].updatedAt===p.updatedAt,'player play type source date mismatch');
    seen.add(filename);
  }
  assert.deepEqual([...seen].sort(),expected.sort(),'incomplete play type extracts');
}
export function checkLeaders(clubs,rosters){
  unique(clubs.leaders,row=>row.team+'-'+[...row.ids].sort().join('-'));
  for(const r of clubs.leaders){
    assert(clubs.invalid[r.team]==='invalid_five'&&!clubs.lineups.some(v=>v.team===r.team),'mixed lineup samples');
    assert(r.ids.length===5&&new Set(r.ids).size===5&&r.ids.every(id=>rosters.get(id)?.includes(r.team)&&clubs.names[id]),'invalid leaderboard roster');
    assert([r.minutes,r.off,r.defense].every(x=>finite(x)&&x>=0)&&r.minutes>0&&nat(r.gp)&&r.gp>0&&nat(r.poss)&&r.poss>0,'invalid leaderboard totals');
    approx(r.net,r.off-r.defense,.101);
  }
}
export function checkEvents(ev,b,teams) {
  assert.equal(ev.gameId,b.gameId,'wrong timeline');
  assert(['NBA','ESPN','NBA PDF'].includes(ev.playSource)&&['NBA','ESPN','NBA.com'].includes(ev.shotSource)&&['NBA','ESPN','NBA clock','PBPStats','NBA report'].includes(ev.lineupSource),'unknown event source');
  if(ev.lineupSource==='NBA report'){
    assert(ev.rotations.length&&ev.plays.length&&b.source==='NBA official scorer report'&&sha.test(b.sourceSHA256)&&!b.boxFile,'missing official rotation source');
    if(ev.playSource==='NBA PDF')assert.equal(b.sourceSHA256,b.playReportSHA256,'mismatched report editions');
  }
  const periods=b.periods[0].length;
  const q0=Array.from({length:periods},()=>0);
  const splits=[q0.slice(),q0.slice()];
  const roster=new Map(b.players.map(p=>[p.playerId,p]));
  const points=new Map();
  let previous=[0,0],lastQ=0,lastClock=720;
  for (const [q,time,a,h,pid] of ev.plays) {
    assert(nat(q)&&q>=1&&q>=lastQ&&q<=periods&&nat(a)&&nat(h),'invalid scoring play');
    assert(/^\d{1,2}:[0-5]\d(\.\d)?$/.test(time),'invalid game clock');
    const [m,s]=time.split(':').map(Number);
    assert(q>lastQ||m*60+s<=lastClock,'reversed game clock');
    lastClock=m*60+s;
    assert(m*60+s<=(q>4?300:720),'clock exceeds period');
    const delta=[a-previous[0],h-previous[1]];
    const value=Math.max(...delta),side=delta.indexOf(value);
    assert(Math.min(...delta)===0&&value>0&&value<=4,'unsupported score change');
    assert.equal(roster.get(pid)?.team,teams[side],'invalid scorer');
    splits[side][q-1]+=value;
    points.set(pid,(points.get(pid)??0)+value);
    previous=[a,h];lastQ=q;
  }
  assert(ev.shots.length||ev.rotations.length||ev.plays.length,'empty event file');
  assert.equal(Boolean(ev.plays.length),b.hasPlays);
  if(b.hasPlays)assert.deepEqual(splits,b.periods,'timeline period mismatch');
  assert.equal(Boolean(ev.shots.length),b.hasShots);
  assert.equal(Boolean(ev.rotations.length),b.hasRotations);
  if(ev.shotSource==='NBA.com'){
    const expected='https://www.nba.com/game/'+teams.join('-vs-').toLowerCase()+'-'+b.gameId+'/play-by-play';
    assert.equal(ev.shotUrl,expected,'unverified NBA shot page');
    assert(sha.test(ev.shotSHA256)&&ev.shots.length&&ev.playSource==='NBA PDF'&&b.source==='NBA official scorer report'&&sha.test(b.sourceSHA256)&&b.sourceSHA256===b.playReportSHA256,'unverified NBA shot revision');
    assert.equal(ev.teamAttemptCount,ev.teamShots?.length??0,'incomplete team attempt disclosures');
  }else assert(!('shotUrl' in ev)&&!('shotSHA256' in ev)&&!('teamAttemptCount' in ev),'unexpected shot source metadata');
  if(ev.teamShots!==undefined){
    assert(b.hasShots&&b.source==='NBA official scorer report'&&b.sourceSHA256===b.playReportSHA256&&ev.playSource==='NBA PDF'&&['ESPN','NBA.com'].includes(ev.shotSource),'team attempts require a complete game book');
    assert(Array.isArray(ev.teamShots)&&ev.teamShots.length>0,'empty team attempts');
    unique(ev.teamShots,h=>[h.period,h.team,h.seconds].join('/'));
    for(const h of ev.teamShots){
      assert(nat(h.period)&&h.period>=1&&h.period<=periods&&teams.includes(h.team),'unknown team attempt');
      assert(nat(h.seconds*10)&&h.seconds<=3&&nat(h.feet)&&h.feet>=36&&h.feet<=100&&!('playerId' in h),'invalid team attempt');
    }
  }
  for(const [q,k,pid,x,y,m,v] of ev.shots) {
    assert(nat(q)&&q>0&&q<=periods&&[0,1].includes(k)&&roster.get(pid)?.team===teams[k],'invalid shooter');
    assert(finite(x)&&finite(y)&&x>=0&&x<=50&&y>=-6&&y<=94&&[0,1].includes(m)&&[2,3].includes(v),'invalid shot');
  }
  if(ev.lineupSource==='PBPStats'){
    assert(ev.rotations.length&&sha.test(ev.dayHash)&&date(ev.day)&&['team','league'].includes(ev.dayScope),'missing daily source');
    const scores=[b.awayScore,b.homeScore];
    const groups=teams.map(t=>ev.rotations.filter(r=>r.team===t));
    for(const [k,group] of groups.entries()){
      assert(group.every(r=>[r.op,r.dp,r.pts,r.opp].every(nat)&&r.pts-r.opp===r.margin),'invalid daily lineup');
      assert.equal(sum(group,r=>r.pts),scores[k],'lineup points');
      assert.equal(sum(group,r=>r.opp),scores[1-k],'lineup conceded');
      assert(sum(group,r=>r.op)>0&&sum(group,r=>r.op)===sum(groups[1-k],r=>r.dp),'lineup possessions');
    }
  }else assert(!ev.dayHash&&!ev.day&&!ev.dayScope&&ev.rotations.every(r=>['op','dp','pts','opp'].every(k=>!(k in r))),'unexpected lineup extras');
  unique(ev.rotations,r=>r.team+'-'+[...r.ids].sort().join('-'));
  for(const r of ev.rotations) {
    assert(teams.includes(r.team)&&r.ids.length===5&&new Set(r.ids).size===5&&r.ids.every(id=>roster.get(id)?.team===r.team),'invalid five');
    assert(finite(r.sec)&&r.sec>=0&&Number.isInteger(r.margin));
  }
  if(ev.rotations.length)for(const ab of teams)approx(sum(ev.rotations.filter(r=>r.team===ab),r=>r.sec),2880+(periods-4)*300,.11);
  for(const p of b.players) {
    if(b.hasPlays)assert.equal(points.get(p.playerId)??0,p.points,'scoring attribution');
    if(ev.shots.length) {
      const shots=ev.shots.filter(s=>s[2]===p.playerId), threes=shots.filter(s=>s[6]===3);
      assert.deepEqual([shots.length,sum(shots,s=>s[5]),threes.length,sum(threes,s=>s[5])],[p.fga,p.fgm,p.fg3a,p.fg3m],'shot totals');
    }
    if(ev.rotations.length) {
      const units=ev.rotations.filter(r=>r.ids.includes(p.playerId));
      approx(sum(units,r=>r.sec),sec(p.minutes),p.minutes.includes(':')?2:30.1);
      assert.equal(sum(units,r=>r.margin),p.plusMinus,'stint margin');
    }
  }
}

// Rebuild each team independently from the already verified game files.
// Never infer a possession count from a league leaderboard or a box score.
export function checkTeamSample(sample,ab,played,verified){
  const games=played.slice().sort((a,b)=>a.id-b.id);
  const included=games.filter(g=>verified.has(g.id)).map(g=>g.id);
  const excluded=games.filter(g=>!verified.has(g.id)).map(g=>({id:g.id,date:g.dateET,opponent:g.home===ab?g.away:g.home}));
  assert(included.length>0,'missing rated sample');
  assert.deepEqual(sample.included,included,'incomplete rated sample');
  assert.deepEqual(sample.excluded,excluded,'unmarked exclusions');
  const units=new Map();
  for(const id of included)for(const r of verified.get(id)){
    if(r.team!==ab)continue;
    const ids=[...r.ids].sort(),k=ids.join('-');
    if(!units.has(k))units.set(k,{team:ab,ids,sec:0,op:0,dp:0,pts:0,opp:0});
    const u=units.get(k);
    assert(nat(10*r.sec),'unsupported clock precision');
    u.sec+=10*r.sec;
    for(const col of ['op','dp','pts','opp'])u[col]+=r[col];
  }
  assert(units.size>0,'empty rated sample');
  for(const v of units.values())v.sec/=10;
  assert.equal(sample.units.length,units.size,'wrong group total');
  unique(sample.units,u=>u.ids.join('-'));
  for(const row of sample.units)assert.deepEqual(row,units.get(row.ids.join('-')),'rating sample differs from game reports');
}

export function checkPossessions(p,eligible){
  const fields=['points','rebounds','assists','steals','blocks','turnovers','fgm','fga','fg3m','fg3a','ftm','fta'];
  if(p.possessions==null){
    for(const key of ['ratedTotals','ratedGames','usagePercentage','offensiveRating','defensiveRating','netRating'])assert(p[key]==null,'unsupported rate');
    return;
  }
  assert(nat(p.possessions)&&p.possessions>0&&eligible.length>0&&p.ratedGames===eligible.length,'bad possession sample');
  assert.deepEqual(p.ratedTotals,fields.map(k=>sum(eligible,r=>r[k])),'the numerator must cover the exact possession dates');
}

export function checkPayroll(finance,ids){
  const dollars=x=>x===null||nat(x);
  const annual=a=>Array.isArray(a)&&a.length===6&&a.every(dollars);
  assert.deepEqual(Object.keys(finance.totals).sort(),[...ids.keys()].sort(),'payroll teams');
  for(const map of [finance.guarantees,finance.inactive])assert.deepEqual(Object.keys(map).sort(),Object.keys(finance.totals).sort());
  assert.equal(Object.keys(finance.sourceHashes).length,32);
  for(const key of ['salary-reference.html','salary-team.html',...[...ids.keys()].map(k=>'br-'+({BKN:'BRK',PHX:'PHO',CHA:'CHO'}[k]??k)+'.html')])
    assert(sha.test(finance.sourceHashes[key]),'missing source for '+key);
  unique(finance.contracts,x=>x.team+'-'+x.id);
  for(const c of finance.contracts)assert(ids.has(c.team)&&/^[a-z0-9]+$/.test(c.id)&&c.name&&annual(c.years)&&c.years[0]>0&&c.options.length===6&&c.options.every(x=>[null,'player','team'].includes(x))&&dollars(c.guaranteed)&&typeof c.inactive==='boolean','invalid obligation');
  for(const team of ids.keys()){
    const rows=finance.contracts.filter(x=>x.team===team);
    const totals=finance.totals[team];
    assert(annual(totals)&&totals[0]>0,'missing payroll');
    for(let i=0;i<6;i++)assert.equal(sum(rows,x=>x.years[i]??0),totals[i]??0,'unbalanced team salary '+team);
    assert.equal(sum(rows,x=>x.guaranteed??0),finance.guarantees[team],'unbalanced guarantees '+team);
    assert.deepEqual(rows.filter(p=>p.inactive).map(({id,name,years})=>({id,name,years})),finance.inactive[team],'unbalanced off-roster charges '+team);
  }
  assert.deepEqual(Object.keys(finance.playerTotals).sort(),[...new Set(finance.contracts.map(c=>c.id))].sort());
  for(const [id,annuals] of Object.entries(finance.playerTotals)){
    const rows=finance.contracts.filter(x=>x.id===id);
    assert(annual(annuals)&&rows.every(p=>p.shared===(rows.length>1)),'invalid multi-team charge');
    for(let i=0;i<6;i++)assert.equal(sum(rows,x=>x.years[i]??0),annuals[i]??0,'unbalanced player total '+id);
  }
  for(const [team,amounts] of Object.entries(finance.exceptions)){
    assert(ids.has(team)&&annual(amounts)&&amounts[0]>0&&amounts.some((n,i)=>n!==finance.totals[team][i]),'invalid payroll exception');
  }
}

function checkReport(wire,ids,calendar,checkedAt){
  assert(sha.test(wire.reportHash)&&[wire.officialAt].every(x=>timestamp(x)&&Date.parse(x)<=Date.parse(checkedAt)),'invalid feed timestamp');
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:true}).formatToParts(new Date(wire.officialAt)).map(p=>[p.type,p.value]));
  const stamp=[parts.year,parts.month,parts.day].join('-')+'_'+parts.hour+'_'+parts.minute+parts.dayPeriod;
  assert.equal(wire.officialUrl,'https://ak-static.cms.nba.com/referee/injury/Injury-Report_'+stamp+'.pdf','wrong report date');
  const dayTeam=x=>x.date+'/'+x.team;
  unique(wire.official,x=>dayTeam(x)+'/'+x.name);
  unique(wire.pending,dayTeam);
  const days=new Set([...wire.official,...wire.pending].map(r=>r.date));
  const today=stamp.slice(0,10), tomorrow=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
  const expected=new Set(calendar.games.map(g=>g.dateET).filter(d=>d===today||d===tomorrow));
  assert(wire.official.length&&days.has(today),'missing injury date');
  assert.deepEqual(days,expected,'missing or extra injury game date');
  const games=new Set(calendar.games.filter(g=>days.has(g.dateET)).flatMap(g=>[g.dateET+'/'+g.away,g.dateET+'/'+g.home]));
  const submitted=new Set(wire.official.map(dayTeam));
  assert(wire.pending.every(t=>!submitted.has(dayTeam(t))),'conflicting injury submission');
  assert.deepEqual(new Set([...submitted,...wire.pending.map(dayTeam)]),games,'incomplete injury coverage');
  assert(wire.official.every(p=>ids.has(p.team)&&p.name&&['Out','Available','Probable','Questionable','Doubtful'].includes(p.status)),'unknown NBA status');
  assert(wire.official.every(p=>['injury','personal','away','assignment','two-way'].includes(p.reason)),'unknown NBA reason');
}

export function checkWire(wire,ids,calendar,checkedAt){
  checkReport(wire,ids,calendar,checkedAt);
  checkReport(wire.previous,ids,calendar,checkedAt);
  assert(Date.parse(wire.previous.officialAt)<Date.parse(wire.officialAt)&&wire.previous.reportHash!==wire.reportHash,'ambiguous report sequence');
  assert([wire.injuryAt,wire.movesAt].every(x=>timestamp(x)&&Date.parse(x)<=Date.parse(checkedAt)),'invalid supplemental timestamp');
  unique(wire.bio,x=>x.id);
  unique(wire.injuries,x=>x.team+'/'+x.name);
  unique(wire.moves,x=>x.date+'/'+x.team+'/'+x.action+'/'+x.players);
  assert(wire.injuries.every(p=>ids.has(p.team)&&p.name&&timestamp(p.date)&&Date.parse(p.date)<=Date.parse(wire.injuryAt)&&(!p.estimate||date(p.estimate))&&['Out','Day-To-Day'].includes(p.status)&&['OUT','OFS','GTD'].includes(p.fantasy)),'invalid ESPN status');
  const actions=['Signed','Waived','Re-signed','Acquired','Traded','Claimed','Converted','Assigned'];
  assert(wire.moves.every(p=>ids.has(p.team)&&date(p.date)&&p.date<=wire.movesAt.slice(0,10)&&actions.includes(p.action)&&typeof p.players==='string'),'invalid transaction');
  assert(wire.bio.every(p=>/^\d+$/.test(p.id)&&p.name&&ids.has(p.team)&&(p.birth===null||typeof p.birth==='string')),'invalid player bio');
}

export async function validateSeason(directory,manifest) {
  const raw=name=>readFile(resolve(directory,name+'.json'));
  const checked=async(name,digest)=>{
    assert(sha.test(digest),'missing digest for '+name);
    const buf=await raw(name);
    assert.equal(hash(buf),digest,'mixed snapshot '+name);
    return JSON.parse(buf);
  };
  const cat=manifest.seasonPreview;
  assert(cat&&cat.season===season&&date(cat.checkedAt)&&cat.through===cat.totalsThrough&&date(cat.through),'invalid season catalogue');
  assert.equal(manifest.playerStatsSource,'NBA verified boxes');
  assert.equal(manifest.playerStatsSeason,season);
  assert.equal(manifest.seasonDataSources[season].through,cat.through);
  assert.equal(manifest.seasonDataSources[season].advancedThrough,cat.advancedThrough);
  assert(date(cat.advancedThrough)&&cat.advancedThrough<=cat.through,'invalid possession coverage');
  checkSources(cat);
  const files=['season-styles','season-teams','season-contracts','season-wire','season-changes','game-details-2026-27','player-stats','team-stats','nba-schedule-2026-27','players','teams','season-units'];
  const archive=['daily','matchups','playtypes','team-playtypes'];
  const trusted={players:'players',teams:'teams',daily:'daily',matchups:'matchups',playerStats:'player-stats',teamStats:'team-stats',playtypes:'playtypes',teamPlaytypes:'team-playtypes'};
  for(const [field,name] of Object.entries(trusted)) assert.equal(manifest[field],name+'.json','unexpected filename '+field);
  assert.deepEqual(Object.keys(cat.files).sort(),files.concat(archive).sort(),'unexpected file inventory');
  const [styles,clubs,finance,wire,changes,boxes,players,teams,calendar,,teamDirectory,rated]=await Promise.all(files.map(f=>checked(f,cat.files[f])));
  for(const name of archive) {
    assert(sha.test(cat.files[name]),'missing digest for '+name);
    assert.equal(hash(await raw(name)),cat.files[name],'mixed snapshot '+name);
  }
  const ids=new Map(teamDirectory.map(x=>[x.abbreviation,x.id]));
  assert.equal(ids.size,30);
  for(const [k,v] of ids)assert.equal(clubs.codes[v],k);
  assert.equal(calendar.games.length,1230,'incomplete season calendar');
  unique(calendar.games,g=>g.id);
  for(const g of calendar.games)assert(nat(g.id)&&g.id>0&&date(g.dateET)&&ids.has(g.away)&&ids.has(g.home)&&g.home!==g.away,'invalid fixture');
  const dailyDigests=new Map();
  const complete=calendar.games.filter(g=>g.dateET<=cat.through).sort((a,b)=>b.dateET.localeCompare(a.dateET));
  assert.equal(complete[0].dateET,cat.through);
  assert.equal(Object.keys(boxes.games).length,complete.length);
  assert.equal(boxes.gamesUpdated,complete.length);
  const logged=new Map(),eligible=new Map(),events=[],verified=new Map();
  assert.equal(clubs.through,cat.advancedThrough);
  assert.equal(rated.through,cat.through);
  assert(complete.some(g=>g.dateET===cat.advancedThrough),'missing latest possession date');
  assert.deepEqual(rated.names,clubs.names);
  assert.deepEqual(rated.leaders,clubs.leaders);
  assert.deepEqual(Object.keys(rated.samples).sort(),[...ids.keys()].sort());
  for(const fixture of complete) {
    const b=boxes.games[fixture.id],abbr=[fixture.away,fixture.home];
    assert(b?.scheduleId===fixture.id&&b.gameId==='00226'+String(fixture.id).padStart(5,'0')&&b.status==='final','missing final '+fixture.id);
    assert(timestamp(b.updatedAt)&&/^\d+$/.test(b.espnEventId)&&nat(b.homeScore)&&nat(b.awayScore)&&b.homeScore!==b.awayScore,'invalid final metadata');
    assert(b.periods.length===2&&b.periods[0].length>=4&&b.periods[0].length===b.periods[1].length);
    if(b.source==='NBA official scorer report'){
      const key=fixture.dateET.replaceAll('-','');
      assert.equal(b.sourceUrl,'https://statsdmz.nba.com/pdfs/'+key+'/'+key+'_'+abbr.join('')+'_book.pdf','unexpected report URL');
      assert(sha.test(b.sourceSHA256)&&!b.boxFile,'invalid box source');
    }
    if(fixture.dateET>cat.advancedThrough){
      assert(b.source==='NBA official scorer report'&&b.hasPlays&&b.hasRotations&&b.timelineHash&&b.playReportSHA256===b.sourceSHA256,'additional finals require complete official reports');
    }
    unique(b.players,p=>p.playerId);
    const scores=[b.awayScore,b.homeScore];
    for(const [i,team] of abbr.entries()) {
      const rows=b.players.filter(p=>p.team===team);
      assert.equal(rows.filter(p=>p.starter).length,5,'expected five starters');
      assert(b.periods[i].every(nat)&&sum(b.periods[i])===scores[i],'period totals');
      assert.equal(sum(rows,p=>p.points),scores[i]);
      assert.equal(sum(rows,p=>p.plusMinus),5*(scores[i]-scores[1-i]));
    }
    for(const p of b.players) {
      assert(abbr.includes(p.team)&&/^[1-9]\d*$/.test(p.playerId)&&typeof p.starter==='boolean'&&Number.isInteger(p.plusMinus));
      assert(['points','assists','turnovers','rebounds','steals','blocks','fgm','fga','fg3m','fg3a','ftm','fta'].every(k=>nat(p[k])),'invalid box stat');
      assert(nat(p.fouls)&&nat(p.offensiveRebounds)&&nat(p.defensiveRebounds)&&p.rebounds===p.offensiveRebounds+p.defensiveRebounds);
      assert(p.fg3m<=p.fg3a&&p.fg3a<=p.fga&&p.fg3m<=p.fgm&&p.fgm<=p.fga&&p.ftm<=p.fta&&p.points===p.fgm*2+p.fg3m+p.ftm);
      if(!logged.has(p.playerId))logged.set(p.playerId,[]);
      logged.get(p.playerId).push(p);
      if(fixture.dateET<=cat.advancedThrough){
        if(!eligible.has(p.playerId))eligible.set(p.playerId,[]);
        eligible.get(p.playerId).push(p);
      }
    }
    if(b.timelineHash) {
      const name=String(fixture.id);
      assert(/^\d+$/.test(name));
      events.push(name+'.json');
      try {
        const ev=await checked('events/'+name,b.timelineHash);
        if(ev.playSource==='NBA PDF'){
          const key=fixture.dateET.replaceAll('-','');
          assert.equal(b.playReportUrl,'https://statsdmz.nba.com/pdfs/'+key+'/'+key+'_'+abbr.join('')+'_book.pdf');
          assert(sha.test(b.playReportSHA256),'missing report digest');
        }else assert(!b.playReportUrl&&!b.playReportSHA256);
        if(ev.lineupSource==='PBPStats'){
          assert.equal(ev.day,fixture.dateET,'lineup day mismatch');
          if(dailyDigests.has(ev.day))assert.equal(ev.dayHash,dailyDigests.get(ev.day).hash,'mixed daily lineups');
          if(dailyDigests.has(ev.day))assert.equal(ev.dayScope,dailyDigests.get(ev.day).scope,'mixed daily lineup types');
          dailyDigests.set(ev.day,{hash:ev.dayHash,scope:ev.dayScope});
        }
        checkEvents(ev,b,abbr);
        if(ev.lineupSource==='PBPStats')verified.set(fixture.id,ev.rotations);
      } catch(e){throw Error('game '+name+' '+e.message)}
    }else assert(!b.hasShots&&!b.hasRotations&&!b.hasPlays);
  }
  assert.deepEqual((await readdir(resolve(directory,'events'))).filter(f=>f.endsWith('.json')).sort(),events.sort(),'orphan event file');
  const rows=players.filter(p=>p.season===season);
  unique(rows,p=>p.playerId);
  assert.equal(rows.length,logged.size);
  assert.equal(rows.length,manifest.playerStatsRecordCount);
  for(const p of rows) {
    const games=logged.get(p.playerId);
    checkPossessions(p,eligible.get(p.playerId)??[]);
    assert.equal(games?.length,p.gamesPlayed);
    assert.equal(p.playerName,games[0].name);
    assert.equal(p.teamId,ids.get(games[0].team));
    assert.equal(p.teamAbbreviation,games[0].team);
    assert.deepEqual(p.teamCodes,[...new Set(games.map(x=>x.team))]);
    approx(p.minutesPerGame,sum(games,g=>sec(g.minutes))/60/games.length);
    const total=k=>sum(games,g=>g[k]);
    const fields={points:'points',rebounds:'rebounds',assists:'assists',steals:'steals',blocks:'blocks',fgm:'fieldGoalsMade',fga:'fieldGoalsAttempted',fg3m:'threePointersMade',fg3a:'threePointersAttempted',ftm:'freeThrowsMade',fta:'freeThrowsAttempted',turnovers:'turnovers',plusMinus:'plusMinus',offensiveRebounds:'offensiveRebounds',defensiveRebounds:'defensiveRebounds',fouls:'personalFouls'};
    for(const [k,metric] of Object.entries(fields)) {
      approx(p[metric+'PerGame'],total(k)/games.length);
      if(['points','rebounds','assists','fg3m'].includes(k))assert.equal(p[metric+'Total'],total(k));
    }
    for (const [m,k] of [['fieldGoal','fg'],['threePoint','fg3'],['freeThrow','ft']])assert.equal(p[m+'Percentage'],pct(total(k+'m'),total(k+'a')));
    assert.equal(p.trueShootingPercentage,pct(total('points'),2*(total('fga')+.44*total('fta'))));
    assert.equal(p.effectiveFieldGoalPercentage,pct(total('fgm')+.5*total('fg3m'),total('fga')));
  }
  assert(changes.added.every(id=>logged.has(id))&&changes.changed.every(id=>logged.has(id))&&changes.absent.every(id=>!logged.has(id)));
  assert.deepEqual(clubs.teamStats,teams.filter(p=>p.season===season));
  assert.equal(clubs.teamStats.length,30);
  for(const [ab,id] of ids) {
    const fixtures=complete.filter(g=>[g.home,g.away].includes(ab));
    const played=fixtures.filter(g=>g.dateET<=cat.advancedThrough);
    const team=clubs.teamStats.find(t=>t.teamId===id);
    assert.equal(team.gamesPlayed,played.length);
    checkTeamSample(rated.samples[ab],ab,fixtures,verified);
    const totals=clubs.footings[ab];
    for(const [side,key,field] of [['home','op','offensiveRating'],['away','dp','defensiveRating']]) {
      const pts=sum(played,g=>boxes.games[g.id][g[side]===ab?'homeScore':'awayScore']);
      approx(team[field],100*pts/totals[key]);
    }
    const units=clubs.lineups.filter(u=>u.team===ab);
    if(clubs.invalid[ab]){assert(!units.length);continue}
    assert(units.length>0,'missing lineups');
    unique(units,u=>[...u.ids].sort().join('-'));
    for(const k of ['sec','op','dp','pts','opp'])approx(sum(units,u=>u[k]),totals[k],.01);
  }
  for(const u of clubs.lineups)assert(ids.has(u.team)&&u.ids.length===5&&new Set(u.ids).size===5&&u.ids.every(id=>logged.has(id)&&clubs.names[id])&&[u.sec,u.op,u.dp,u.pts,u.opp].every(x=>finite(x)&&x>=0),'invalid season lineup');
  checkLeaders(clubs,new Map(rows.map(p=>[p.playerId,p.teamCodes])));
  unique(clubs.history,x=>x.team+x.season);
  for(let y=2015;y<=2025;y++){
    const group=clubs.history.filter(h=>h.season===y+'-'+(y-1999));
    const n=({2019:1059,2020:1080})[y]??1230;
    assert(group.length===30&&sum(group,x=>x.gp)===2*n&&sum(group,x=>x.w)===n&&group.every(h=>ids.has(h.team)&&nat(h.w)&&h.w<=h.gp&&h.off>0&&h.defense>0),'invalid history '+y);
  }
  checkPayroll(finance,ids);
  checkStyleSources(styles,cat);
  unique(styles.rows,x=>[x.playerId,x.teamId,x.playType,x.grouping].join('/'));
  for(const p of styles.rows){
    assert(logged.has(p.playerId)&&clubs.codes[p.teamId]&&p.season===season&&p.seasonType==='regular'&&['offensive','defensive'].includes(p.grouping)&&date(p.updatedAt));
    assert(finite(p.percentile)&&p.percentile>=0&&p.percentile<=1&&nat(p.totalPossessions)&&p.totalPossessions>0&&nat(p.totalPoints));
    approx(p.pointsPerPossession,p.totalPoints/p.totalPossessions,.000501);
    approx(p.possessions,p.totalPossessions/p.gamesPlayed,.050001);
  }
  assert.equal(styles.teams.length,ids.size*11,'incorrect team play type count');
  const types=new Set(styles.rows.map(row=>row.playType));
  assert.equal(types.size,11,'invalid number of play types');
  assert(styles.teams.every(row=>types.has(row.playType)),'unrecognized team play type');
  unique(styles.teams,x=>x.teamId+x.playType);
  for(const id of ids.values()){
    const adjusted=styles.teams.filter(x=>x.teamId===id);
    assert(adjusted.length===11&&adjusted.every(x=>(x.share===null||finite(x.share)&&x.share>=0&&x.share<=1)&&[x.attack,x.defense].every(n=>n===null||finite(n))));
    approx(sum(adjusted,x=>x.share??0),1);
  }
  checkWire(wire,ids,calendar,cat.checkedAt);
  const count=key=>Object.values(boxes.games).filter(b=>b[key]).length;
  assert.deepEqual(cat.counts,{plays:count('hasPlays'),shots:count('hasShots'),rotations:count('hasRotations'),finals:complete.length,appearances:sum(rows,r=>r.gamesPlayed),lineups:clubs.lineups.length,ratedGames:verified.size,ratedGroups:sum(Object.values(rated.samples),s=>s.units.length),leaderUnits:clubs.leaders.length,playtypes:styles.rows.length,contracts:finance.contracts.length,injuries:wire.official.length,transactions:wire.moves.length,bios:wire.bio.length,histories:clubs.history.length,estimates:wire.injuries.length});
  return new Set(logged.keys());
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const folder=resolve(process.argv[2]??'data');
  const manifest=JSON.parse(await readFile(resolve(folder,'manifest.json')));
  const players=await validateSeason(folder,manifest);
  console.log('Season validated',players.size,'players',manifest.seasonPreview.counts);
}
