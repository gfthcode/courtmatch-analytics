"""Independent score verification from NBA scorer reports and official event logs.

No display string becomes an identity. Require (team, label) to resolve uniquely within
the game's verified box score. The same abbreviated name may appear on both teams.
"""
from collections import Counter
from datetime import date
import hashlib
import re
import unicodedata


def normalize(text):
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFKD', text.lower()))


def official_box(text, fixture, box, team_names):
    """Use a complete final report as one unit. Never patch minutes to fit stints."""
    date_string = date.fromisoformat(fixture['dateET']).strftime('%B %d, %Y').replace(' 0', ' ')
    if 'FINAL BOX' not in text or date_string not in text or text.count('VISITOR:') != 1 or text.count('HOME:') != 1:
        raise ValueError('Not a dated final box score')
    sections = text.replace('−', '-').split('VISITOR:')[1].split('HOME:')
    fields = 'fgm fga fg3m fg3a ftm fta offensiveRebounds defensiveRebounds rebounds assists fouls steals turnovers blocks plusMinus points'.split()
    scores = [box['awayScore'], box['homeScore']]
    duration = 2880 + (len(box['periods'][0]) - 4) * 300
    if duration < 2880 or len(sections) != 2:
        raise ValueError('Incomplete report')
    result = {}
    for side, team in enumerate((fixture['away'], fixture['home'])):
        section = sections[side].strip()
        heading = section.splitlines()[0].split(' (')[0]
        if normalize(heading) != normalize(team_names[team]):
            raise ValueError('Wrong team in report')
        club = [p for p in box['players'] if p['team'] == team]
        totals = [0] * len(fields)
        seconds = 0
        for m in re.finditer(r'(?m)^(\d+) (.+?) (\d{1,2}:[0-5]\d) ([-+0-9 ]+)$',section):
            _, label, minutes, values = m.groups()
            name = re.sub(r' [FCG]$', '', label)
            # The official Denver box uses Cam for Cameron Johnson (NBA 1629661).
            players = [p for p in club if normalize(p['name']) == normalize(name) or
                       (team == 'DEN' and name == 'Cam Johnson' and p['playerId'] == '1629661')]
            if len(players) != 1 or players[0]['playerId'] in result:
                raise ValueError('Ambiguous or duplicate report player ' + name)
            player = players[0]
            if player.get('starter') != (name != label):
                raise ValueError('Report starter mismatch ' + name)
            row = list(map(int, values.split()))
            if len(row) != len(fields) or min(row[:14]) < 0:
                raise ValueError('Missing box fields')
            if not (0 <= row[2] <= row[0] <= row[1] and row[2] <= row[3] <= row[1] and
                    row[0]-row[2] <= row[1]-row[3] and row[4] <= row[5] and row[6]+row[7] == row[8] and
                    2*row[0]+row[2]+row[4] == row[-1] == player['points']):
                raise ValueError('Invalid shooting or scoring line')
            clock = int(minutes.split(':')[0]) * 60 + int(minutes.split(':')[1])
            if clock > duration:
                raise ValueError('Player minutes exceed game duration')
            seconds += clock
            result[player['playerId']] = dict(player, minutes=minutes, **dict(zip(fields, row)))
            totals = [n + v for n,v in zip(totals,row)]
        match = re.findall(r'(?m)^(\d{3}):00 ([-+0-9 ]+)$', section)
        if len(match) != 1 or int(match[0][0]) * 60 != duration * 5 or abs(seconds - duration * 5) > 2:
            raise ValueError('Report clock mismatch')
        margin = scores[side] - scores[1-side]
        if totals[-2:] != [margin * 5, scores[side]] or sum(p['starter'] for p in club) != 5:
            raise ValueError('Report margin or starters mismatch')
        totals[-2] = margin  # team footer shows team margin, not sum of player margins
        if totals != list(map(int,match[0][1].split())):
            raise ValueError('Report team totals mismatch')
    if len(result) != len(box['players']):
        raise ValueError('Incomplete roster in report')
    return [result[p['playerId']] for p in box['players']]


