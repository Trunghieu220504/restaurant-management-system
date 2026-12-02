import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from monitor import backup_age_hours, evaluate, notify, send_alert


class MonitorTests(unittest.TestCase):
    def test_thresholds_without_filling_real_disk(self):
        self.assertEqual(evaluate(80, 90, 26, True), [])
        self.assertEqual(evaluate(81, 91, 27, False), [
            'disk_above_80_percent', 'memory_above_90_percent',
            'backup_older_than_26_hours', 'https_smoke_failed'])

    def test_missing_or_invalid_backup_status_triggers_stale_backup_check(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'latest.json'
            self.assertEqual(backup_age_hours(path), float('inf'))
            path.write_text('{', encoding='utf-8')
            self.assertEqual(backup_age_hours(path), float('inf'))
            path.write_text('{"status": "PASS"}', encoding='utf-8')
            self.assertLess(backup_age_hours(path), 1)

    @patch('monitor.send_alert')
    def test_notification_tracks_changes_and_recovers(self, send):
        with tempfile.TemporaryDirectory() as directory:
            state = Path(directory) / 'last-alert.json'
            self.assertEqual(notify([], 'webhook', state), 'unchanged')
            self.assertEqual(notify(['https_smoke_failed'], None, state), 'disabled')
            self.assertEqual(notify(['https_smoke_failed'], 'webhook', state), 'sent')
            self.assertEqual(notify(['https_smoke_failed'], 'webhook', state), 'unchanged')
            self.assertEqual(notify(['disk_above_80_percent'], 'webhook', state), 'sent')
            self.assertEqual(notify([], 'webhook', state), 'sent')
            self.assertEqual(notify([], 'webhook', state), 'unchanged')
            self.assertEqual(send.call_count, 3)
            self.assertIn('recovered', send.call_args.args[1])

    @patch('monitor.send_alert', side_effect=[OSError('delivery failed'), None])
    def test_failed_notification_is_retried(self, send):
        with tempfile.TemporaryDirectory() as directory:
            state = Path(directory) / 'last-alert.json'
            failures = ['backup_older_than_26_hours']
            self.assertEqual(notify(failures, 'webhook', state), 'failed')
            self.assertFalse(state.exists())
            self.assertEqual(notify(failures, 'webhook', state), 'sent')
            self.assertEqual(json.loads(state.read_text(encoding='utf-8')), failures)
            self.assertEqual(send.call_count, 2)

    @unittest.skipUnless(os.name == 'posix', 'Webhook file requires POSIX permissions')
    @patch('monitor.build_opener')
    def test_https_webhook_posts_only_the_message(self, build_opener):
        with tempfile.TemporaryDirectory() as directory:
            config = Path(directory) / 'webhook.url'
            config.write_text('http://example.invalid/webhook', encoding='utf-8')
            config.chmod(0o600)
            with self.assertRaises(ValueError):
                send_alert(config, 'test alert')
            build_opener.assert_not_called()
            config.write_text('https://example.invalid/webhook', encoding='utf-8')
            opener = build_opener.return_value
            opener.open.return_value.__enter__.return_value.status = 204
            send_alert(config, 'test alert')
            request = opener.open.call_args.args[0]
            self.assertEqual(request.get_method(), 'POST')
            self.assertEqual(json.loads(request.data), {'text': 'test alert'})
            self.assertIsNone(build_opener.call_args.args[0].redirect_request(None, None, 302, '', {}, 'https://elsewhere.invalid/'))
