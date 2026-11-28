// Import first in vm-based tests: re-runs the script with --experimental-vm-modules when the
// flag is missing, so `node --test <file>` works without it.
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

if (typeof vm.SourceTextModule !== 'function') {
  const { status, signal } = spawnSync(
    process.execPath,
    ['--experimental-vm-modules', '--disable-warning=ExperimentalWarning', ...process.argv.slice(1)],
    { stdio: 'inherit' },
  );
  process.exit(signal ? 1 : (status ?? 1));
}