def chart_from_report(pages, fixture, box):
    date_string = date.fromisoformat(fixture['dateET']).strftime('%B %d, %Y').replace(' 0', ' ')
    if 'FINAL BOX' not in pages[0] or date_string not in pages[0]:
        raise ValueError('Report is not a final for the selected date')
    teams = [fixture['away'], fixture['home']]
    aliases = {}
    for player in box['players']:
        name = player['name'].split()
        key = player['team'], normalize(name[0][0] + ''.join(name[1:]))
        if key in aliases:
            raise ValueError('Ambiguous player label in team')
        aliases[key] = player['playerId']
    prev = [0, 0]
    splits = [[0 for _ in q] for q in box['periods']]
    by_player = Counter()
    result = []
    previous_clock = (0, 0)
    for text in pages:
        if 'OFFICIAL PLAY-BY-PLAY' not in text:
            continue
        header = re.search(r'(?im)^(\d+)(?:st|nd|rd|th) (QUARTER|OVERTIME|OT)\s*$', text)
        if not header or date_string not in text:
            raise ValueError('Unknown report period or wrong date')
        q = int(header[1]) + (4 if header[2].upper() in ('OVERTIME', 'OT') else 0)
        if not 1 <= q <= len(splits[0]):
            raise ValueError('Period not in box score')
        for line in text.splitlines():
            match = re.match(r'^(\d{0,2}):([0-5]\d(?:\.\d)?) ', line)
            score = re.search(r'\b(\d+)-(\d+)\b', line)
            if not match or not score:
                continue
            now = [int(score[2]), int(score[1])]
            if 'Possession:' in line and prev == now:
                continue
            delta = [x-y for x,y in zip(now, prev)]
            if min(delta) != 0 or not 1 <= max(delta) <= 4:
                raise ValueError('Unsupported official scoring event')
            side = delta.index(max(delta))
            words = line[score.end():].split()[1:] if side == 0 else line[match.end():score.start()].split()
            if not words or (teams[side], normalize(words[0])) not in aliases:
                raise ValueError('Unknown official scorer')
            pid = aliases[teams[side], normalize(words[0])]
            seconds = int(match[1] or 0)*60 + float(match[2])
            if seconds > (720 if q <= 4 else 300) or (q, -seconds) < previous_clock:
                raise ValueError('Bad clock ordering in report')
            previous_clock = (q, -seconds)
            splits[side][q-1] += delta[side]
            by_player[pid] += delta[side]
            prev = now
            result.append([q, f"{int(match[1] or 0)}:{match[2]}", *now, pid])
    if not result or splits != box['periods'] or prev != [box['awayScore'], box['homeScore']]:
        raise ValueError('Incomplete play-by-play')
    if any(by_player[p['playerId']] != p['points'] for p in box['players']):
        raise ValueError('Player points do not agree with final')
    return result


def from_game_book(path, fixture, box):
    from pypdf import PdfReader
    pages = [page.extract_text() for page in PdfReader(path).pages]
    result = chart_from_report(pages, fixture, box)
    key = fixture['dateET'].replace('-', '')
    url = f"https://statsdmz.nba.com/pdfs/{key}/{key}_{fixture['away']}{fixture['home']}_book.pdf"
    return result, url, hashlib.sha256(path.read_bytes()).hexdigest()


def lineup_at_clock(rows, teams, roster, duration, verify, scoring):
    """Credit free throws to the five on the floor when play stopped.

    This is only a candidate attribution. In particular a timeout, a replacement
    shooter or a simultaneous substitution could invalidate the reconstruction.
    Verify *every* player's minutes and official +/- before returning any units.
    Never choose player combinations by trying to fit the final margins.
    """
    clock = margin = 0
    prior = (0, 0)
    scoring_steps = []
    snapshot = None
    units = {}
    for index, (order, q, left, a, h, _, free, *ten) in enumerate(rows):
        if index != order or left is None or len(ten) != 10 or len(set(ten)) != 10:
            return []
        now = 720*min(q, 4) + max(0, q-4)*300 - left
        if not 0 <= left <= (720 if q <= 4 else 300) or now < clock or now > duration:
            return []
        if (bool(a) != bool(h)) or q < 1:
            return []
        net = int(a) - int(h) if a and h else margin
        if abs(net - margin) > 4:
            return []
        if a and h and (int(a), int(h)) != prior:
            prior = (int(a), int(h))
            scoring_steps.append((q, left, *prior))
        if snapshot is None or (q, left) != snapshot[0]:
            snapshot = ((q, left), ten)
        for k, team in enumerate(teams):
            def active(ids):
                group = tuple(sorted(map(str, ids[k*5:k*5+5])))
                if not all((team, pid) in roster for pid in group):
                    return None
                return units.setdefault((team, group), dict(team=team, ids=group, sec=0, margin=0))
            current = active(ten)
            scoring_unit = active(snapshot[1]) if free else current
            if current is None or scoring_unit is None:
                return []
            current['sec'] += now - clock
            scoring_unit['margin'] += (net - margin) * (1 if k == 0 else -1)
        clock, margin = now, net
    expected = [(q, int(time.split(':')[0])*60+float(time.split(':')[1]), a, h)
                for q, time, a, h, _ in scoring]
    if not expected or scoring_steps != expected or clock != duration:
        return []
    return verify(units, roster)


