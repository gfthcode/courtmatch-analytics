import unittest

from season_supplements import read_designations, reconcile


class TestSupplementaryData(unittest.TestCase):
    def test_team_obligations_do_not_repeat_the_combined_salary(self):
        contract = dict(years=[5, 2, None, None, None, None], guaranteed=7)
        reconcile([contract], [5, 2, None, None, None, None], 7)
        with self.assertRaisesRegex(ValueError, 'footer'):
            reconcile([contract], [10, 2, None, None, None, None], 7)
        with self.assertRaisesRegex(ValueError, 'guarantee'):
            reconcile([contract], [5, 2, None, None, None, None], 20)

    def test_pending_teams_and_team_labels(self):
        def item(x, y, token):
            return {'text':token, 'x0':x, 'top':y}
        first=[item(24,30,'12/25/2026'),item(200,30,'DEN@GSW'),item(265,30,'DenverNuggets'),
               item(425,30,'PlayerII,Test'),item(586,30,'Out'),item(667,30,'GLeague-Two-Way')]
        last=[item(265,50,'GoldenStateWarriors'), item(667,50,'NOTYETSUBMITTED')]
        teams={'DEN':'Denver Nuggets','GSW':'Golden State Warriors'}
        calendar={('2026-12-25','DEN','GSW')}
        rows,pending=read_designations([first+last],teams,calendar)
        self.assertEqual(rows,[dict(name='Test Player II',team='DEN',date='2026-12-25',status='Out',reason='two-way')])
        self.assertEqual(pending,[dict(team='GSW',date='2026-12-25')])
        next_day=[item(24,100,'12/26/2026'),item(200,100,'DEN@GSW'),item(265,100,'DenverNuggets'),
                  item(667,100,'NOTYETSUBMITTED'),item(265,120,'GoldenStateWarriors'),item(667,120,'NOTYETSUBMITTED')]
        calendar.add(('2026-12-26','DEN','GSW'))
        self.assertEqual(len(read_designations([first+last,next_day],teams,calendar)[1]),3)
        for items in [first, first[:-2]+[item(586,30,'Unknown')]+last, first+[last[1]], first[:-1]+last,
                      first+last+next_day[:-2], first+last+next_day+next_day]:
            with self.assertRaises(ValueError):
                read_designations([items],teams,calendar)
