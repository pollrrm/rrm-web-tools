// Ported from tests/current-helpers/cover.test.js (original helper: marketing-guide-extension). Only file paths,
// script stripping and the site-modes.js preload changed; assertions are unchanged.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 40) => new Promise(r => setTimeout(r, ms));

(async () => {
  const html = fs.readFileSync(EXT + '/tools/guide/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const w = dom.window;
  let fetched = 0, scripts = 0;
  w.fetch = async () => { fetched++; throw new Error('should not download'); };
  w.alert = () => {};
  w.chrome = {
    tabs: { query: async () => [{ id: 1, url: 'https://www.ringringmarketing.com/wp-admin/post.php?post=5&action=edit' }], onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
    scripting: { executeScript: async () => { scripts++; return [{ result: 555 }]; } },
    runtime: { getManifest: () => ({ version: 'x' }) }
  };
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8')); w.eval(fs.readFileSync(EXT + '/tools/guide/sidepanel.js', 'utf8'));
  await tick();
  w.document.getElementById('bulk').value = 'Link: https://rrm-partner-assets.s3.us-east-2.amazonaws.com/x.pdf\nTitle: T\nSubheading: S\nBody:\nB';
  w.document.getElementById('extractBtn').click();
  const btn = w.document.getElementById('coverBtn');
  btn.disabled = false; btn.click();
  await tick();
  ok(scripts === 1 && fetched === 0, 'probe ran, PDF not downloaded');
  ok(/already has a Picture/.test(w.document.getElementById('coverPreview').textContent), 'message shown');
  ok(btn.textContent === 'Already has a picture', 'button label');
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
