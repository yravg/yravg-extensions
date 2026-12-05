// Fails when cases/core-cases.json is stale against the JS rules (regenerate with node js/tests/gen-cases.mjs).
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const f = new URL('../../cases/core-cases.json', import.meta.url);
const before = readFileSync(f, 'utf8');
execFileSync(process.execPath, [new URL('./gen-cases.mjs', import.meta.url).pathname]);
const after = readFileSync(f, 'utf8');
if (before !== after) { console.error('cases/core-cases.json was stale; regenerated, commit it'); process.exit(1); }
console.log('cases/core-cases.json is current');
