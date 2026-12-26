"""Offline candidate builder. Reuse the last trusted base; no network, no live promotion.
Usage: python3 scripts/season_preview.py /path/to/source-cache /path/to/new-candidate /path/to/event-batch /path/to/availability-cache /path/to/new-final-reports
Dependencies: lxml, pypdf, duckdb, pdfplumber. Run validate-season-preview.mjs before adopting the candidate.
"""
import datetime as dt
import hashlib
import json
import re
import sys
import unicodedata
from functools import lru_cache
from collections import Counter
from pathlib import Path
from zoneinfo import ZoneInfo

from season_supplements import injury_report, payroll
from pypdf import PdfReader
from import_current_season_games import parse_boxscore
from season_reports import nba_game_shots, book_units, team_heaves, official_box, day_units, from_game_book, lineup_at_clock
from import_pbpstats_season import TEAM_NAMES, team_record

raw, out = map(Path, sys.argv[1:3])
if not __debug__ or out.resolve() == Path('data').resolve():
    raise ValueError('Build only in a staging directory with all checks enabled')
out.mkdir(exist_ok=True, parents=True)
read = lambda f: json.loads(f.read_text())
fresh = raw / 'recheck'
# A candidate can override a complete set of tracking-independent event files.
batch = Path(sys.argv[3]) if len(sys.argv)>3 else fresh
def get(f):
    directory = batch if f.startswith('tag-') else fresh if f.startswith('five') or f in ('pbp-success','pbp-team','injuries','trans') else raw
    return read(directory / (str(f)+'.json'))
data = lambda f: read(Path('data') / (f+'.json'))
def put(file, value):
    buf = json.dumps(value, ensure_ascii=False, separators=(',', ':'),allow_nan=False).encode()
    path = out / (file+'.json')
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_bytes(buf)
    return hashlib.sha256(buf).hexdigest()

def code(t):
    return {'WSH':'WAS','NY':'NYK','NO':'NOP','SA':'SAS','UTAH':'UTA','GS':'GSW','BRK':'BKN','CHO':'CHA','PHO':'PHX'}.get(t,t)

def norm(s):
    return re.sub('[^a-z0-9]', '',unicodedata.normalize('NFKD',s.lower()))

M=data('manifest')
timestamp=dt.datetime.fromtimestamp((fresh/'pbp-success.json').stat().st_mtime,dt.timezone.utc).isoformat()
season='2026-27'
# Keep recent final reports separate from the slower possession feed.
post=Path(sys.argv[5]) if len(sys.argv)>5 else raw/'post'
codes={t['abbreviation']:t['id'] for t in data('teams')}
byid={v:k for k,v in codes.items()}
calendar={g['id']:g for g in data('nba-schedule-2026-27')['games']}
lookup={(g['dateET'],g['away'],g['home']):i for i,g in calendar.items()}
assert len(lookup)==1230
crosswalk={str(e):str(n) for n,e in M['matchupPortraitIds']}
crosswalk.update({'4279143':'1642615','4683860':'1643595'})
scores=get('previous-game-details') if (raw/'previous-game-details.json').exists() else data('game-details-2026-27')
games=scores['games']
def summary_rows(summary):
    for team in summary['boxscore']['players']:
        ab=code(team['team']['abbreviation'])
        stats=team['statistics'][0]
        for row in stats['athletes']:
            if row.get('didNotPlay') or not row['stats']: continue
            x=row['athlete']
            pid=crosswalk.get(str(x['id']))
            fields=dict(zip(stats['keys'], row['stats']))
            yield ab,pid,x,fields,row.get('starter')

def official(i,summary):
    game=calendar[i]
    path=raw/'tmp'/'pdfs'/f'{i}.pdf'
    src=PdfReader(path).pages[0].extract_text().replace('−','-')
    assert 'FINAL BOX' in src and 'December 23, 2026' in src
    results=[]
    for ab,pid,x,z,starter in summary_rows(summary):
        assert pid, x['displayName']
        fg,three,ft=[list(map(int,z[key].split('-'))) for key in list(z)[2:5]]
        line=fg+three+ft+[int(z[k]) for k in ('offensiveRebounds','defensiveRebounds','rebounds','assists','fouls','steals','turnovers','blocks','plusMinus','points')]
        candidates=[]
        for match in re.finditer(r'(?m)^(\d+) (.+?) (\d{1,2}:\d\d) ([-+0-9 ]+)$',src):
            jersey,name,minutes,stats=match.groups()
            box=list(map(int,stats.split()))
            if len(box)==16 and box[-1]==line[-1] and ((jersey==x.get('jersey') and norm(x['displayName'])[:3] in norm(name)) or (line==box and norm(x['displayName'])[:5] in norm(name))):
                candidates.append((minutes,box))
        assert len(candidates)==1,(i,ab,x['displayName'],line,candidates)
        minutes,line=candidates[0]
        results.append(dict(name=x['displayName'],team=ab,playerId=pid,minutes=minutes,starter=starter,
            **dict(zip('fgm fga fg3m fg3a ftm fta offensiveRebounds defensiveRebounds rebounds assists fouls steals turnovers blocks plusMinus points'.split(),line))))
    return dict(gameId=f'00226{i:05d}',scheduleId=i,status='final',updatedAt=timestamp,players=results,
                awayScore=sum(p['points'] for p in results if p['team']==game['away']),
                homeScore=sum(p['points'] for p in results if p['team']==game['home']),
                source='NBA official scorer report',sourceSHA256=hashlib.sha256(path.read_bytes()).hexdigest(),
                sourceUrl=f"https://statsdmz.nba.com/pdfs/20261223/20261223_{game['away']}{game['home']}_book.pdf")

for b in get('pbp-games')['results']:
    i=lookup[b['Date'],b['AwayTeamAbbreviation'],b['HomeTeamAbbreviation']]
    if str(i) in games: continue
    gid=b['GameId']
    assert i==int(gid[5:])
    game=parse_boxscore(gid,get('box-'+gid))
    assert game['awayScore']==b['AwayPoints'] and game['homeScore']==b['HomePoints']
    games[str(i)]=dict(game,scheduleId=i,updatedAt=timestamp,source='PBPStats get-game-stats API')
