from contextlib import redirect_stdout
import importlib.util
import io
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('diagnostic', Path(__file__).with_name('compare-gitea.py'))
diagnostic = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diagnostic)


class GiteaMeasurements(unittest.TestCase):
    def test_setup_and_downloads_do_not_count_as_node_runtime(self):
        result = diagnostic.durations('0\n12\n12.250\n13\n13.310\n14\n')
        self.assertEqual(result, dict(setup=12000000, create=250000, overwrite=310000,
                                      verification_cleanup=1440000, lifecycle=14000000))
        for invalid in ('0\n1\n2\n3\n4', '0\n1\n2\n1\n4\n5'):
            with self.assertRaises(ValueError):
                diagnostic.durations(invalid)

    def test_require_all_samples_and_keep_the_noise_cap(self):
        with self.assertRaises(ValueError):
            diagnostic.score([100] * 6, [100] * 5)
        base = [100, 200] * 3
        self.assertFalse(diagnostic.score(base, [115, 230] * 3)['passed'])
        self.assertTrue(diagnostic.score(base, [99, 198] * 3)['passed'])

    def test_action_steps_gate_but_container_startup_does_not(self):
        def run(**slow):
            steps = dict(create=100, overwrite=100, lifecycle=1000)
            samples = dict(stable=[steps] * 6, candidate=[{**steps, **slow}] * 6)
            with redirect_stdout(io.StringIO()) as log:
                return diagnostic.report(samples), log.getvalue()

        passed, log = run(lifecycle=2000)
        self.assertTrue(passed)
        self.assertRegex(log, r'Gitea diagnostic lifecycle against v[\d.]+ .*"delta": 1\.0')
        for step in ('create', 'overwrite'):
            self.assertFalse(run(**{step: 120})[0])