def day_units(rows, teams, ids, box, verify):
    """Accept the complete pair of teams or no units from a PBPStats day.

    The public game endpoint truncates integer seconds. The daily totals
    endpoint retains tenths. Do not adjust the times to fit.
    """
    expected = [box['awayScore'], box['homeScore']]
    roster = {(p['team'], p['playerId']):p for p in box['players']}
    length = 2880 + (len(box['periods'][0])-4)*300
    clubs = {ids[team]:team for team in teams}
    units = {}
    for row in rows:
        if row['TeamId'] not in clubs:
            continue
        team = clubs[row['TeamId']]
        players = tuple(sorted(row['EntityId'].split('-')))
        if row['TeamAbbreviation'] != team or row['GamesPlayed'] != 1 or (team, players) in units:
            return []
        if len(players) != 5 or len(set(players)) != 5 or not all((team, pid) in roster for pid in players):
            return []
        totals = [row.get(key, 0) for key in ['Points','OpponentPoints','OffPoss','DefPoss']]
        if any(type(n) is not int or n < 0 for n in totals):
            return []
        pts, opp, op, dp = totals
        seconds = row.get('SecondsPlayed', 0)
        if not 0 <= seconds <= length or row.get('PlusMinus',0) != pts - opp:
            return []
        units[team,players]=dict(team=team,ids=players,sec=seconds,margin=pts-opp,pts=pts,opp=opp,op=op,dp=dp)
    # Include even zero-duration scoring and possession events.
    verified = verify(units,roster)
    sides = [[u for u in verified if u['team']==team] for team in teams]
    for k, side in enumerate(sides):
        if abs(sum(u['sec'] for u in side)-length) > .01:
            return []
        if [sum(u[key] for u in side) for key in ('pts','opp')] != [expected[k],expected[1-k]]:
            return []
        if not sum(u['op'] for u in side) or sum(u['op'] for u in side)!=sum(u['dp'] for u in sides[1-k]):
            return []
    return verified