for e in get('espn-23')['events']:
    s=get('summ-'+e['id'])
    tm={v['homeAway']:code(v['team']['abbreviation']) for v in e['competitions'][0]['competitors']}
    idx=lookup['2026-12-23',tm['away'],tm['home']]
    games[str(idx)]=official(idx,s)
assert len(games)==452
print('Verified', len(games), 'finals',sum(len(g['players']) for g in games.values()),'appearances')

def elapsed(q, clock):
    m, _, s = clock.rpartition(':')
    left = int(m or '0') * 60 + float(s)
    if not 0 <= left <= (720 if q <= 4 else 300):
        raise ValueError(clock)
    return 720*min(q,4) + 300*max(0,q-4) - left

@lru_cache(maxsize=8)
def units_for_day(day):
    file=raw/('rot'+day+'.json')
    expected=[g[key] for g in calendar.values() if day==g['dateET'] for key in ('away','home')]
    if len(expected)!=len(set(expected)):raise ValueError('Multiple games in one day')
    rows=read(file)['multi_row_table_data'] if file.exists() else []
    if rows and len(rows)<500:
        return rows,hashlib.sha256(file.read_bytes()).hexdigest(),'league'
    # On busy days the league query ends after the first 500 units. Use
    # complete individual team exports from the same day, never partial totals.
    combined=[]
    hasher=hashlib.sha256()
    for team in sorted(expected):
        part=raw/f'units-{day}-{team}.json'
        if not part.exists():continue
        values=read(part)['multi_row_table_data']
        if not values or not all(v['TeamId']==codes[team] for v in values):
            raise ValueError('Incorrect team in split lineup source')
        combined.extend(values)
        hasher.update(part.read_bytes())
    return combined,hasher.hexdigest(),'team'

def rotations(summary, teams, box):
    # Record only complete games. A missing substitution invalidates the entire reconstruction.
    five = {ab:{p for (club,p),row in box.items() if club==ab and row.get('starter')} for ab in teams}
    if any(len(ids)!=5 for ids in five.values()): return []
    units = {}
    def record(duration, score):
        for k,ab in enumerate(teams):
            ids=tuple(sorted(five[ab]))
            row=units.setdefault((ab,ids),dict(team=ab,ids=ids,sec=0,margin=0))
            row['sec']+=duration
            row['margin']+=score*(-1 if k else 1)
    now = margin = 0
    for event in summary['plays']:
        net=event['awayScore']-event['homeScore']
        sub=event.get('type',{}).get('text')=='Substitution'
        if net==margin and not sub: continue
        end=elapsed(event['period']['number'],event['clock']['displayValue'])
        if end < now: return []
        record(end-now,net-margin)
        now,margin=end,net
        if sub:
            pair=[crosswalk.get(p['athlete']['id']) for p in event.get('participants',[])]
            if len(pair)!=2 or not all(pair): return []
            add,drop=pair
            ab=next((club for club in teams if drop in five[club]),None)
            if not ab or (ab,add) not in box or add in five[ab]:return []
            five[ab].remove(drop)
            five[ab].add(add)
    duration=elapsed(len(summary['header']['competitions'][0]['competitors'][0]['linescores']),'0')
    if now>duration:return []
    record(duration-now,0)
    return verify_stints(units,box)

def verify_stints(units,box):
    for (_,pid),p in box.items():
        stints=[u for u in units.values() if pid in u['ids']]
        minutes=p['minutes']
        target=float(minutes)*60 if ':' not in minutes else sum(int(v)*k for v,k in zip(minutes.split(':'),(60,1)))
        if abs(sum(u['sec'] for u in stints)-target)>(30.1 if ':' not in minutes else 2):return []
        if p['plusMinus'] is None or p['plusMinus']!=sum(u['margin'] for u in stints):return []
    return [dict(u,sec=round(u['sec'],1)) for u in units.values() if u['sec'] or u['margin'] or any(u.get(k) for k in ('pts','opp','op','dp'))]

for game in games.values():
    for key in ['periods','espnEventId','timelineHash','hasPlays','hasShots','hasRotations','playReportUrl','playReportSHA256']:
        game.pop(key,None)

from collections import defaultdict
import duckdb

artifacts={}
def release(tag,filename):
    folder=raw/'extras' if tag=='nba_stats_lineups' else batch
    metadata=read(folder/(tag+'.json')) if folder!=batch else get('tag-'+tag)
    asset,=[x for x in metadata['assets'] if x['name']==filename]
    f=folder/filename
    assert asset['browser_download_url']==f"https://github.com/sportsdataverse/sportsdataverse-data/releases/download/{tag}/{filename}"
    assert dt.datetime.fromisoformat(asset['updated_at'].replace('Z','+00:00')) <= dt.datetime.now(dt.timezone.utc)
    assert f.stat().st_size==asset['size']
    assert asset['digest']=='sha256:'+hashlib.sha256(f.read_bytes()).hexdigest()
    artifacts[filename]=dict(updatedAt=asset['updated_at'],url=asset['browser_download_url'],sha256=asset['digest'][7:])
    return f

def verified_plays():
    db=duckdb.connect()
    for stem,tag in [('nba_play_by_play','pbp'),('nba_lineups','game_lineups'),('shots','shots')]:
        db.read_parquet(str(release('nba_stats_'+tag,stem+'_2027.parquet'))).create_view(stem)
    shots=defaultdict(list)
    for gid,q,ab,pid,x,y,result,v in db.execute("""
        select game_id,period,team_tricode,person_id,x_legacy,y_legacy,shot_result,shot_value
        from shots where season_type_id='2' order by game_id,period""").fetchall():
        i=int(gid[5:])
        if gid!=games[str(i)]['gameId'] or ab not in (calendar[i]['home'],calendar[i]['away']):continue
        shots[i].append([q,int(ab==calendar[i]['home']),str(pid),round(25+x/10,1),y/10,int(result=='Made'),v])
    events=defaultdict(list)
    rows=db.execute("""
        select game_id,order_index,period,seconds_remaining,score_away,score_home,person_id,is_free_throw,
               away_player_1,away_player_2,away_player_3,away_player_4,away_player_5,
               home_player_1,home_player_2,home_player_3,home_player_4,home_player_5
        from nba_play_by_play join nba_lineups using(game_id,order_index,period,action_number)
        order by game_id,order_index""")
    while block:=rows.fetchmany(4000):
        for gid,*row in block:events[gid].append(row)
    db.close()
    return shots,events

