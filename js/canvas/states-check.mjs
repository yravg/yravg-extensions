#!/usr/bin/env node
// The state verdicts alone; flags as Milestonium tools/canvas-states-check.mjs: [--diff results.json] [--json out.json],
// plus --manifest f --boards <dir> [--config f]. Reads <out>/results.json when --diff is not given. Exits 0 after a
// run (as Milestonium's tool); 1 on a bad manifest, 2 when a setting is missing.
import { run } from './run.js';
process.exitCode = await run(process.argv.slice(2), 'states');
