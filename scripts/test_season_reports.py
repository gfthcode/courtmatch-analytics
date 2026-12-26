"""Reject candidate scoring reports, rotation assignments and tracking regressions."""
import unittest

from check_current_matchups import check_progress
from season_reports import team_heaves, book_units, official_box, chart_from_report, day_units, lineup_at_clock


class TestOfficialScoring(unittest.TestCase):
    def setUp(self):
        self.game = dict(dateET='2026-11-29', away='MIA', home='CLE')
        self.box = dict(periods=[[2], [3]], awayScore=2, homeScore=3, players=[
            dict(team='MIA', name='Davion Mitchell', playerId='1', points=2),
            dict(team='CLE', name='Donovan Mitchell', playerId='2', points=3),
        ])
        self.pages = ['FINAL BOX\nNovember 29, 2026', 'OFFICIAL PLAY-BY-PLAY\n1st QUARTER\nNovember 29, 2026\n11:20 0-2 -2 D.Mitchell Layup\n:02.4 D.Mitchell 3PT 3-2 +1']

    def test_team_attempts_require_both_feeds(self):
        page='OFFICIAL PLAY-BY-PLAY\n4th QUARTER\n:01.8 MISS WARRIORS 42\' HEAVE'
        play=dict(type=dict(id='282',text='Heave Jump Shot'),team=dict(id='9'),period=dict(number=4),
                  shootingPlay=True,scoringPlay=False,pointsAttempted=3,clock=dict(displayValue='1.8'))
        def parse(events):
            return team_heaves([page],['DEN','GSW'],{'GSW':'Golden State Warriors','DEN':'Denver Nuggets'},events,{'9':'GSW','7':'DEN'})
        self.assertEqual(parse([play]),{0:dict(period=4,seconds=1.8,team='GSW',feet=42)})
        for wrong in [[],[play,play],[dict(play,scoringPlay=True)],[dict(play,team=dict(id='7'))],
                      [dict(play,clock=dict(displayValue='1.5'))],[dict(play,period=dict(number=3))]]:
            with self.assertRaises(ValueError):parse(wrong)

    def test_same_abbreviation_different_sides(self):
        self.assertEqual(chart_from_report(self.pages, self.game, self.box),
                         [[1, '11:20', 2, 0, '1'], [1, '0:02.4', 2, 3, '2']])

    def test_unknown_clock_abbreviation_or_score(self):
        for old, new in [('11:20', '13:20'), (':02.4', '11:30'), ('1st QUARTER', '2nd QUARTER'),
                         ('D.Mitchell', 'X.Mitchell'), ('3-2', '4-2'), ('3-2', '3-5'),
                         ('November 29', 'October 29')]:
            with self.subTest(new=new), self.assertRaises(ValueError):
                chart_from_report([self.pages[0], self.pages[1].replace(old, new)], self.game, self.box)

    def test_ambiguity_and_player_sum(self):
        self.box['players'].append(dict(team='MIA', name='Drew Mitchell', playerId='3', points=0))
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            chart_from_report(self.pages, self.game, self.box)
        self.box['players'].pop()
        self.box['players'][0]['points'] = 1
        with self.assertRaisesRegex(ValueError, 'Player points'):
            chart_from_report(self.pages, self.game, self.box)


class TestUnits(unittest.TestCase):
    def setUp(self):
        self.rows = [(0, 1, 712, '', '', 0, False, *range(1, 11)),
                     (1, 1, 712, '0', '1', 6, True, *range(1, 10), 11),
                     (2, 1, 710, '', '', 0, False, *range(1, 10), 11)]
        self.roster = {('A' if i <= 5 else 'B', str(i)): {} for i in range(1, 12)}
        self.scoring = [[1, '11:52', 0, 1, '6']]

    def units(self, verify=lambda units, roster: list(units.values())):
        return lineup_at_clock(self.rows, ['A', 'B'], self.roster, 10, verify, self.scoring)

    def test_free_throw_at_stoppage_and_final_verification(self):
        values = self.units()
        self.assertEqual([(u['sec'], u['margin']) for u in values], [(10, -1), (8, 1), (2, 0)])
        self.assertEqual(self.units(lambda *_: []), [])

    def test_mismatches(self):
        original = self.rows[1]
        for key, value in [(0, 7), (2, 714), (2, None), (3, ''), (4, '3'), (-1, 9), (-1, 12)]:
            with self.subTest(key=key, value=value):
                row = list(original)
                row[key] = value
                self.rows[1] = row
                self.assertEqual(self.units(), [])
        self.rows[1] = original
        self.scoring = []
        self.assertEqual(self.units(), [])