def official_events(b,teams,roster,raw_events):
    scores=[0,0]
    stints={}
    points=Counter()
    clock=0
    plays=[]
    quarters=[[0]*len(q) for q in b['periods']]
    complete=True
    for index,(order,q,left,a,h,pid,free,*ten) in enumerate(raw_events):
        if order!=index or not 1<=q<=len(quarters[0]) or left is None:return [],[]
        now=720*min(q,4)+max(0,q-4)*300-left
        if now<clock:complete=False
        new=[int(a),int(h)] if a and h else scores
        delta=[x-y for x,y in zip(new,scores)]
        if min(delta)!=0 or max(delta)>4:return [],[]
        if new!=scores:
            k=delta.index(max(delta))
            quarters[k][q-1]+=delta[k]
            player=str(pid)
            if (teams[k],player) not in roster:return [],[]
            points[player]+=delta[k]
            minutes,sec=divmod(left,60)
            display=f'{int(minutes)}:{int(sec):02}' if int(sec)==sec else f'{int(minutes)}:{sec:04.1f}'
            plays.append([q,display,*new,player])
        if now!=clock or new!=scores:
            for k,ab in enumerate(teams):
                ids=tuple(sorted(map(str,ten[k*5:k*5+5])))
                if len(set(ids))!=5 or not all((ab,pid) in roster for pid in ids):
                    complete=False
                    continue
                unit=stints.setdefault((ab,ids),dict(team=ab,ids=ids,sec=0,margin=0))
                unit['sec']+=now-clock
                unit['margin']+=delta[k]-delta[1-k]
        scores=new
        clock=now
    if quarters!=b['periods'] or any(points[pid]!=p['points'] for (_,pid),p in roster.items()):return [],[]
    if not complete or clock!=elapsed(len(quarters[0]),'0'):return plays,[]
    return plays,verify_stints(stints,roster)

def verified_boxes():
    name='player_boxscores_2027.parquet'
    boxes=duckdb.read_parquet(str(release('nba_stats_player_boxscores',name)))
    clubs=defaultdict(list)
    for rec in boxes.filter("season_type_id='2' and minutes!=''").fetchall():
        p=dict(zip(boxes.columns,rec))
        clubs[p['game_id']].append(p)
    assert len(clubs)==len(games)
    for gid,rows in clubs.items():
        b=games[str(int(gid[5:]))]
        assert b['gameId']==gid
        players={p['playerId']:p for p in b['players']}
        assert len(players)==len(rows)==len({x['person_id'] for x in rows})
        margin_ok=True
        for side,opp in [('home','away'),('away','home')]:
            subset=[r for r in rows if r['side']==side]
            assert sum(r['points'] for r in subset)==b[side+'Score']
            if sum(r['plus_minus_points'] for r in subset)!=5*(b[side+'Score']-b[opp+'Score']):margin_ok=False
            assert sum(bool(r['position']) for r in subset)==5
        if not margin_ok:
            # Reject the entire revision if one side does not balance. Keep the checked baseline.
            for side,opp in [('home','away'),('away','home')]:
                ab=calendar[b['scheduleId']][side]
                assert sum(p['plusMinus'] for p in players.values() if p['team']==ab)==5*(b[side+'Score']-b[opp+'Score'])
            print('Maintaining prior box for',gid)
            continue
        if b.get('source')=='NBA official scorer report':
            for x in rows:
                p=players[str(x['person_id'])]
                assert p['team']==x['team_tricode']
                if 'offensiveRebounds' not in p and p['rebounds']==x['rebounds_total']:
                    p.update(offensiveRebounds=x['rebounds_offensive'],defensiveRebounds=x['rebounds_defensive'])
                p.setdefault('fouls',x['fouls_personal'])
            continue
        for x in rows:
            p=players[str(x['person_id'])]
            assert x['team_tricode']==p['team'] and x['points']==2*x['field_goals_made']+x['three_pointers_made']+x['free_throws_made']
            p.update(dict(zip('points assists rebounds steals blocks fgm fga fg3m fg3a ftm fta turnovers plusMinus offensiveRebounds defensiveRebounds fouls minutes'.split(),
                (x[k] for k in 'points assists rebounds_total steals blocks field_goals_made field_goals_attempted three_pointers_made three_pointers_attempted free_throws_made free_throws_attempted turnovers plus_minus_points rebounds_offensive rebounds_defensive fouls_personal minutes'.split()))))
            # Source occasionally rounds fractional seconds to :60. Carry without changing duration.
            if p['minutes'].endswith(':60'):p['minutes']=str(int(p['minutes'][:-3])+1)+':00'
            p['starter']=bool(x['position'])
        b.update(source='NBA Stats API LeagueGameLog',boxFile=name,updatedAt=artifacts[name]['updatedAt'])

verified_boxes()

