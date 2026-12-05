"""Exercise the restore-drill helpers with a fake SQL runner, never a live database."""
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

RELEASE = Path(__file__).resolve().parent
MODULES = RELEASE.parents[1] / 'src' / 'Modules'
DRILL_DATABASE = 'RestaurantRestore_20261206T031500_4242'


class RestoreScriptTests(unittest.TestCase):
    def run_script(self, name, arguments, database='RestaurantProduction'):
        bash = os.environ.get('RELEASE_BASH') or shutil.which('bash')
        self.assertIsNotNone(bash)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            # Git Bash accepts C:/ paths; the fixture contains no shell metacharacters.
            path = root.as_posix()
            common = f'''
set -euo pipefail
DATABASE={database}
flock() {{ :; }}
sql_run() {{ cat > "$TEST_ROOT/sql.txt"; }}
'''
            (root / 'common.sh').write_text(common, encoding='utf-8', newline='\n')
            script = (RELEASE / name).read_text(encoding='utf-8-sig')
            script = script.replace('source /usr/local/lib/restaurant/common.sh', 'source "$TEST_ROOT/common.sh"')
            script = script.replace('/run/lock/restaurant-restore.lock', path + '/restore.lock')
            (root / name).write_text(script, encoding='utf-8', newline='\n')
            env = {**os.environ, 'TEST_ROOT': path}
            result = subprocess.run([bash, str(root / name), *arguments], env=env, capture_output=True, text=True,
                                    timeout=15)
            sql = (root / 'sql.txt').read_text(encoding='utf-8') if (root / 'sql.txt').exists() else ''
            return result, sql

    def test_cleanup_drops_only_the_requested_drill_database(self):
        result, sql = self.run_script('restore-drill-cleanup.sh', [DRILL_DATABASE])
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(f'DROP DATABASE [{DRILL_DATABASE}];', sql)
        self.assertEqual(sql.count('DROP DATABASE'), 1)
        self.assertIn('"status":"DRILL_DATABASE_DROPPED"', result.stdout)

    def test_cleanup_rejects_anything_that_is_not_a_generated_drill_name(self):
        rejected = [
            [],
            [DRILL_DATABASE, DRILL_DATABASE],
            [''],
            ['RestaurantProduction'],
            ['RestaurantManagement'],
            ['master'],
            ['RestaurantRestore_'],
            ['RestaurantRestore_20261206T031500'],
            ['RestaurantRestore_20261206T031500_4242; DROP DATABASE master'],
            [DRILL_DATABASE + ']'],
            ['restaurantrestore_20261206T031500_4242'],
        ]
        for arguments in rejected:
            with self.subTest(arguments=arguments):
                result, sql = self.run_script('restore-drill-cleanup.sh', arguments)
                self.assertEqual(result.returncode, 2, result.stdout + result.stderr)
                self.assertEqual(sql, '')

    def test_cleanup_never_drops_the_configured_application_database(self):
        result, sql = self.run_script('restore-drill-cleanup.sh', [DRILL_DATABASE], database=DRILL_DATABASE)
        self.assertEqual(result.returncode, 2, result.stdout + result.stderr)
        self.assertEqual(sql, '')

    def test_restore_drill_rejects_invalid_object_names_before_touching_anything(self):
        rejected = [
            [],
            ['../RestaurantProduction-20261206T031500Z-1.bak.age'],
            ['RestaurantProduction-20261206T031500Z-1.bak'],
            ['RestaurantProduction-20261206T031500Z-1.bak.age; id'],
        ]
        for arguments in rejected:
            with self.subTest(arguments=arguments):
                result, sql = self.run_script('restore-drill.sh', arguments)
                self.assertEqual(result.returncode, 2, result.stdout + result.stderr)
                self.assertEqual(sql, '')

    def test_restore_drill_schema_check_covers_every_module_with_migrations(self):
        script = (RELEASE / 'restore-drill.sh').read_text(encoding='utf-8')
        values = script.split('INSERT @schemas VALUES', 1)[1].split(';', 1)[0]
        checked = set(re.findall(r"N'(\w+)'", values))
        expected = set()
        for module in MODULES.iterdir():
            if not any(module.rglob('*ModelSnapshot.cs')):
                continue
            schemas = {match for file in module.rglob('*DbContext.cs')
                       for match in re.findall(r'const string Schema = "(\w+)"', file.read_text(encoding='utf-8-sig'))}
            self.assertEqual(len(schemas), 1, f'{module.name} must declare one schema')
            expected |= schemas
        self.assertGreaterEqual(len(expected), 9)
        self.assertEqual(checked, expected)


if __name__ == '__main__':
    unittest.main()
