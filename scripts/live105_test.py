from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

import live105


class LiveReceipt(TestCase):
    def test_single_wave_collects_only_its_own_run_profile(self):
        with TemporaryDirectory() as tmp, patch.object(live105.subprocess, 'check_output', return_value='base'), \
                patch.object(live105, 'plan', return_value=[(1, live105.STABLE)]), \
                patch.object(live105.q, 'dispatch', return_value='1234') as dispatch, \
                patch.object(live105.q, 'api', side_effect=[{'object': {'sha': 'base'}},
                    {'sha': live105.CANDIDATE}, {'enabled': False}] + [{'workflow_runs': []}] * 5), \
                patch.object(live105, 'collect', return_value=({'runId': 1234}, 1)) as collect:
            root = Path(tmp) / 'diagnostic'
            live105.execute(root, single_wave=True)
            self.assertEqual(dispatch.call_args.args[2]['single_wave'], 'true')
            collect.assert_called_once_with('1234', 1, live105.STABLE, 'base', 12)
            self.assertTrue((root / 'single-wave').is_file())

    def test_small_diagnostic_never_resumes_the_bulk_ledger(self):
        with TemporaryDirectory() as tmp, patch.object(live105.subprocess, 'check_output', return_value='base'), \
                patch.object(live105.q, 'dispatch') as dispatch:
            root = Path(tmp)
            (root / 'harness').write_text('base')
            with self.assertRaisesRegex(RuntimeError, 'profile changed'):
                live105.execute(root, True, True)
            (root / 'single-wave').touch()
            with self.assertRaisesRegex(RuntimeError, 'profile changed'):
                live105.execute(root, True)
            dispatch.assert_not_called()

    def test_only_a_complete_original_receipt_can_advance_the_plan(self):
        with TemporaryDirectory() as tmp, patch.object(live105.subprocess, 'check_output', return_value='base'), \
                patch.object(live105, 'plan', return_value=[(1, live105.STABLE)]), \
                patch.object(live105.q, 'dispatch') as dispatch, patch.object(live105, 'collect') as collect:
            root = Path(tmp)
            (root / 'harness').write_text('base')
            (root / '1.intent').write_text('1 ' + live105.STABLE)
            with self.assertRaisesRegex(RuntimeError, 'never repeat'):
                live105.execute(root, True)
            (root / '1.receipt').write_text('1234')
            collect.return_value = ({'runId': 1234}, 1)
            live105.execute(root, True)
            collect.assert_called_once_with('1234', 1, live105.STABLE, 'base')
            self.assertEqual((root / 'samples.jsonl').read_text(), '{"runId": 1234}\n')
            collect.return_value = ({'runId': 1235}, 1)
            with self.assertRaisesRegex(RuntimeError, 'sample changed'):
                live105.execute(root, True)
            dispatch.assert_not_called()

    def test_completed_title_is_required_even_for_an_initially_queued_run(self):
        wrong = dict(status='completed', head_sha='base', head_branch='main', run_attempt=1,
                     path='.github/workflows/live105.yml', event='workflow_dispatch', display_title='other', id=1234)
        with patch.object(live105.q, 'get_run', side_effect=[{'status': 'queued'}, wrong]), \
                patch.object(live105.subprocess, 'run') as watch:
            with self.assertRaisesRegex(RuntimeError, 'unexpected run identity'):
                live105.collect('1234', 1, live105.STABLE, 'base')
            watch.assert_called_once()