nba_shots,nba_pbp=verified_plays()
extra_reports={}
report_dates=[]
directory_names={p['id']:p['name'] for p in data('players')}
for card in sorted(post.glob('espn-*.json')):
    for e in read(card)['events']:
        if not e['status']['type']['completed']:
            raise ValueError('Scoreboard includes an unfinished game')
        s=read(post/('summ-'+e['id']+'.json'))
        c=s['header']['competitions'][0]
        sides={x['homeAway']:x for x in c['competitors']}
        day=dt.datetime.fromisoformat(c['date'].replace('Z','+00:00')).astimezone(ZoneInfo('America/New_York')).date().isoformat()
        assert c['id']==e['id'] and c['status']['type']['completed']
        away,home=[code(sides[k]['team']['abbreviation']) for k in ['away','home']]
        i=lookup[day,away,home]
        assert str(i) not in games
        pdf=post/f'{i}.pdf'
        stamp=dt.datetime.fromtimestamp(pdf.stat().st_mtime,dt.timezone.utc).isoformat()
        assert stamp>=c['date'][:10]
        table=[]
        for ab,pid,person,stats,starter in summary_rows(s):
            assert pid and isinstance(starter,bool)
            name=person['displayName']
            # Match the NBA suffix via the already approved ID crosswalk.
            if pid=='1626171' and name=='Bobby Portis':
                assert directory_names[pid]=='Bobby Portis Jr.'
                name=directory_names[pid]
            table.append(dict(playerId=pid,name=name,starter=starter,team=ab,points=int(stats['points'])))
        assert len({p['playerId'] for p in table})==len(table)>0
        for row in e['competitions'][0]['competitors']:
            side=sides[row['homeAway']]
            assert row['team']['id']==side['team']['id'] and row['score']==side['score']
        games[str(i)]=dict(gameId=f'00226{i:05d}',scheduleId=i,status='final',updatedAt=stamp,players=table,
            awayScore=int(sides['away']['score']),homeScore=int(sides['home']['score']))
        extra_reports[i]=pdf
        report_dates.append((stamp,s))
upload_time=max([timestamp]+[date for date,_ in report_dates])
through=max(calendar[int(i)]['dateET'] for i in games)
assert {int(i) for i in games}=={i for i,v in calendar.items() if v['dateET']<=through}

def enrich(s):
    c=s['header']['competitions'][0]
    sides={x['homeAway']:x for x in c['competitors']}
    teams=[code(sides[k]['team']['abbreviation']) for k in ['away','home']]
    day=dt.datetime.fromisoformat(c['date'].replace('Z','+00:00')).astimezone(ZoneInfo('America/New_York')).date()
    i=lookup.get((str(day),*teams))
    if not i or str(i) not in games or not c['status']['type']['completed']: return
    b=games[str(i)]
    expected=[b['awayScore'],b['homeScore']]
    quarters=[[int(y['displayValue']) for y in sides[k]['linescores']] for k in ['away','home']]
    if [sum(q) for q in quarters]!=expected or len(quarters[0])!=len(quarters[1]): return
    b.update(periods=quarters,espnEventId=c['id'])
    # These games either failed the league archive's box/minute audit or
    # could not be reconciled with the complete rotations. Take whole reports.
    book_pages=None
    if i in extra_reports or i in {9,36,118,129,142,206,231,259,264,332,423,424,1219}:
        pdf=extra_reports.get(i,raw/'extras'/f'{i}.pdf')
        if not pdf.exists():pdf=raw/'tmp'/'pdfs'/f'{i}.pdf'
        book_pages=[page.extract_text() for page in PdfReader(pdf).pages]
        players=official_box(book_pages[0],calendar[i],b,TEAM_NAMES)
        key=calendar[i]['dateET'].replace('-','')
        b.update(players=players,source='NBA official scorer report',updatedAt=b['updatedAt'] if i in extra_reports else timestamp,
            sourceSHA256=hashlib.sha256(pdf.read_bytes()).hexdigest(),
            sourceUrl=f"https://statsdmz.nba.com/pdfs/{key}/{key}_{teams[0]}{teams[1]}_book.pdf")
        b.pop('boxFile',None)
    roster={(p['team'],p['playerId']):p for p in b['players']}
    for team,pid,x,z,starter in summary_rows(s):
        p=roster.get((team,pid))
        if not p or p['points']!=int(z['points']) or b.get('boxFile') or book_pages is not None: continue
        if not p['minutes'] and z['minutes'].isdigit(): p['minutes']=z['minutes']
        if isinstance(starter,bool): p['starter']=starter
        if b.get('source')=='NBA official scorer report':continue
        if p['rebounds']==int(z['rebounds']):
            p.update(offensiveRebounds=int(z['offensiveRebounds']),defensiveRebounds=int(z['defensiveRebounds']))
        p['fouls']=int(z['fouls'])
    # Never infer bench membership when the starting five couldn't be verified.
    for team in teams:
        group=[p for p in b['players'] if p['team']==team]
        if sum(p.get('starter') is True for p in group)!=5:
            for p in group:p.pop('starter',None)
    nba_events,units=official_events(b,teams,roster,nba_pbp.get(b['gameId'],[]))
    plays=[]; last=[0,0]; splits=[[0]*len(q) for q in quarters];shots=[]
    shot_page=raw/'attempts'/f'{i}.html'
    use_game_page=shot_page.exists() and book_pages is not None
    team_shots=team_heaves(book_pages,teams,TEAM_NAMES,s['plays'],{v['team']['id']:code(v['team']['abbreviation']) for v in sides.values()}) if i in extra_reports or use_game_page else {}
    for play_index,p in enumerate(s.get('plays',[])):
        q=p['period']['number']
        if not (1<=q<=len(quarters[0])):break
        current=[p['awayScore'],p['homeScore']]
        delta=[a-b for a,b in zip(current,last)]
        if min(delta)<0 or max(delta)>4 or min(delta)>0:break
        shooter=(p.get('participants') or [{}])[0].get('athlete',{}).get('id')
        pid=crosswalk.get(shooter)
        if current!=last:
            side=delta.index(max(delta))
            splits[side][q-1]+=max(delta)
            clock=p['clock']['displayValue']
            if ':' not in clock:
                assert 0<=float(clock)<60
                clock=f'0:{float(clock):04.1f}'
            plays.append([q,clock,*current,pid if (teams[side],pid) in roster else None])
        pos=p.get('coordinate',{})
        if play_index in team_shots:
            assert current==last
        elif p.get('shootingPlay') and p.get('pointsAttempted') in (2,3) and pid and all(isinstance(pos.get(k), (int,float)) for k in ['x','y']):
            side=next((j for j,t in enumerate(teams) if (t,pid) in roster),None)
            if side is not None and 0<=pos['x']<=50 and -6<=pos['y']<=94:
                shots.append([q,side,pid,pos['x'],pos['y'],int(p['scoringPlay']),p['pointsAttempted']])
        last=current
    if nba_events:
        plays=nba_events
    elif last!=expected or splits!=quarters: plays=[]
    else:
        # Score revisions may leave the final correct but the scorer unknown.
        tally=Counter()
        prev=0
        for _,_,a,h,pid in plays:
            tally[pid]+=a+h-prev
            prev=a+h
        if any(tally[pid]!=p['points'] for (_,pid),p in roster.items()):
            plays=[]
    if nba_shots.get(i):shots=nba_shots[i]
    # Require exact makes and attempts for every shooter, including 3s.
    for (t,pid),row in roster.items():
        a=[v for v in shots if v[2]==pid]
        th=[v for v in a if v[-1]==3]
        if [len(a),sum(v[-2] for v in a),len(th),sum(v[-2] for v in th)]!=[row['fga'],row['fgm'],row['fg3a'],row['fg3m']]:
            shots=[];break
    if any((teams[x[1]],x[2]) not in roster for x in shots):shots=[]
    game_book=extra_reports.get(i,raw/'extras'/f'{i}.pdf')
    score_source='NBA' if nba_events else 'ESPN'
    if (not plays or i in extra_reports) and game_book.exists():
        plays,url,digest=from_game_book(game_book,calendar[i],b)
        b.update(playReportUrl=url,playReportSHA256=digest)
        score_source='NBA PDF'
    lineups=units or rotations(s,teams,roster)
    unit_source='NBA' if units else 'ESPN'
    if not lineups and plays:
        lineups=lineup_at_clock(nba_pbp.get(b['gameId'],[]),teams,roster,elapsed(len(quarters[0]),'0'),verify_stints,plays)
        if lineups:unit_source='NBA clock'
    rows,digest,scope=units_for_day(calendar[i]['dateET'])
    valid=day_units(rows,teams,codes,b,verify_stints) if rows else []
    provenance={'teamShots':list(team_shots.values())} if team_shots else {}
    shot_source='NBA' if i in nba_shots else 'ESPN'
    if use_game_page:
        if score_source!='NBA PDF' or b['playReportSHA256']!=b['sourceSHA256']:
            raise ValueError('Updated shot coordinates need a matching final scorer report')
        page=shot_page.read_bytes()
        shots=nba_game_shots(page.decode(),calendar[i],b,codes,plays,team_shots.values())
        url='https://www.nba.com/game/'+'-vs-'.join(t.lower() for t in teams)+'-'+b['gameId']+'/play-by-play'
        shot_source='NBA.com'
        provenance.update(shotUrl=url,shotSHA256=hashlib.sha256(page).hexdigest(),teamAttemptCount=len(team_shots))
    if valid:
        lineups=valid
        unit_source='PBPStats'
        provenance.update(dayHash=digest,dayScope=scope,day=calendar[i]['dateET'])
    if not lineups and book_pages is not None:
        lineups=book_units(book_pages,calendar[i],b,verify_stints)
        if not lineups:raise ValueError('Unverified scorer report rotations '+str(i))
        unit_source='NBA report'
    if team_shots and not shots:raise ValueError('Team heaves did not resolve the box score')
    if not (lineups or shots or plays):return
    b.update(hasRotations=bool(lineups),hasShots=bool(shots),hasPlays=bool(plays))
    b['timelineHash']=put(f'events/{i}',dict(gameId=b['gameId'],plays=plays,shots=shots,rotations=lineups,playSource=score_source,shotSource=shot_source,lineupSource=unit_source,**provenance))

