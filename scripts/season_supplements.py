"""Validate team-specific salary ledgers and timestamped NBA availability sheets.

The player's combined salary is not a per-team cap charge. Keep a disagreement
between the league rollup and a club ledger visible and out of rankings.
"""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import hashlib
import re
import unicodedata
from zoneinfo import ZoneInfo


def amount(cell):
    token = cell.text_content().strip().replace('\xa0', '')
    if not token or token in ('-', '—'):
        return None
    if not re.fullmatch(r'\$?[\d,]+', token):
        raise ValueError(f'Unknown payroll cell {token!r}')
    return int(token.lstrip('$').replace(',', ''))


def cells(row):
    return {x.get('data-stat'):x for x in row.xpath('./*')}


def years(cols):
    return [amount(cols[f'y{i}']) for i in range(1, 7)]


def add_years(rows):
    return [sum(p['years'][i] or 0 for p in rows) for i in range(6)]


def reconcile(rows, footer, guaranteed):
    for i, (expected, observed) in enumerate(zip(footer, add_years(rows), strict=True)):
        if (expected or 0) != observed:
            raise ValueError(f'Payroll does not match footer, year {i+1}')
    if sum(p['guaranteed'] or 0 for p in rows) != guaranteed:
        raise ValueError('Unbalanced team guarantee totals')


def payroll(root, codes, canonical):
    from lxml import html
    source = {}
    def read(name):
        file = root/name
        source[name] = hashlib.sha256(file.read_bytes()).hexdigest()
        return html.parse(str(file))

    reference, contracts, totals, inactive, exceptions, guarantees = {}, [], {}, {}, {}, {}
    for row in read('salary-reference.html').xpath('//table/tbody/tr[td]'):
        cols = cells(row)
        if 'player' not in cols or 'y1' not in cols or not amount(cols['y1']):
            continue
        pid = cols['player'].get('data-append-csv')
        annual = years(cols)
        if not pid or (pid in reference and reference[pid] != annual):
            raise ValueError('Ambiguous player contract')
        reference[pid] = annual

    by_player = defaultdict(list)
    for row in read('salary-team.html').xpath('//table/tbody/tr[td]'):
        cols = cells(row)
        if 'team_name' not in cols:
            continue
        link, = cols['team_name'].xpath('./a/@href')
        short = re.fullmatch(r'/contracts/([A-Z]{3})\.html', link)[1]
        club = canonical(short)
        if club in totals or club not in codes:
            raise ValueError('Unknown or duplicate payroll team')
        league_row = years(cols)
        page = read('br-'+short+'.html')
        footer, = page.xpath('//table/tfoot/tr')
        foot = cells(footer)
        totals[club] = years(foot)
        guarantees[club] = amount(foot['remain_gtd'])
        team_rows = []
        for player in page.xpath('//table/tbody/tr[td]'):
            c = cells(player)
            if 'player' not in c or 'y1' not in c:
                continue
            annual = years(c)
            if not any(annual):
                continue
            href, = c['player'].xpath('.//a/@href')
            pid = re.fullmatch(r'/players/[a-z]/([a-z0-9]+)\.html', href)[1]
            if pid != c['player'].get('csk') or pid not in reference:
                raise ValueError(f'Unverified contract ID {pid}')
            flags = [c[f'y{i}'].get('class','') for i in range(1,7)]
            options = ['player' if 'salary-pl' in k else 'team' if 'salary-tm' in k else None for k in flags]
            record = dict(id=pid,team=club,name=c['player'].text_content().strip(),years=annual,options=options,
                          guaranteed=amount(c['remain_gtd']),inactive='partial_table' in player.get('class','').split())
            team_rows.append(record)
            by_player[pid].append(record)
        reconcile(team_rows,totals[club],guarantees[club])
        if league_row != totals[club]:
            exceptions[club] = league_row
        inactive[club] = [dict(id=p['id'],name=p['name'],years=p['years']) for p in team_rows if p['inactive']]
        contracts.extend(team_rows)
    if set(totals) != set(codes) or len(totals)!=30 or set(by_player)!=set(reference):
        raise ValueError('Incomplete payroll or player directory')
    for pid, rows in by_player.items():
        if len({p['team'] for p in rows}) != len(rows):
            raise ValueError('Duplicate obligations for team and player')
        if add_years(rows)!=[v or 0 for v in reference[pid]]:
            raise ValueError('Per-team charges do not agree with player totals '+pid)
        for p in rows:
            p['shared'] = len(rows)>1
    return dict(contracts=contracts, totals=totals, inactive=inactive, exceptions=exceptions, guarantees=guarantees,
                sourceHashes=source, playerTotals=reference)


