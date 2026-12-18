// Ported from tests/current-helpers/paste.test.js (original helper: training-extension). Only file paths,
// script stripping and the site-modes.js preload changed; assertions are unchanged.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
const html = fs.readFileSync(EXT + '/tools/training/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
const dom = new JSDOM(html, { runScripts: 'outside-only' });
const w = dom.window;
w.chrome = { tabs: { query: async () => [{ id: 1, url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training' }], onActivated: { addListener() {} }, onUpdated: { addListener() {} } } };
// Stubs for browser image APIs jsdom lacks. Simulated Outlook copy = 1815x867 PNG, 2.4 MB.
let qualities = [];
w.createImageBitmap = async (f) => ({ width: f._w, height: f._h, close() {} });
w.OffscreenCanvas = class { constructor(wd, h) { this.width = wd; this.height = h; }
  getContext() { return { fillRect() {}, drawImage() {}, set fillStyle(v) {} }; }
  async convertToBlob({ type, quality }) { qualities.push(quality); const size = quality > 0.7 ? 1200 * 1024 : 400 * 1024; return new w.Blob([new Uint8Array(size)], { type }); } };
w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8')); w.eval(fs.readFileSync(EXT + '/tools/training/sidepanel.js', 'utf8') + '\n;window.__t = { parseEmail, renderCards, setParsed: v => { parsedTrainings = v; }, get: () => parsedTrainings };');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = () => new Promise(r => setTimeout(r, 50));
const mkFile = (type, size, wd, h) => { const f = new w.File([new Uint8Array(size)], 'image.png', { type }); f._w = wd; f._h = h; return f; };
const pasteEvt = (target, items) => { const e = new w.Event('paste', { bubbles: true, cancelable: true }); e.clipboardData = { items }; target.dispatchEvent(e); return e; };

(async () => {
  const t = w.__t.parseEmail('Cemetery\nTitle: What Types of Ads Work Best for Cemeteries?\nShort Description: Lead\nBody\nYT Link: https://youtu.be/psHWY6o4NQc')[0];
  w.__t.setParsed([t]); w.__t.renderCards();
  const zone = w.document.querySelector('.pic-zone');

  // Big PNG from Outlook → re-encoded JPEG ≤1600 wide, under 900 KB
  const png = mkFile('image/png', 2400 * 1024, 1815, 867);
  pasteEvt(zone, [{ kind: 'string', type: 'text/html' }, { kind: 'file', type: 'image/png', getAsFile: () => png }]);
  await tick();
  const p = w.__t.get()[0].picture;
  ok(p && p.filename === 'what-types-of-ads-work-best-for-cemeteries-training-thumb.jpg', 'filename ' + (p && p.filename));
  ok(p.width === 1600 && p.height === 764, `resized ${p.width}x${p.height}`);
  ok(p.bytes <= 900 * 1024, 'under 900 KB');
  ok(qualities[0] === 0.85 && qualities.length > 1, 'quality stepped down: ' + qualities.join(','));
  ok(!zone.querySelector('.pic-preview').hidden, 'preview shown');
  console.log('info line:', zone.querySelector('.pic-info').textContent);

  // Remove
  zone.querySelector('.pic-remove').click();
  ok(w.__t.get()[0].picture === null && zone.querySelector('.pic-preview').hidden, 'remove clears');

  // Small JPEG kept as-is
  qualities = [];
  const jpg = mkFile('image/jpeg', 300 * 1024, 1200, 600);
  pasteEvt(zone, [{ kind: 'file', type: 'image/jpeg', getAsFile: () => jpg }]);
  await tick();
  ok(w.__t.get()[0].picture.bytes === 300 * 1024 && qualities.length === 0, 'small jpeg kept original');

  // Text-only clipboard → friendly warning
  pasteEvt(zone, [{ kind: 'string', type: 'text/plain' }]);
  ok(/No picture on the clipboard/.test(zone.querySelector('.pic-status').textContent), 'no-image warning');

  // Document-level fallback when the focused box isn't the event target
  w.__t.get()[0].picture = null;
  zone.focus();
  pasteEvt(w.document.body, [{ kind: 'file', type: 'image/png', getAsFile: () => png }]);
  await tick();
  ok(w.__t.get()[0].picture && /\.jpg$/.test(w.__t.get()[0].picture.filename), 'document fallback routes paste');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
