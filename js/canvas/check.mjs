#!/usr/bin/env node
// The canvas check, one command (docs/standards/canvas-boards.md): lock check, board diff, one PASS / FAIL line per
// board state. Exit 1 when anything fails.  yravg-canvas-check <app-url> [--manifest f] [--boards d] ...  (--help)
import { run } from './run.js';
process.exitCode = await run(process.argv.slice(2), 'check');