def read_designations(pages, allowed, calendar):
    """Require explicit game dates and opponents before accepting status rows."""
    def canonical(s):
        return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFKD',s.lower()))
    codes = {canonical(name):code for code,name in allowed.items()}
    statuses = ('Available', 'Questionable', 'Probable', 'Doubtful', 'Out')
    reasons = {'GLeague-Two-Way':'two-way', 'GLeague-OnAssignment':'assignment',
               'PersonalReasons':'personal', 'NotWithTeam':'away'}
    rows, pending, covered = [], [], set()
    day = pair = team = None
    for words in pages:
        for token in words:
            if not (585 < token['x0'] < 589 or token['text']=='NOTYETSUBMITTED'):
                continue
            status=token['text']
            if status=='CurrentStatus':
                continue
            if status not in (*statuses,'NOTYETSUBMITTED'):
                raise ValueError('Unknown designation '+status)
            parts=[z for z in words if z['x0']<580 and abs(z['top']-token['top'])<2]
            name = None
            for z in parts:
                x,value=z['x0'],z['text']
                if x<100:
                    day=datetime.strptime(value,'%m/%d/%Y').date().isoformat()
                elif 195<=x<255:
                    pair=value.split('@')
                elif 260<=x<410:
                    team=codes[canonical(value)]
                elif x>=420:
                    name=value
            if not day or not pair or len(pair)!=2 or team not in pair or (day,*pair) not in calendar:
                raise ValueError(f'Unverified team or game for {team} {pair} {day}')
            key=(day,team)
            if status=='NOTYETSUBMITTED':
                pending.append(dict(date=day,team=team))
                continue
            if not name or name.count(',')!=1:
                raise ValueError('Unknown player field in injury report')
            last, first=name.split(',')
            last=re.sub(r'(III|II|IV|Jr\.?|Sr\.?)$',r' \1',last)
            reason_text=''.join(z['text'] for z in words if z['x0']>660 and abs(z['top']-token['top'])<12)
            reason='injury' if reason_text.startswith('Injury/Illness-') else reasons.get(reason_text)
            if not reason:
                raise ValueError('Unrecognized reason in official report')
            rows.append(dict(date=day,team=team,name=(first+' '+last).strip(),status=status,reason=reason))
            covered.add(key)
    dates={p['date'] for p in rows+pending}
    expected={(date,ab) for date,home,away in calendar if date in dates for ab in (home,away)}
    waiting={(p['date'],p['team'])for p in pending}
    if not rows or len(waiting)!=len(pending) or waiting & covered or covered|waiting!=expected:
        raise ValueError('Incomplete or contradictory report')
    return rows,pending


def injury_report(file, teams, calendar):
    import pdfplumber
    with pdfplumber.open(file) as pdf:
        pages=pdf.pages
        first=pages[0].extract_text().splitlines()[0]
        dt=datetime.strptime(first,'Injury Report: %m/%d/%y %I:%M %p').replace(tzinfo=ZoneInfo('America/New_York'))
        if dt>datetime.now(timezone.utc):
            raise ValueError('Future injury snapshot')
        for i,page in enumerate(pages):
            text=page.extract_text()
            if not text.startswith(first) or f'Page{i+1}of{len(pages)}' not in text.replace(' ',''):
                raise ValueError('Wrong timestamp or page count in NBA report')
        rows,pending=read_designations([p.extract_words() for p in pages],teams,calendar)
    window={(dt.date()+timedelta(days=i)).isoformat() for i in (0,1)}
    if {p['date'] for p in rows+pending}!={d for d,_,_ in calendar if d in window}:
        raise ValueError('Incomplete game-day window for injury report')
    return dict(official=rows, pending=pending, officialAt=dt.astimezone(timezone.utc).isoformat().replace('+00:00','Z'),
                officialUrl='https://ak-static.cms.nba.com/referee/injury/Injury-Report_'+dt.strftime('%Y-%m-%d_%I_%M%p')+'.pdf',
                reportHash=hashlib.sha256(file.read_bytes()).hexdigest())