for f in sorted(raw.glob('summ-*.json')):
    enrich(read(f))
for _,s in report_dates:enrich(s)
assert all('periods' in b for b in games.values())
scores.update(gamesUpdated=len(games),updatedAt=upload_time)
print('Periods, plays, shots, rotations',*[sum(bool(b.get(k)) for b in games.values()) for k in ['periods','hasPlays','hasShots','hasRotations']])
put('game-details-2026-27',scores)

def ratings():
    # Compute both directions from the same game logs, including the shortened seasons.
    rows=[]
    for y in range(2015,2026):
        a=get(f'hist{y}')['results']
        assert len(a)==len({p['GameId'] for p in a})=={2019:1059,2020:1080}.get(y,1230)
        for ab in codes:
            sample=[(p,side,other) for p in a for side,other in [('Home','Away'),('Away','Home')] if p[side+'TeamAbbreviation']==ab]
            def total(k):
                return sum(p[side+k] for p,side,_ in sample)
            assert len(sample)==(72 if y==2020 else 82) or (y==2019 and 64<=len(sample)<=75)
            assert all(p[side+'Possessions']>0 and p[side+'Points']!=p[opp+'Points'] for p,side,opp in sample)
            rows.append(dict(season=f'{y}-{y-1999}',team=ab,gp=len(sample),
                w=sum(p[side+'Points']>p[opp+'Points'] for p,side,opp in sample),
                off=100*total('Points')/total('Possessions'),
                defense=100*sum(p[opp+'Points'] for p,_,opp in sample)/sum(p[opp+'Possessions'] for p,_,opp in sample)))
    return rows
