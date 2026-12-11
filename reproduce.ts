import { execFileSync, } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir, } from 'node:os';
import {
  join,
  resolve,
} from 'node:path';
import {
  argv,
  env,
  exit,
} from 'node:process';

const rawBin = env.OXLINT_BIN ?? 'oxlint';
const oxlintBin = rawBin.includes('/') || rawBin.includes('\\') ? resolve(rawBin) : rawBin;
const assertPruned = argv.includes('--assert-pruned');
const assertControlOnly = argv.includes('--assert-control-only');

const workDir = mkdtempSync(join(tmpdir(), 'oxlint-symlink-walk-repro-'));

try {
  mkdirSync(join(workDir, '.git'));
  for (let i = 0; i < 6; i += 1) {
    const folder = join(workDir, 'src', `f${i}`);
    mkdirSync(folder, { recursive: true, });
    writeFileSync(join(folder, 'index.ts'), `export const value${i} = ${i};\n`);
  }
  for (let i = 0; i < 5; i += 1) {
    const usesDir = join(workDir, 'src', `f${i}`, 'uses');
    mkdirSync(usesDir, { recursive: true, });
    for (let j = i + 1; j <= i + 2; j += 1) {
      if (j < 6) {
        symlinkSync(`../../f${j}`, join(usesDir, `f${j}`));
      }
    }
  }
  writeFileSync(
    join(workDir, '.oxlintrc.json'),
    `${JSON.stringify({ ignorePatterns: ['**/uses'], }, null, 2)}\n`,
  );

  const runArm = (label: string, extraArgs: string[]): { opensUnderUses: number; listedFiles: number } => {
    const traceFile = join(workDir, `openat-${label}.log`);
    const stdout = execFileSync(
      'strace',
      ['-f', '-e', 'trace=openat', '-o', traceFile, oxlintBin, ...extraArgs, '--debug', 'files'],
      { cwd: workDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], },
    );
    const traceLines = readFileSync(traceFile, 'utf8').split('\n');
    const opensUnderUses = traceLines.filter((line) => line.includes('/uses')).length;
    const listedFiles = stdout.split('\n').filter((line) => line.trim().length > 0).length;
    return { opensUnderUses, listedFiles, };
  };

  const cliControl = runArm('cli', ['--ignore-pattern', '**/uses']);
  console.log(JSON.stringify({ arm: 'cli-ignore-pattern', ...cliControl, }));
  if (cliControl.opensUnderUses !== 0) {
    console.error(`Expected 0 openat calls under /uses with --ignore-pattern, got ${cliControl.opensUnderUses}`);
    exit(2);
  }
  if (assertControlOnly) {
    exit(0);
  }

  const configOnly = runArm('config', []);
  console.log(JSON.stringify({ arm: 'config-ignorePatterns', ...configOnly, }));

  if (assertPruned && configOnly.opensUnderUses > 0) {
    console.error(
      `Reproduced: config ignorePatterns performed ${configOnly.opensUnderUses} openat calls under /uses (CLI --ignore-pattern performed ${cliControl.opensUnderUses}).`,
    );
    exit(1);
  }
}
finally {
  rmSync(workDir, { recursive: true, force: true, });
}
