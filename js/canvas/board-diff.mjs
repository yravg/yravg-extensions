#!/usr/bin/env node
// The board diff alone; flags as Milestonium tools/board-diff.mjs: <url> [--only F04,F19] [--tol 24] [--max 1]
// [--out .checkpoints/board-diff] [--board-only], plus --boards <dir> [--manifest f] [--config f]. Exits 0 after a run
// (as Milestonium's tool); 1 on a bad manifest, 2 when a setting is missing.
import { run } from './run.js';
process.exitCode = await run(process.argv.slice(2), 'board-diff');