history=ratings()
players=get('pbp-success')['multi_row_table_data']
teams=get('pbp-team')['multi_row_table_data']
lookupStats={v['EntityId']:v for v in players}
assert len(players)==len(lookupStats)
logs=read(fresh/'pbp-games.json')['results']
advanced_through=max(v['Date'] for v in logs)
assert len(teams)==30 and sum(x['GamesPlayed'] for x in teams)==2*len(logs)
assert len(logs)==len({x['GameId'] for x in logs})
assert {x['GameId'] for x in logs}=={b['gameId'] for b in games.values() if calendar[b['scheduleId']]['dateET']<=advanced_through}
assert {i for i,v in calendar.items() if advanced_through<v['dateET']<=through}==extra_reports.keys()
assert advanced_through<=through
byPlayer=defaultdict(list)
byTeam=defaultdict(list)
opponent=Counter()
gamesByClub=Counter()
for row in sorted(logs,key=lambda x:x['Date'],reverse=True):
    idx=lookup[row['Date'],row['AwayTeamAbbreviation'],row['HomeTeamAbbreviation']]
    b=games[str(idx)]
    assert b['gameId']==row['GameId']
    for side,other in [('away','home'),('home','away')]:
        club=calendar[idx][side]
        gamesByClub[club]+=1
        opponent[club]+=b[other+'Score']
    for p in b['players']:
        byPlayer[p['playerId']].append(p)
        byTeam[p['team']].append(p)
rated_logs={pid:list(rows) for pid,rows in byPlayer.items()}
for i in sorted(extra_reports,key=lambda i:calendar[i]['dateET']):
    for p in games[str(i)]['players']:
        byPlayer[p['playerId']].insert(0,p)

def seconds(m):
    if ':' not in m:return float(m)*60
    a,b=m.split(':')
    return int(a)*60+float(b)
def ratio(a,b):
    return a/b if b else None
def shooting(rows):
    made,attempts,threes,ft,pts=(sum(p[k] for p in rows) for k in ('fgm','fga','fg3m','fta','points'))
    return dict(effectiveFieldGoalPercentage=ratio(made+.5*threes,attempts),
                trueShootingPercentage=ratio(pts,2*(attempts+.44*ft)))
teamStats=[]
for x in teams:
    team=team_record(x,timestamp)
    ab=byid[team['teamId']]
    assert team['gamesPlayed']==gamesByClub[ab]
    team.update(offensiveRating=100*sum(p['points'] for p in byTeam[ab])/x['OffPoss'],
        defensiveRating=100*opponent[ab]/x['DefPoss'],**shooting(byTeam[ab]))
    teamStats.append(team)
playerStats=[]
for pid,rows in sorted(byPlayer.items()):
    ab=rows[0]['team']
    n=len(rows)
    p=dict(playerId=pid,playerName=rows[0]['name'],season=season,seasonType='regular',
        teamId=codes[ab],teamAbbreviation=ab,teamCodes=list(dict.fromkeys(r['team'] for r in rows)),
        gamesPlayed=n,minutesPerGame=sum(seconds(r['minutes']) for r in rows)/60/n,updatedAt=upload_time,**shooting(rows))
    total=lambda k:sum(r[k] for r in rows)
    for src,dst in zip('points rebounds assists steals blocks turnovers fgm fga fg3m fg3a ftm fta plusMinus offensiveRebounds defensiveRebounds fouls'.split(),
            'points rebounds assists steals blocks turnovers fieldGoalsMade fieldGoalsAttempted threePointersMade threePointersAttempted freeThrowsMade freeThrowsAttempted plusMinus offensiveRebounds defensiveRebounds personalFouls'.split()):
        if all(r.get(src) is not None for r in rows):p[dst+'PerGame']=total(src)/n
        if dst in ['points','rebounds','assists','threePointersMade']:p[dst+'Total']=total(src)
    p.update(fieldGoalPercentage=ratio(total('fgm'),total('fga')),threePointPercentage=ratio(total('fg3m'),total('fg3a')),
             freeThrowPercentage=ratio(total('ftm'),total('fta')))
    x=lookupStats.get(pid)
    tracked=rated_logs.get(pid,[])
    if x and x['GamesPlayed']==len(tracked) and tracked:
        if x.get('OffPoss'):
            labels=['points','rebounds','assists','steals','blocks','turnovers','fgm','fga','fg3m','fg3a','ftm','fta']
            p['possessions']=x['OffPoss']
            p['ratedGames']=len(tracked)
            p['ratedTotals']=[sum(r[k] for r in tracked) for k in labels]
        if x.get('Usage') is not None:p['usagePercentage']=x['Usage']/100
    playerStats.append(p)
assert set(lookupStats)<=set(byPlayer)
print('Verified season players',len(playerStats))
old=get('previous-player-stats') if (raw/'previous-player-stats.json').exists() else data('player-stats')
before={x['playerId']:x for x in old if x['season']==season}
after={x['playerId']:x for x in playerStats}
changes={k:sorted(ids) for k,ids in [('added',after.keys()-before.keys()),('absent',before.keys()-after.keys()),('changed',{i for i in after.keys() & before.keys() if any(after[i].get(k)!=before[i].get(k) for k in after[i] if k not in ['updatedAt','possessions'])})]}
print('Player diff', {k:len(a) for k,a in changes.items()})
pa=[x for x in old if x['season']!=season]+playerStats
ta=[x for x in data('team-stats') if x['season']!=season]+teamStats
put('player-stats',pa)
put('team-stats',ta)
M.update(seasonRefreshMode='verified-cache',playerStatsSeasonSourceUpdatedAt=upload_time,teamStatsSeasonSourceUpdatedAt=timestamp,
    playerStatsRecordCount=len(playerStats),playerStatsSource="NBA verified boxes",playerStatsFileRecordCount=len(pa),teamStatsRecordCount=len(ta),seasonDataVersion=season+'-boxes-'+through)
M['seasonDataSources'][season].update(playerRows=len(playerStats),provider='NBA verified boxes + PBPStats',updatedAt=upload_time,through=through,advancedThrough=advanced_through)
M['coverage']=M['coverage'].split(' · 2026-27')[0]+f' · 2026-27 NBA boxes through {through}, possessions through {advanced_through}'

