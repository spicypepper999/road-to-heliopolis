#!/usr/bin/env node
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ENTRY_MAP = {
  batch: 'scripts/playtest/batchRunner.ts',
  cli: 'scripts/playtest/agentCli.ts',
  analyze: 'scripts/playtest/analyzeBatch.ts',
};

const [mode, ...restArgs] = process.argv.slice(2);

if (!mode || !(mode in ENTRY_MAP)) {
  console.error('Usage: node scripts/playtest/run.mjs <batch|cli|analyze> [args...]');
  process.exit(1);
}

const rootDir = process.cwd();
const entryPoint = resolve(rootDir, ENTRY_MAP[mode]);
const tempDir = mkdtempSync(join(tmpdir(), 'rth-playtest-'));
const outfile = join(tempDir, `${mode}.mjs`);

try {
  await build({
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    sourcemap: 'inline',
    logLevel: 'silent',
    banner: {
      js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
    },
  });

  process.argv = [process.execPath, outfile, ...restArgs];
  await import(pathToFileURL(outfile).href);
} finally {
  try {
    rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
}
