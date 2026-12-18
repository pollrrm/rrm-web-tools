// All tools' content scripts share ONE isolated world per page in a single
// extension. This proves they load side by side (no duplicate top-level names)
// and that each message type is answered only by its own tool.
// ISO_ORIGINALS=1 evaluates the unwrapped original helpers instead (expected to throw).
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

const ROOT = path.join(EXT, '..');
const TOOLS = process.env.ISO_ORIGINALS
  ? { training: ROOT + '/training-extension/content-wp.js', guide: ROOT + '/marketing-guide-extension/content-wp.js' }
  : { training: EXT + '/tools/training/content-wp.js', guide: EXT + '/tools/guide/content-wp.js' };
if (fs.existsSync(EXT + '/tools/video/content-wp.js') && !process.env.ISO_ORIGINALS) TOOLS.video = EXT + '/tools/video/content-wp.js';
if (fs.existsSync(EXT + '/tools/promo/content-wp.js') && !process.env.ISO_ORIGINALS) TOOLS.promo = EXT + '/tools/promo/content-wp.js';

// Classic <script> elements share one global lexical scope — like content
// scripts in one isolated world (window.eval would give each file its own).
const { VirtualConsole } = require('jsdom');
const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => errors.push(e));
const w = new JSDOM('<body class="wp-admin post-type-post"><input id="title"></body>', {
  runScripts: 'dangerously', url: 'https://www.rrmathome.com/wp-admin/post-new.php', virtualConsole: vc
}).window;
const listeners = [];
w.chrome = {
  runtime: { onMessage: { addListener: f => listeners.push(f) } },
  storage: { local: { get: async () => ({}), remove: async () => {}, set: async () => {} } }
};
w.CSS = w.CSS || { escape: s => s };

for (const file of Object.values(TOOLS)) {
  const el = w.document.createElement('script');
  el.textContent = fs.readFileSync(file, 'utf8');
  w.document.body.appendChild(el);
}
const threw = errors[0] ? (errors[0].detail || errors[0]) : null;
ok(!threw, 'all content scripts load together: ' + (threw && threw.message));

// Which listeners claim (return true = async response) each message type?
const claims = (type, payload = {}) => listeners.map((f, i) => {
  try { return f({ type, payload }, {}, () => {}) === true ? i : -1; } catch { return -1; }
}).filter(i => i >= 0);

if (!threw) {
  ok(listeners.length >= Object.keys(TOOLS).length, `listeners registered: ${listeners.length}`);
  const tr = claims('RRM_TRAINING_FILL_POST', { title: '' });
  const gd = claims('RRM_GUIDE_FILL_POST', { title: '' });
  ok(tr.length === 1, 'RRM_TRAINING_FILL_POST answered by exactly one listener: ' + JSON.stringify(tr));
  ok(gd.length === 1, 'RRM_GUIDE_FILL_POST answered by exactly one listener: ' + JSON.stringify(gd));
  ok(tr[0] !== gd[0], 'different tools answer training vs guide');
  if (TOOLS.video) {
    const vd = claims('RRM_FILL_POST', { title: '' });
    ok(vd.length === 1 && vd[0] !== tr[0] && vd[0] !== gd[0], 'RRM_FILL_POST answered only by the video tool: ' + JSON.stringify(vd));
  }
  if (TOOLS.promo) {
    const pr = claims('RRM_PROMO_FILL', { html: '' });
    ok(pr.length === 1 && ![tr[0], gd[0]].includes(pr[0]), 'RRM_PROMO_FILL answered only by the promo tool: ' + JSON.stringify(pr));
  }
  ok(claims('SOMETHING_ELSE').length === 0, 'unknown message types are ignored');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