def book_units(pages, fixture, box, verify):
    """Read five starters for each period and substitutions in scorer order.
    Only use in conjunction with a complete, independently checked scoring book.
    """
    plays = chart_from_report(pages,fixture,box)
    teams = [fixture['away'],fixture['home']]
    roster = {(p['team'],p['playerId']):p for p in box['players']}
    aliases = {(p['team'], normalize(p['name'][0]+''.join(p['name'].split()[1:]))):p['playerId'] for p in box['players']}
    n = 0
    previous_margin = 0
    active = {}
    units = {}
    period = 0
    clock = 0
    snapshot = None
    technical = None
    def on_floor():
        return {team:tuple(sorted(active[team])) for team in teams}
    def record(seconds, delta, scoring=None):
        if seconds<0:raise ValueError('Reversed substitution clock')
        for i,team in enumerate(teams):
            ids=tuple(sorted(active[team]))
            if len(set(ids))!=5:raise ValueError('Invalid player count')
            u=units.setdefault((team,ids),dict(team=team,ids=ids,sec=0,margin=0))
            u['sec']+=seconds
            if scoring is not None:
                key=scoring[team]
                u=units.setdefault((team,key),dict(team=team,ids=key,sec=0,margin=0))
            u['margin']+=delta*(-1 if i else 1)
    for page in pages:
        if 'OFFICIAL PLAY-BY-PLAY' not in page:continue
        head=re.search(r'(?im)^(\d+)(?:st|nd|rd|th) (QUARTER|OVERTIME|OT)\s*$',page)
        q=int(head[1])+(0 if head[2]=='QUARTER' else 4)
        if q!=period:
            if period:record(clock,0)
            if q!=period+1:raise ValueError('Missing period')
            period=q
            clock=720 if q<=4 else 300
            starters=re.findall(r'(?m)^.+? Starters: (.+)$',page)
            if len(starters)!=2:raise ValueError('Incomplete starting groups')
            for team,line in zip(reversed(teams),starters):
                keys=[(team,normalize(word)) for word in line.split()]
                if len(keys)!=5 or any(key not in aliases for key in keys):
                    raise ValueError('Unexpected starter name')
                active[team]={aliases[key] for key in keys}
                if q==1 and active[team]!={pid for (tm,pid),p in roster.items() if tm==team and p['starter']}:
                    raise ValueError('Inconsistent starters')
        for line in page.splitlines():
            sub=re.search(r'SUB: (\S+) FOR (\S+)$',line)
            score=re.search(r'\b(\d+)-(\d+)\b',line)
            time=re.match(r'^(\d{0,2}):([0-5]\d(?:\.\d)?) ',line)
            if 'SUB:' in line and not (sub and time):raise ValueError('Unsupported substitution')
            special='Technical Foul' in line or 'P.FOUL' in line
            if not time or not (sub or score or special) or 'Possession:' in line:continue
            seconds=int(time[1] or 0)*60+float(time[2])
            if not snapshot or snapshot[0]!=(q,seconds):
                snapshot=((q,seconds),on_floor())
                technical=None
            if special:
                technical=on_floor()
                continue
            if sub:
                record(clock-seconds,0)
                inc,out=map(normalize,sub.groups())
                candidates=[team for team in teams if aliases.get((team,out)) in active[team] and (team,inc) in aliases]
                if len(candidates)!=1:raise ValueError('Ambiguous substitution')
                team=candidates[0]
                active[team].remove(aliases[team,out])
                active[team].add(aliases[team,inc])
            else:
                a,h=int(score[2]),int(score[1])
                if n>=len(plays) or [q,a,h]!=[plays[n][j] for j in (0,2,3)]:
                    raise ValueError('Unexpected score')
                if not any(plays[n][4] in group for group in active.values()):
                    raise ValueError('Scorer off court')
                n+=1
                # Keep the original shooting foul and separate penalties on
                # distinct lineups even when all have the same clock reading.
                charge=None
                if 'Free Throw' in line:
                    charge=technical if ('Technical' in line or 'Away From Play' in line) else snapshot[1]
                    if charge is None:raise ValueError('Missing penalty in report')
                record(clock-seconds,a-h-previous_margin,charge)
                previous_margin=a-h
            clock=seconds
    if period!=len(box['periods'][0]) or n!=len(plays):raise ValueError('Missing game events')
    record(clock,0)
    return verify(units,roster)


def team_heaves(pages, teams, team_names, plays, source_codes):
    """Only scorer-book team attempts can be separated from individual FGA."""
    events={}
    for page in pages:
        if 'OFFICIAL PLAY-BY-PLAY' not in page or 'HEAVE' not in page:
            continue
        heading=re.search(r'(?im)^(\d+)(?:st|nd|rd|th) (QUARTER|OVERTIME|OT)\s*$',page)
        if not heading:
            raise ValueError('Missing quarter for team attempt')
        period=int(heading[1])+(0 if heading[2]=='QUARTER' else 4)
        for line in page.splitlines():
            if 'HEAVE' not in line:continue
            match=re.fullmatch(r":(\d{2}\.\d) MISS (.+?) (\d+)' HEAVE",line.strip())
            if not match:raise ValueError('Unverified heave report')
            clock,short,distance=match.groups()
            club,=[ab for ab in teams if team_names[ab].split()[-1].casefold()==short.casefold()]
            key=(period,float(clock),club)
            if key in events or int(distance)<36 or float(clock)>3:
                raise ValueError('Invalid team attempt')
            events[key]=dict(period=period,seconds=float(clock),team=club,feet=int(distance))
    result={}
    for index,p in enumerate(plays):
        if p.get('type',{}).get('id')!='282':continue
        key=(p['period']['number'],float(p['clock']['displayValue']),source_codes[p['team']['id']])
        if (key not in events or p['type']['text']!='Heave Jump Shot' or not p.get('shootingPlay')
                or p.get('scoringPlay') is not False or p.get('pointsAttempted')!=3):
            raise ValueError('Mismatched heave')
        result[index]=events.pop(key)
    if events:raise ValueError('Missing team attempts')
    return result


