import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'yravg-consumer-'));
function npm(cwd, ...args) {
  const cli = process.env.npm_execpath;
  const useNode = cli && /npm-cli\.js$/.test(cli);
  return execFileSync(useNode ? process.execPath : 'npm', useNode ? [cli,...args] : args, {cwd, encoding:'utf8'});
}
try {
  const [pkg] = JSON.parse(npm(root,'pack','--offline','--ignore-scripts','--json','--pack-destination',scratch));
  const names = new Set(pkg.files.map(f => f.path));
  for (const file of names) assert.match(file,/^(?:js\/(?!tests\/)|docs\/(?:standards\/|adopt-access-and-feedback\.md$)|README\.md$|LICENSE$|package\.json$)/,file);
  const consumer = join(scratch,'consumer');
  mkdirSync(consumer);
  writeFileSync(join(consumer,'package.json'),JSON.stringify({private:true,type:'module'}));
  npm(consumer,'install','--offline','--ignore-scripts','--no-audit','--no-fund','--no-package-lock',join(scratch,pkg.filename));
  const manifest = JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
  assert.equal(manifest.name,'@yravg/extensions');
  const bins = typeof manifest.bin === 'string' ? [manifest.bin] : Object.values(manifest.bin ?? {});
  assert(bins.length, 'missing canvas CLI');
  for(const entry of bins) assert(names.has(entry.replace(/^\.\//,'')),entry);
  const keys = Object.keys(manifest.exports);
  const required = JSON.parse(readFileSync(join(root,'js/tests/public-exports.json'),'utf8'));
  for (const key of required) assert(keys.includes(key), 'Missing public export: ' + key);
  const script = `import {readFileSync} from 'node:fs';
    import assert from 'node:assert/strict';
    for (const key of ${JSON.stringify(keys)}) {
      const name = '@yravg/extensions' + key.slice(1);
      if (name.endsWith('.css')) assert(readFileSync(new URL(import.meta.resolve(name)),'utf8').trim().length>0);
      else assert(Object.keys(await import(name)).length, name);
    }
    import { reportAttributes } from '@yravg/extensions/reports';
    import { signedStack } from '@yravg/extensions/charts';
    import { isCurrentProjectRequest } from '@yravg/extensions/project-scope';
    const ticket={scope:'fixture',visit:1,request:2};
    assert(isCurrentProjectRequest(ticket,{...ticket}));
    assert(!isCurrentProjectRequest(ticket,{...ticket,visit:2}));
    assert.equal(signedStack([8,-3,-4]).negative,-7);
    assert.equal(reportAttributes({orientation:'landscape'})['data-orientation'],'landscape');`;
  writeFileSync(join(consumer,'probe.mjs'),script);
  execFileSync(process.execPath,['probe.mjs'],{cwd:consumer,stdio:'inherit'});
  console.log(`Consumer PASS: ${keys.length} public imports, ${names.size} files, ${pkg.size} packed bytes`);
} finally { rmSync(scratch,{recursive:true,force:true,maxRetries:3}); }