gameDirectory={p['playerId']:p['name'] for x in games.values() for p in x['players']}
lineups=[]
footings={}
invalid={}
for team in teams:
    tid=team['TeamId']
    group=get('five'+tid)['multi_row_table_data']
    assert group and all(row['TeamId']==tid for row in group)
    fields=['SecondsPlayed','OffPoss','DefPoss','Points','OpponentPoints']
    footings[byid[tid]]=dict(zip(['sec','op','dp','pts','opp'],[team[k] for k in fields]))
    for k in fields:
        assert abs(sum(p.get(k,0) for p in group)-team[k])<0.01,(tid,k)
    if any(len(set(p['EntityId'].split('-')))!=5 or len(p['EntityId'].split('-'))!=5 for p in group):
        invalid[byid[tid]]='invalid_five'
        continue
    for p in group:
        ids=p['EntityId'].split('-')
        assert all(k in after or k in gameDirectory for k in ids)
        lineups.append(dict(team=byid[tid],ids=ids,**dict(zip(['sec','op','dp','pts','opp'],[p.get(k,0) for k in fields]))))
print('Verified lineup teams',30-len(invalid),'excluded', invalid)

def audited_units():
    # Use the same full-game samples on both sides. No per-possession
    # extrapolation from a scorer's report or incomplete leaderboard.
    result={ab:dict(included=[],excluded=[],units={}) for ab in codes}
    for i in sorted(map(int,games)):
        entry=calendar[i]
        event=read(out/'events'/f'{i}.json')
        assert event['gameId']==games[str(i)]['gameId']
        rated=event['lineupSource']=='PBPStats'
        for side,other in [('away','home'),('home','away')]:
            team=result[entry[side]]
            if rated:
                team['included'].append(i)
            else:
                team['excluded'].append(dict(id=i,date=entry['dateET'],opponent=entry[other]))
        if not rated: continue
        for shift in event['rotations']:
            ids=sorted(shift['ids'])
            ab=shift['team']
            uid='-'.join(ids)
            row=result[ab]['units'].setdefault(uid,dict(team=ab,ids=ids,sec=0,op=0,dp=0,pts=0,opp=0))
            assert len(set(ids))==len(ids)==5 and round(shift['sec']*10)==shift['sec']*10
            row['sec']+=round(shift['sec']*10)
            for key in ('op','dp','pts','opp'):
                row[key]+=shift[key]
    for ab,team in result.items():
        assert len(team['included'])>0 and len(team['included'])+len(team['excluded'])==sum(ab in (calendar[int(i)]['home'],calendar[int(i)]['away']) for i in games)
        team['units']=[v for _,v in sorted(team['units'].items())]
        for row in team['units']:row['sec']/=10
    return result

rated_units=audited_units()
rated_games=sum(len(r['included']) for r in rated_units.values())//2
rated_groups=sum(len(r['units']) for r in rated_units.values())
print('Audited sample',rated_games,'games',rated_groups,'five-player units')
# A truncated NBA advanced leaderboard may be useful where a complete team
# cannot be reconciled. It stays in its own table, never in on/off products.
leaders=[]
table=duckdb.read_parquet(str(release('nba_stats_lineups','lineups_2027.parquet')))
for rec in table.filter("season_type='regular-season' and measure_type='advanced' and per_mode='totals'").fetchall():
    item=dict(zip(table.columns,rec))
    ab=item['team_abbreviation']
    if ab not in invalid:continue
    ids=item['group_id'].strip('-').split('-')
    assert item['group_set']=='Lineups' and item['season']==2027 and str(item['team_id'])==codes[ab]
    assert len(ids)==len(set(ids))==5 and all(ab in after[pid]['teamCodes'] for pid in ids)
    assert item['gp']==item['w']+item['l'] and item['poss']>0 and item['min']>0
    assert abs(item['off_rating']-item['def_rating']-item['net_rating'])<=.101
    leaders.append(dict(team=ab,ids=ids,gp=item['gp'],minutes=item['min'],poss=item['poss'],
                      off=item['off_rating'],defense=item['def_rating'],net=item['net_rating']))
print('Independent partial NBA lineup table',len(leaders))

def playtypes():
    # Verify totals, per-game exports and stable identities before combining any categories.
    keys=('player_id','team_id','play_type','type_grouping')
    key=lambda row:tuple(row[k] for k in keys)
    types=[]
    tag='nba_stats_synergy'
    exports=[x['name'] for x in get('tag-'+tag)['assets'] if x['name'].endswith('_totals_2027.parquet')]
    assert len(exports)==18
    def rows(name):
        x=duckdb.read_parquet(str(release(tag,name)))
        return [dict(zip(x.columns,r)) for r in x.fetchall()]
    for filename in sorted(exports):
        a=rows(filename)
        b=rows(filename.replace('totals','pergame'))
        by_player={key(row):row for row in b}
        assert len(a)==len(by_player)==len(b)==len(set(map(key,a)))>0
        for p in a:
            q=by_player[key(p)]
            pid=str(p['player_id'])
            team=str(p['team_id'])
            assert p['season_id']==q['season_id']=='22026' and pid in after and codes[p['team_abbreviation']]==team
            assert p['gp']==q['gp']>0 and p['poss']>0 and p['ppp']==q['ppp'] and p['percentile']==q['percentile']
            assert abs(p['pts']/p['poss']-p['ppp'])<=0.000501
            assert all(abs(p[k]/p['gp']-q[k])<=.050001 for k in ('poss','pts','fgm','fga'))
            assert 0<=p['percentile']<=1
            types.append(dict(playerId=pid,teamId=team,playType=p['play_type'].replace('PRRollMan','PRRollman'),
                grouping=p['type_grouping'].lower(),season=season,seasonType='regular',gamesPlayed=p['gp'],
                pointsPerPossession=p['ppp'],percentile=p['percentile'],possessions=q['poss'],
                totalPossessions=p['poss'],totalPoints=p['pts'],updatedAt=artifacts[filename]['updatedAt']))
    file='nba_playtype_2027.parquet'
    teams=duckdb.read_parquet(str(release('nba_playtype',file)))
    adjusted=[]
    for row in teams.fetchall():
        p=dict(zip(teams.columns,row))
        assert str(p['team_id'])==codes[p['team_abbreviation']] and p['season']==2027
        share=0
        for k in p:
            if not k.startswith('off_freq_'):continue
            name=k[9:]
            if p[k] is not None:share+=p[k]
            adjusted.append(dict(teamId=str(p['team_id']),playType=name.replace('PRRollMan','PRRollman'),
                share=p[k],attack=p['adj_off_ppp_'+name],defense=p['adj_def_ppp_'+name]))
        assert abs(share-1)<1e-7
    assert len(adjusted)==330
    print('Synergy',len(types),len({r['playerId'] for r in types}),'players. Adjusted team rows',len(adjusted))
    return dict(rows=types,teams=adjusted,teamUpdated=artifacts[file]['updatedAt'])