def nba_game_shots(page, fixture, box, codes, plays, heaves):
    """Use one complete NBA.com play-by-play edition, tied to the scorer report."""
    import json
    payload, = re.findall(r'<script [^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
    props = json.loads(payload)['props']['pageProps']
    game, feed = props['game'], props['playByPlay']
    gid = box['gameId']
    teams = [fixture['away'], fixture['home']]
    code = fixture['dateET'].replace('-', '') + '/' + ''.join(teams)
    if (game['gameStatus'] != 3 or game['gameId'] != gid or feed['gameId'] != gid or
            game['gameCode'] != code or game['period'] != len(box['periods'][0])):
        raise ValueError('Unexpected NBA play-by-play game or period')
    for i, side in enumerate(('away', 'home')):
        info = game[side+'Team']
        if (info['teamTricode'] != teams[i] or str(info['teamId']) != codes[teams[i]] or
                info['score'] != box[side+'Score'] or
                [(p['period'], p['score']) for p in info['periods']] != list(enumerate(box['periods'][i], 1))):
            raise ValueError('NBA play-by-play period totals disagree')
    # Match each basket to the independent scoring sequence, including its value.
    baskets = Counter()
    total = 0
    for q, _, away, home, pid in plays:
        delta = away + home - total
        if delta in (2, 3):
            baskets[q, str(away), str(home), pid, delta] += 1
        total = away + home
    roster = {p['playerId']: p['team'] for p in box['players']}
    extra = Counter((h['period'], h['seconds'], h['team']) for h in heaves)
    shots = []
    for n, action in enumerate(feed['actions'], 1):
        if action['actionId'] != n or action['isFieldGoal'] not in (0,1):
            raise ValueError('Missing or invalid NBA action')
        q = action['period']
        if not 1 <= q <= game['period']:
            raise ValueError('Invalid period')
        if action['actionType'] == 'Heave':
            match = re.fullmatch(r'PT00M(\d{2}\.\d+)S', action['clock'])
            if (action['isFieldGoal'] or action['personId'] or not match or action['location'] not in ('v','h')
                    or action['subType'] != 'Team Field Goal Attempt'):
                raise ValueError('Unverified team attempt')
            extra[q,float(match[1]),teams[int(action['location']=='h')]] -= 1
            continue
        if not action['isFieldGoal']:
            if action['actionType'] in ('Made Shot', 'Missed Shot'):
                raise ValueError('Ambiguous NBA shot')
            continue
        team, pid = action['teamTricode'], str(action['personId'])
        result, value = action['shotResult'], action['shotValue']
        x,y = action['xLegacy'],action['yLegacy']
        if (team not in teams or str(action['teamId']) != codes[team] or roster.get(pid) != team or
                result not in ('Made', 'Missed') or action['actionType'] != result+' Shot' or value not in (2,3) or
                type(x) is not int or type(y) is not int or not -250 <= x <= 250 or not -60 <= y <= 940):
            raise ValueError('Invalid NBA shot')
        if result == 'Made':
            baskets[q,action['scoreAway'],action['scoreHome'],pid,value] -= 1
        shots.append([q,teams.index(team),pid,round(25+x/10,1),y/10,int(result=='Made'),value])
    if not shots or any(baskets.values()) or any(extra.values()):
        raise ValueError('NBA play-by-play differs from the scoring report')
    for p in box['players']:
        attempts = [s for s in shots if s[2] == p['playerId']]
        threes = [s for s in attempts if s[-1] == 3]
        if [len(attempts),sum(s[-2] for s in attempts),len(threes),sum(s[-2] for s in threes)] != [
                p['fga'],p['fgm'],p['fg3a'],p['fg3m']]:
            raise ValueError('NBA player shot counts disagree')
    return shots
