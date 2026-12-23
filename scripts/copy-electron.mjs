import { execFileSync } from 'node:child_process';
import { renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Resolve the local TypeScript compiler directly. Calling `npx` by name fails
// on some Windows installations because Node cannot spawn the npx.cmd shim.
const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const tsc = join(projectRoot, 'node_modules', 'typescript', 'bin', 'tsc');

execFileSync(process.execPath, [tsc, '-p', 'tsconfig.electron.json'], {
  cwd: projectRoot,
  stdio: 'inherit',
});

renameSync(join(projectRoot, 'dist-electron', 'main.js'), join(projectRoot, 'dist-electron', 'main.cjs'));
renameSync(join(projectRoot, 'dist-electron', 'preload.js'), join(projectRoot, 'dist-electron', 'preload.cjs'));