styles=playtypes()
for row in playerStats:
    units=[u for u in lineups if row['playerId'] in u['ids']]
    if not units:continue
    sumfield=lambda k:sum(u[k] for u in units)
    if 'possessions' not in row or abs(sumfield('sec')-lookupStats[row['playerId']]['SecondsPlayed'])>.01 or sumfield('op')!=row['possessions']:continue
    if sumfield('op') and sumfield('dp'):
        row.update(offensiveRating=100*sumfield('pts')/sumfield('op'),defensiveRating=100*sumfield('opp')/sumfield('dp'))
        row['netRating']=row['offensiveRating']-row['defensiveRating']
put('player-stats',pa)

rosters=[get(f'roster{i}') for i in range(1,31)]
espn={r['team']['id']:code(r['team']['abbreviation']) for r in rosters}
assert set(espn.values())==set(codes)
bio=[]
for r in rosters:
    for p in r['athletes']:
        bio.append(dict(id=p['id'],name=p['displayName'],team=espn[r['team']['id']],birth=p.get('birthPlace',{}).get('country'),nba=crosswalk.get(p['id'])))
wire_cache=Path(sys.argv[4]) if len(sys.argv)>4 else raw/'xmas'
report=injury_report(wire_cache/'official.pdf',TEAM_NAMES,lookup)
report['previous']=injury_report(batch/'report-latest.pdf',TEAM_NAMES,lookup)
officialInjury=report['official']
injuries=read(wire_cache/'espn-injuries.json')
inj=[dict(team=espn[t['id']],status=p['status'],name=p['athlete']['displayName'],date=p['date'],fantasy=p['details']['fantasyStatus']['abbreviation'],area=p['details'].get('type'),estimate=p['details'].get('returnDate')) for t in injuries['injuries'] for p in t['injuries']]
moves=read(wire_cache/'trans.json')
assert len(moves['transactions'])==moves['count']
def movement(x):
    desc=x['description']
    detail=desc.split(' ',1)[1]
    names=re.split(r' (?:to |from |for |on |in |as |at |and draft |a |through |off |via |with )',detail)[0]
    names=re.sub(r'\b[CFGP]{1,2}(?:-[CFGP])?s? ', '', names).replace(' and ',' / ').rstrip('.')
    name_list=re.split(r'\. (?:Converted|Waived|Signed|Acquired|Re-signed|Claimed) ',names)[0].strip(', ')
    # ESPN spells this transfer two ways. Denver's NBA roster confirms the player.
    if x['date'].startswith('2026-12-17') and x['team']['abbreviation']=='DEN' and after['1627739']['playerName']=='Kris Dunn' and 'DEN' in after['1627739']['teamCodes']:
        name_list=name_list.replace('Kriss Dunn','Kris Dunn')
    return dict(team=code(x['team']['abbreviation']),date=x['date'][:10],action=desc.split()[0],players=name_list)
tx=[movement(x) for x in moves['transactions'] if x['description'].split()[0] in {'Signed','Waived','Re-signed','Acquired','Traded','Claimed','Converted','Assigned'}]
tx=[x for x in tx if not x['players'].startswith('head coach') and ' might' not in x['players']]
for item in tx:
    name=re.sub(r'^(?:the contract of |forward |SG )| and$|Gs?\. ', '', item['players']).strip()
    item['players']=re.split(r'(?:, | / )?(?:draft consideration|cash consideration|a 2026|four second|three second)',name)[0].strip(', /')
pay=payroll(raw,codes,code)
salaries=pay['contracts']
print('Salary',len(salaries),len(pay['inactive']),'birth',len(bio),'transactions',len(tx),'injury',len(officialInjury))
modules={'styles':styles,'teams':dict(through=advanced_through,history=history,footings=footings,names={**gameDirectory,**{k:v["playerName"] for k,v in after.items()}},lineups=lineups,leaders=leaders,invalid=invalid,codes=byid,teamStats=teamStats),
         'units':dict(through=through,samples=rated_units,leaders=leaders,names={**gameDirectory,**{k:v["playerName"] for k,v in after.items()}}),
         'contracts':pay,
         'wire':dict(**report,injuries=inj,moves=tx,bio=bio,injuryAt=injuries['timestamp'],movesAt=moves['timestamp']),
         'changes':changes}
for key,values in modules.items():put('season-'+key,values)
base_files = ['nba-schedule-2026-27', 'players', 'teams', 'daily', 'matchups', 'playtypes', 'team-playtypes']
files=['season-'+k for k in modules]+['game-details-2026-27','player-stats','team-stats'] + base_files
M['seasonPreview']=dict(season=season,checkedAt=dt.datetime.now(dt.timezone.utc).isoformat(),sources=artifacts,through=through,totalsThrough=through,advancedThrough=advanced_through,
    counts=dict(plays=sum(bool(x.get('hasPlays')) for x in games.values()),shots=sum(bool(x.get('hasShots')) for x in games.values()),rotations=sum(bool(x.get('hasRotations')) for x in games.values()),finals=len(games),appearances=sum(len(b['players']) for b in games.values()),lineups=len(lineups),ratedGames=rated_games,ratedGroups=rated_groups,leaderUnits=len(leaders),playtypes=len(styles['rows']),contracts=len(salaries),injuries=len(officialInjury),transactions=len(tx),bios=len(bio),histories=len(history),estimates=len(inj)),
    files={key:hashlib.sha256(((out if key not in base_files else Path('data'))/(key+'.json')).read_bytes()).hexdigest() for key in files})
put('manifest',M)
