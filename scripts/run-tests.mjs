import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const testsDir = join(rootDir, 'tests');
const testFiles = readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.ts'))
  .sort()
  .map((name) => join('tests', name));

if (testFiles.length === 0) {
  console.error('Không tìm thấy file test nào trong tests/*.test.ts');
  process.exit(1);
}

const isWin = process.platform === 'win32';
const tsxBin = join(rootDir, 'node_modules', '.bin', isWin ? 'tsx.cmd' : 'tsx');
const result = spawnSync(tsxBin, ['--tsconfig', 'tsconfig.app.json', '--test', ...testFiles], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: isWin,
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