class TestCandidateGuard(unittest.TestCase):
    def test_tracking_regression(self):
        current = dict(season='2026-27', type='regular', sourceUpdatedAt='2026-12-18T00:00:00Z',
                       rosterUpdatedAt='2026-12-18T00:00:00Z', playerCount=500,
                       recordCount=63800, splitPairCount=60, splitRowCount=120)
        check_progress(current, current)
        for field, replacement in [('season', '2025-26'), ('type', 'playoffs'),
                                   ('sourceUpdatedAt', '2026-12-17T23:59:00Z'),
                                   ('rosterUpdatedAt', '2026-12-17T23:59:00Z'),
                                   ('recordCount', 63000), ('playerCount', 480),
                                   ('splitPairCount', 59), ('splitRowCount', 119)]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                check_progress({**current, field: replacement}, current)


class TestDailyUnits(unittest.TestCase):
    def test_crosscheck_points_seconds_and_possessions(self):
        teams = ['A','B']
        ids = {'A':'101', 'B':'102'}
        rows = [dict(TeamId=ids[team],TeamAbbreviation=team,GamesPlayed=1,
                     EntityId='-'.join(str(i) for i in range(k*5+1,k*5+6)),
                     Points=105+k,OpponentPoints=106-k,PlusMinus=2*k-1,
                     OffPoss=103+k,DefPoss=104-k,SecondsPlayed=2880)
                for k,team in enumerate(teams)]
        game = dict(awayScore=105,homeScore=106,periods=[[1]*4,[1]*4],
                    players=[dict(playerId=str(i),team=teams[(i-1)//5]) for i in range(1,11)])
        def check(values):
            return day_units(values,teams,ids,game,lambda units,_:list(units.values()))
        self.assertEqual(len(check(rows)),2)
        self.assertEqual(check([*rows,rows[0]]),[])
        self.assertEqual(check(rows[:1]),[])
        for k,v in [('OffPoss',104),('EntityId','1-2-3-4-5-6'),('GamesPlayed',2),
                    ('TeamAbbreviation','B'),('Points',104),('SecondsPlayed',2879.7)]:
            with self.subTest(key=k):
                self.assertEqual(check([{**rows[0],k:v},rows[1]]),[])



class TestFinalReports(unittest.TestCase):
    def setUp(self):
        self.fixture = dict(dateET='2026-11-29', away='MIA', home='CLE')
        self.names = {'MIA':'Miami Heat','CLE':'Cleveland Cavaliers'}
        self.roster = [dict(name=('Alex ' if i<5 else 'Bob ')+chr(65+i),
                            team='MIA' if i<5 else 'CLE',starter=True,
                            playerId=str(i+1),points=2 if i==0 else 0) for i in range(10)]
        self.box = dict(awayScore=2,homeScore=0,periods=[[2,0,0,0],[0,0,0,0]],players=self.roster)
        rows = ['FINAL BOX','November 29, 2026']
        for side in [0,1]:
            rows.append('HOME: Cleveland Cavaliers (0-1)' if side else 'VISITOR: Miami Heat (1-0)')
            plus = -2 if side else 2
            for i,p in enumerate(self.roster[side*5:side*5+5]):
                made = int(bool(p['points']))
                rows.append(f"{i} {p['name']} F 48:00 {made} {made} 0 0 0 0 0 0 0 0 0 0 0 0 {plus} {p['points']}")
            v = 1-side
            rows.append(f"240:00 {v} {v} 0 0 0 0 0 0 0 0 0 0 0 0 {plus} {2*v}")
        self.text = '\n'.join(rows)

    def test_full_official_roster_required(self):
        def read(text):
            return official_box(text,self.fixture,self.box,self.names)
        self.assertEqual(read(self.text)[0]['points'],2)
        for before, after in [('November','October'), ('Miami Heat','Another Team'),
                              ('Alex A','Alex B'), (' F ', ' '), ('48:00','48:01'),
                              ('240:00 1 1','240:00 1 2'), ('48:00 1 1','48:00 1 0'),
                              ('240:00','241:00'),('2 2\n','2 1\n')]:
            with self.subTest(before=before), self.assertRaises(ValueError):
                read(self.text.replace(before,after,1))

    def test_same_clock_separate_penalties_before_and_after_a_substitution(self):
        self.roster.append(dict(name='Alex K', team='MIA', playerId='11', points=0, starter=False))
        self.box['periods']=[[2],[0]]
        plays = '\n'.join(['OFFICIAL PLAY-BY-PLAY','1st QUARTER','November 29, 2026',
              'Cavaliers Starters: B.F B.G B.H B.I B.J','Heat Starters: A.A A.B A.C A.D A.E',
              '05:30 SUB: A.K FOR A.E', '05:30 Technical Foul', '05:30 0-1 -1 A.A Free Throw Technical',
              '05:30 0-2 -2 A.A Free Throw 1 of 1'])
        def read(text):
            return book_units([self.text,text],self.fixture,self.box,lambda units,_: list(units.values()))
        groups = read(plays)
        self.assertEqual([(g['sec'],g['margin']) for g in groups if g['team']=='MIA'],[(390,1),(330,1)])
        for old,new in [('A.K FOR','A.Z FOR'), ('A.K FOR','A.B FOR'), ('05:30 Technical Foul',''),
                        ('05:30 SUB:','12:01 SUB:'),('A.E\n','A.K\n')]:
            with self.subTest(old=old), self.assertRaises(ValueError):
                read(plays.replace(old,new,1))


class TestAmendedShotFeed(unittest.TestCase):
    def test_require_complete_matching_edition_for_all_shots(self):
        from season_reports import nba_game_shots
        import json
        fixture = dict(away='MEM',home='SAC',dateET='2026-10-25')
        box = dict(gameId='0022600118',periods=[[2],[0]],awayScore=2,homeScore=0,players=[
            dict(playerId='1',team='MEM',fgm=1,fga=1,fg3m=0,fg3a=0)])
        def club(ab,n,s):
            return dict(teamTricode=ab,teamId=n,score=s,periods=[dict(period=1,score=s)])
        game = dict(gameStatus=3,gameId=box['gameId'],period=1,gameCode='20261025/MEMSAC',
                    homeTeam=club('SAC',72,0),awayTeam=club('MEM',94,2))
        shot = dict(actionId=1,period=1,personId=1,teamTricode='MEM',teamId=94,shotResult='Made',
                    actionType='Made Shot',isFieldGoal=1,shotValue=2,scoreAway='2',scoreHome='0',xLegacy=-4,yLegacy=38)
        heave = dict(actionId=2,personId=0,actionType='Heave',period=1,clock='PT00M00.00S',
                     isFieldGoal=0,location='v',subType='Team Field Goal Attempt')
        def parse(actions, **overrides):
            props = dict(game=dict(game,**overrides),playByPlay=dict(gameId=box['gameId'],actions=actions))
            page = '<script id="__NEXT_DATA__" type="application/json">'+json.dumps({'props':{'pageProps':props}})+'</script>'
            return nba_game_shots(page,fixture,box,{'MEM':'94','SAC':'72'},
                                  [(1,'1:22',2,0,'1')],[dict(period=1,seconds=0,team='MEM')])
        self.assertEqual(parse([shot,heave]),[[1,0,'1',24.6,3.8,1,2]])
        for change in [dict(actionId=2),dict(xLegacy=300),dict(personId=2),dict(scoreAway='4'),
                       dict(shotValue=3),dict(teamTricode='SAC'),dict(isFieldGoal=0)]:
            with self.subTest(change=change), self.assertRaises(ValueError):parse([dict(shot,**change),heave])
        for change in [dict(gameStatus=2),dict(gameCode='20261024/MEMSAC'),dict(gameId='bad'),dict(period=2)]:
            with self.subTest(change=change), self.assertRaises(ValueError):parse([shot,heave],**change)
        with self.assertRaises(ValueError):parse([shot])
        with self.assertRaises(ValueError):parse([shot,dict(heave,personId=1)])
