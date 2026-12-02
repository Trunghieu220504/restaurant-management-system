"""Host health checker for systemd. Journal output contains no credential values."""
import json
import os
import shutil
import time
from http.client import HTTPException
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, build_opener

from smoke import NoRedirect, run


def evaluate(disk_percent, memory_percent, backup_age_hours, http_ok):
    failures = []
    if disk_percent > 80:
        failures.append('disk_above_80_percent')
    if memory_percent > 90:
        failures.append('memory_above_90_percent')
    if backup_age_hours > 26:
        failures.append('backup_older_than_26_hours')
    if not http_ok:
        failures.append('https_smoke_failed')
    return failures


def backup_age_hours(path):
    try:
        status = json.loads(path.read_text(encoding='utf-8'))
        if isinstance(status, dict) and status.get('status') == 'PASS':
            return (time.time() - path.stat().st_mtime) / 3600
    except (OSError, ValueError):
        pass
    return float('inf')


def collect_failures():
    disk = shutil.disk_usage('/var/lib/docker')
    memory = {}
    for line in Path('/proc/meminfo').read_text().splitlines():
        key, value = line.split(':', 1)
        memory[key] = int(value.strip().split()[0])
    latest = Path(os.environ.get('BACKUP_STATUS_FILE', '/var/backups/restaurant/staging/latest.json'))
    origin = os.environ.get('RESTAURANT_ORIGIN', 'https://staging.quanlynh.id.vn')
    return evaluate(disk.used / disk.total * 100, (1 - memory['MemAvailable'] / memory['MemTotal']) * 100,
                    backup_age_hours(latest), run(origin)['status'] == 'PASS')


def send_alert(webhook_file, message):
    if not webhook_file.is_file() or webhook_file.is_symlink() or webhook_file.stat().st_mode & 0o077:
        raise ValueError('Webhook URL file must be private')
    url = webhook_file.read_text(encoding='utf-8').strip()
    target = urlsplit(url)
    if target.scheme != 'https' or not target.hostname or target.username is not None or target.fragment:
        raise ValueError('Webhook must be an HTTPS endpoint')
    request = Request(url, data=json.dumps({'text': message}).encode('utf-8'),
                      headers={'Content-Type': 'application/json'}, method='POST')
    with build_opener(NoRedirect()).open(request, timeout=10) as response:
        if not 200 <= response.status < 300:
            raise OSError('Webhook rejected the notification')


def notify(failures, webhook_file, state_file):
    if not webhook_file:
        return 'disabled'
    try:
        try:
            previous = json.loads(state_file.read_text(encoding='utf-8'))
        except FileNotFoundError:
            previous = []
        if previous == failures:
            return 'unchanged'

        message = ('Restaurant monitor failed: ' + ', '.join(failures) if failures
                   else 'Restaurant monitor recovered: all checks passed.')
        temporary = state_file.with_suffix('.tmp')
        temporary.write_text(json.dumps(failures), encoding='utf-8')
        send_alert(Path(webhook_file), message)
        temporary.replace(state_file)
        return 'sent'
    except (OSError, ValueError, HTTPException):
        # Network errors can include the webhook URL. Keep credential values out of the journal.
        return 'failed'


if __name__ == '__main__':
    try:
        failures = collect_failures()
    except (OSError, ValueError, KeyError, ZeroDivisionError):
        failures = ['host_checks_unavailable']
    state_file = Path(os.environ.get('RUNTIME_DIRECTORY', '/run/restaurant-monitor')) / 'last-alert.json'
    notification = notify(failures, os.environ.get('MONITOR_WEBHOOK_URL_FILE'), state_file)
    failed = bool(failures) or notification == 'failed'
    result = {'status': 'FAIL' if failed else 'PASS', 'failures': failures, 'notification': notification}
    print(json.dumps(result))
    raise SystemExit(failed)
