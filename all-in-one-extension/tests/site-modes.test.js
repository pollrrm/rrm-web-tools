const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

const w = new JSDOM('', { runScripts: 'outside-only' }).window;
w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8') + '\n;window.__s = { rrmSiteForHost, rrmSiteMode };');
const { rrmSiteForHost, rrmSiteMode } = w.__s;

ok(rrmSiteForHost('www.ringringmarketing.com')?.id === 'rrm', 'www RRM host');
ok(rrmSiteForHost('rrmathome.com')?.id === 'rrmathome', 'bare rrmathome host');
ok(rrmSiteForHost('evil-ringringmarketing.com.example') === null, 'look-alike host rejected');
ok(rrmSiteMode('rrm', 'guide') === 'new', 'RRM guide is new way');
// SCMM revamp launched 2026-12-15 (same post types as RRM).
for (const tool of ['video', 'guide', 'training']) {
  ok(rrmSiteMode('scmm', tool) === 'new', `SCMM ${tool} is new way`);
  ok(rrmSiteMode('rrmathome', tool) === 'old', `RRM@home ${tool} is still old way`);
  ok(rrmSiteMode('hospice', tool) === 'old', `Hospice ${tool} is still old way`);
}
ok(rrmSiteMode('nope', 'video') === 'old', 'unknown site → old');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
