"""Asset readback retries must never change the fixture or retry a failed assertion."""
import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('metadata', Path(__file__).with_name('qualify-metadata.py'))
metadata = importlib.util.module_from_spec(spec)
spec.loader.exec_module(metadata)


class Download(unittest.TestCase):
    release = {'assets': [{'name': 'asset.txt', 'id': 73}]}

    def test_interrupted_read_repeats_the_same_asset_once(self):
        with patch.object(metadata, 'gh', side_effect=[RuntimeError('unexpected end of JSON input'), 'new bytes']) as gh:
            self.assertEqual(metadata.bytes_of(self.release), 'new bytes')
        self.assertEqual([call.args for call in gh.call_args_list], [
            ('api', f'{metadata.API}/releases/assets/73', '-H', 'Accept: application/octet-stream')
        ] * 2)

    def test_failed_second_read_stays_failed(self):
        with patch.object(metadata, 'gh', side_effect=RuntimeError('unexpected end of JSON input')) as gh:
            with self.assertRaisesRegex(RuntimeError, 'unexpected end'):
                metadata.bytes_of(self.release)
        self.assertEqual(gh.call_count, 2)

    def test_denied_or_different_bytes_do_not_retry(self):
        with patch.object(metadata, 'gh', side_effect=RuntimeError('HTTP 403')) as gh:
            with self.assertRaisesRegex(RuntimeError, 'HTTP 403'):
                metadata.bytes_of(self.release)
        gh.assert_called_once()
        with patch.object(metadata, 'gh', return_value='other bytes') as gh:
            self.assertEqual(metadata.bytes_of(self.release), 'other bytes')
        gh.assert_called_once()
