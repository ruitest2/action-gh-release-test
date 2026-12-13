"""Offline regressions for paired timings and safe dispatch checkpoints."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('live', Path(__file__).with_name('compare-live.py'))
live = importlib.util.module_from_spec(spec)
spec.loader.exec_module(live)


class Comparison(unittest.TestCase):
    def test_pairs_before_taking_median_and_caps_noise(self):
        # Difference of medians is 12, median of paired differences is 2.
        self.assertTrue(live.score([30, 50, 31], [32, 49, 43])['passed'])
        self.assertFalse(live.score([10, 20, 30], [13, 23, 33])['passed'])
        self.assertTrue(live.score([2, 2, 2], [3, 3, 3])['passed'])

    def test_rejects_incomplete_and_reversed_measurements(self):
        now = '2026-01-01T00:00:01Z'
        for end in (None, '2026-01-01T00:00:00Z'):
            with self.assertRaises(RuntimeError):
                live.wall(dict(started_at=now, completed_at=end))

    def test_failed_log_read_recovers_original_receipt_without_repeating_the_write(self):
        refs = dict(stable=live.STABLE, reference=live.REFERENCE, candidate='a' * 40)
        plan = list(live.schedule(refs, 3))
        header = dict(refs=refs, harness_sha='b' * 40)

        def collect(row, _):
            row.update(conclusion='success')
            if not recovering:
                raise RuntimeError('log unavailable')
            row.update(wall_s=7, cleanup='absent')

        with tempfile.TemporaryFile(mode='w+') as file, patch('builtins.print'), patch.object(live, 'preflight'), \
                patch.object(live, 'ready', side_effect=[None, 'quota']), patch.object(live, 'collect', collect), \
                patch.object(live.q, 'dispatch', return_value='123') as send:
            recovering = False
            self.assertEqual(live.execute(file, header, plan, False), 1)
            recovering = True
            file.seek(0)
            self.assertEqual(live.execute(file, header, plan, True), 2)
            send.assert_called_once()
            file.seek(0)
            recorded = [json.loads(line) for line in file]
            self.assertEqual(recorded[-1]['index'], 1)
            self.assertEqual(recorded[-2]['run_id'], '123')
            self.assertEqual(recorded[-2]['wall_s'], 7)

    def test_pause_preserves_pairing_and_ambiguous_acknowledgement_blocks_resume(self):
        refs = dict(stable=live.STABLE, reference=live.REFERENCE, candidate='a' * 40)
        plan = list(live.schedule(refs, 3))
        header = dict(refs=refs, harness_sha='b' * 40)
        with tempfile.TemporaryFile(mode='w+') as file, patch('builtins.print'), patch.object(live, 'preflight'), \
                patch.object(live, 'ready', side_effect=[None, 'quota', None]), \
                patch.object(live, 'collect', side_effect=lambda row, _: row.update(conclusion='success', wall_s=2)), \
                patch.object(live.q, 'dispatch', side_effect=['123', RuntimeError('ambiguous')]) as send:
            self.assertEqual(live.execute(file, header, plan, False), 2)
            file.seek(0)
            with tempfile.TemporaryFile(mode='w+') as modified:
                for line in file:
                    row = json.loads(line)
                    if row['event'] == 'sample':
                        row['wall_s'] = 0
                    modified.write(json.dumps(row) + '\n')
                modified.seek(0)
                with self.assertRaisesRegex(RuntimeError, 'evidence changed'):
                    live.execute(modified, header, plan, True)
                self.assertEqual(send.call_count, 1)
            file.seek(0)
            self.assertEqual(live.execute(file, header, plan, True), 1)
            self.assertEqual([c.args[1] for c in send.call_args_list], [live.BULK, live.ORDER])
            file.seek(0)
            self.assertEqual(json.loads(file.readlines()[-1])['error'], 'ambiguous')
            file.seek(0)
            with self.assertRaisesRegex(RuntimeError, 'resume only'):
                live.execute(file, header, plan, True)
