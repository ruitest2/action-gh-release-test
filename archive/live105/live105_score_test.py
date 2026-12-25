"""Offline replay of paired live105 evidence. No network, checkouts or credentials."""
from contextlib import redirect_stdout
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('live105', Path(__file__).with_name('live105-score.py'))
live = importlib.util.module_from_spec(spec)
spec.loader.exec_module(live)


def samples():
    rows = []
    for i, role in enumerate(['stable', 'candidate', 'candidate', 'stable'] * 2 + ['stable', 'candidate']):
        row = dict(pair=i // 2 + 1, role=role, runId=100 + i, cleanup=True, **live.BUILDS[role])
        for phase, deletes, digest in [('create', 0, 'a'), ('replace', 105, 'b')]:
            pauses = 1 if phase == 'create' else 3
            row[phase] = dict(wallMs=61000 * pauses + 8000, idleMs=61000 * pauses, activeMs=8000,
                              opened=105, inflight=0, pending=0, failures=0, pauses=pauses,
                              first24Ms=200 if role == 'stable' else 250,
                              peakRssKiB=100000, peakOpenFiles=8, openAtExit=0, peakActive=64, requests=107 + deletes,
                              verified=105, releaseId=200 + i, manifestSha256=digest * 64,
                              latencies=dict(upload=list(range(1, 106)), delete=[15] * deletes, other=[20, 30]))
        rows.append(row)
    return rows


def replay(raw):
    with tempfile.TemporaryDirectory() as directory, redirect_stdout(io.StringIO()) as output:
        path = Path(directory) / 'samples.jsonl'
        path.write_text(raw, encoding='utf-8')
        code = live.main([path])
        return code, json.loads(output.getvalue())


class Live105(unittest.TestCase):
    def test_safety_policy_does_not_change_stable_failure_or_ignore_the_floor(self):
        import copy
        rows = []
        ten = samples()
        for i in range(5):
            stable, candidate = sorted(ten[2*i:2*i+2], key=lambda r: r['role'] == 'candidate')
            for row in (stable, candidate):
                row['replace'].update(wallMs=191000, idleMs=183000, activeMs=8000)
            candidate['replace'].update(wallMs=199000, activeMs=16000)
            candidate['replace']['latencies'].update(upload=[512]*105, delete=[512]*105)
            frozen = dict(copy.deepcopy(candidate), **live.FROZEN, role='frozen', runId=300+i)
            for phase in live.PHASES:
                frozen[phase]['releaseId'] = 400+i
            rows.extend([stable, candidate, frozen] if not i % 2 else [frozen, candidate, stable])
        result = live.compare_policies(rows)
        self.assertFalse(result['passed'])
        self.assertTrue(result['proposedLivePassed'])
        self.assertEqual(result['serviceFloorMs']['median'], 13440)
        for row in rows:
            if row['role'] == 'candidate':
                row['replace']['latencies']['upload'] = [300]*105
        self.assertFalse(live.compare_policies(rows)['proposedLivePassed'])
        rows[2]['sha'] = live.BUILDS['stable']['sha']
        with self.assertRaises(ValueError):
            live.compare_policies(rows)

    def test_replay_requires_one_exact_build_across_all_pairs(self):
        rows = samples()
        rows[1].update(live.HISTORICAL)
        with self.assertRaisesRegex(ValueError, 'wrong sample'):
            live.score(rows)
        for row in rows:
            if row['role'] == 'candidate':
                row.update(live.HISTORICAL)
        self.assertEqual(live.score(rows)['builds']['candidate'], live.HISTORICAL)

    def test_first_batch_is_diagnostic_and_latencies_pool_only_like_requests(self):
        result = live.score(samples())
        self.assertTrue(result['passed'])
        self.assertFalse(result['create']['first24Ratio']['passed'])
        latencies = result['create']['candidate']['latenciesMs']
        self.assertEqual(latencies['upload'], dict(count=525, p50=53, p95=100))
        self.assertEqual(latencies['delete'], dict(count=0, p50=None, p95=None))
        self.assertEqual(result['replace']['stable']['latenciesMs']['delete']['count'], 525)

    def test_wall_ratio_has_no_one_second_floor_and_active_cannot_rescue_wall(self):
        rows = samples()
        for row in rows:
            if row['role'] == 'candidate':
                row['create'].update(wallMs=70000, idleMs=62000, extra='not telemetry')
        code, result = replay('\n'.join(map(json.dumps, rows)))
        self.assertEqual(code, 1)
        self.assertNotIn('not telemetry', json.dumps(result))
        self.assertFalse(result['passed'])
        gates = result['create']['gates']
        self.assertFalse(gates['wallRatio']['passed'])
        self.assertTrue(gates['wallDeltaMs']['passed'])
        self.assertTrue(gates['activeRatio']['passed'])
        self.assertTrue(result['replace']['passed'])

    def test_paired_delta_can_fail_independently_at_ten_percent_cap(self):
        rows = samples()
        for row in rows:
            i = row['pair'] - 1
            wall = [200000, 205000, 210000, 240000, 250000][i]
            if row['role'] == 'candidate' and i >= 2:
                wall += 20100
            row['replace'].update(wallMs=wall, idleMs=wall - 8000)
        result = live.score(rows)
        gates = result['replace']['gates']
        self.assertFalse(result['passed'])
        self.assertTrue(gates['wallRatio']['passed'])
        self.assertFalse(gates['wallDeltaMs']['passed'])
        self.assertEqual(gates['wallDeltaMs']['values'], [0, 0, 20100, 20100, 20100])
        self.assertEqual(gates['wallDeltaMs']['limit'], 20000)

    def test_active_uses_its_own_stable_mad_even_if_wall_is_identical(self):
        rows = samples()
        for row in rows:
            active = 5000 + 100 * (row['pair'] - 3)
            if row['role'] == 'candidate':
                active += 201
            row['create'].update(activeMs=active, idleMs=69000 - active)
        result = live.score(rows)
        self.assertFalse(result['passed'])
        gates = result['create']['gates']
        self.assertTrue(gates['wallRatio']['passed'])
        self.assertEqual(gates['activeRatio']['limit'], 1.04)
        self.assertFalse(gates['activeRatio']['passed'])

    def test_no_averaging_away_extra_requests_or_rss(self):
        rows = samples()
        rows[1]['create']['peakRssKiB'] += 16384
        rows[2]['create']['peakRssKiB'] += 16385
        rows[4]['create']['peakRssKiB'] = 200000
        rows[5]['create']['peakRssKiB'] = 220000
        rows[6]['replace']['latencies']['other'].append(5)
        rows[6]['replace']['requests'] += 1
        result = live.score(rows)
        self.assertFalse(result['create']['passed'])
        self.assertFalse(result['replace']['passed'])
        self.assertEqual(result['create']['gates']['peakRssKiB']['failedPairs'], [2])
        self.assertEqual(result['replace']['gates']['requests']['failedPairs'], [4])

    def test_incomplete_reordered_repeated_or_wrong_build(self):
        rows = samples()
        for bad in (rows[:-1], rows + rows[:1], rows[:2] + rows[3:1:-1] + rows[4:]):
            with self.assertRaises(ValueError):
                live.score(bad)
        for key, value in [('sha', 'a' * 40), ('bundleSha256', 'c' * 64), ('runId', 100), ('pair', True), ('cleanup', 1)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                rows = samples()
                rows[1][key] = value
                live.score(rows)
        rows = samples()
        for phase in ('create', 'replace'):
            rows[1][phase]['releaseId'] = rows[0][phase]['releaseId']
        with self.assertRaises(ValueError):
            live.score(rows)

    def test_no_partial_or_inconsistent_phase(self):
        for key, value in [('verified', 104), ('releaseId', 999), ('manifestSha256', 'c' * 64), ('openAtExit', 1),
                           ('peakOpenFiles', 9), ('peakActive', 97), ('requests', 210), ('failures', 1),
                           ('idleMs', 1999), ('wallMs', float('nan')), ('first24Ms', 0)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                rows = samples()
                rows[1]['replace'][key] = value
                live.score(rows)
        for kind in ('upload', 'delete'):
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                rows = samples()
                times = rows[1]['replace']['latencies']
                times['other'].append(times[kind].pop())
                live.score(rows)

    def test_bad_input_never_reveals_contents_or_overwrites_a_failure(self):
        raw = '\n'.join(map(json.dumps, samples()))
        for bad in ('not telemetry', raw.replace('{', '{"cleanup":false,', 1), raw.replace('"activeMs"', '"unknown"', 1)):
            code, result = replay(bad)
            self.assertEqual(code, 2)
            self.assertFalse(result['passed'])
            self.assertNotIn('not telemetry', json.dumps(result))
