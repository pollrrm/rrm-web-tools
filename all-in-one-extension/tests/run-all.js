// Runs every *.test.js in this folder against the extension root (argv[2]).
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ext = path.resolve(process.argv[2] || '..');
let failed = 0;
for (const f of fs.readdirSync(__dirname).filter(n => n.endsWith('.test.js')).sort()) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f), ext], { encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  const summary = out.trim().split('\n').filter(l => /passed, \d+ failed|FAIL|Error/.test(l));
  console.log(`${f}: ${summary.length ? summary.join(' | ') : out.trim().slice(-300)}`);
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
