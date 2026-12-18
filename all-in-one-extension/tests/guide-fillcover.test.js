// Ported from tests/current-helpers/fillcover.test.js (original helper: marketing-guide-extension). Only file paths,
// script stripping and the site-modes.js preload changed; assertions are unchanged.
// End-to-end (mocked): side panel Fill This Post → content script fills the
// page → side panel renders + uploads the PDF cover → page's Picture step done.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 60) => new Promise(r => setTimeout(r, ms));

function wpPage(thumbId) {
  const html = `<body class="post-type-rrm_guide"><form id="post"><div id="poststuff">
    <input id="title"><div id="wp-content-wrap" class="html-active"><textarea id="content"></textarea></div>
    <div class="postbox"><h2 class="hndle">Industries</h2><ul id="rrm_industrychecklist">
      <li><label><input type="checkbox"> Cemetery</label></li><li><label><input type="checkbox"> Funeral</label></li></ul></div>
    <div class="postbox"><h2 class="hndle">Guide download</h2><div class="inside"><p>PDF address</p><input type="url"></div></div>
    <div id="authordiv"><select id="post_author_override"><option value="7">Welton Hong (welton@x.com)</option></select></div>
    <input type="hidden" id="_thumbnail_id" value="${thumbId}">
  </div></form></body>`;
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_guide' });
  let l; dom.window.chrome = { runtime: { onMessage: { addListener: f => { l = f; } } } };
  dom.window.CSS = dom.window.CSS || { escape: s => s };
  dom.window.eval(fs.readFileSync(EXT + '/tools/guide/content-wp.js', 'utf8'));
  return { w: dom.window, d: dom.window.document, deliver: (m) => new Promise(res => { if (l(m, {}, res) !== true) res(); }) };
}

async function run(thumbId) {
  const wp = wpPage(thumbId);
  let uploads = 0, downloads = 0;
  const html = fs.readFileSync(EXT + '/tools/guide/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const w = dom.window;
  w.alert = () => {};
  w.fetch = async () => { downloads++; const b = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1]).buffer; return { ok: true, arrayBuffer: async () => b }; };
  w.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({
    getPage: async () => ({ getViewport: ({ scale }) => ({ width: 600 * scale, height: 800 * scale }), render: () => ({ promise: Promise.resolve() }) }),
    destroy() {} }) }) };
  w.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {}, set fillStyle(v) {} });
  w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,AAAA';
  w.chrome = {
    tabs: { query: async () => [{ id: 1, url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_guide' }],
            onActivated: { addListener() {} }, onUpdated: { addListener() {} },
            sendMessage: async (id, m) => wp.deliver(m) },
    scripting: { executeScript: async ({ func, args }) => {
      if (func.name === 'rrmUploadCoverAndSetFeatured') { uploads++; wp.d.getElementById('_thumbnail_id').value = '901'; return [{ result: { ok: true, id: 901, url: 'u', featuredSet: true } }]; }
      // probe runs against the WP page DOM
      const tid = wp.d.getElementById('_thumbnail_id'); const v = parseInt(tid.value, 10);
      return [{ result: Number.isFinite(v) && v > 0 ? v : 0 }];
    } },
    runtime: { getManifest: () => ({ version: 'x' }), getURL: s => s }
  };
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8')); w.eval(fs.readFileSync(EXT + '/tools/guide/sidepanel.js', 'utf8'));
  await tick();
  w.document.getElementById('bulk').value = 'Link: https://rrm-partner-assets.s3.us-east-2.amazonaws.com/x.pdf\nTitle: The Social Media Confidence Checklist for Funeral Homes\nSubheading: S\nBody:\nB';
  w.document.getElementById('extractBtn').click();
  const btn = w.document.querySelector('.fill-post-btn');
  btn.disabled = false; btn.click();
  await tick(300);
  const step = wp.d.querySelector('#rrm-guide-progress-panel li[data-key="picture"]');
  return { wp, uploads, downloads, step, panel: wp.d.getElementById('rrm-guide-progress-panel'), preview: w.document.getElementById('coverPreview') };
}

(async () => {
  // New guide (no picture): fields filled, cover uploaded + set, Picture step done
  let r = await run(-1);
  ok(r.wp.d.getElementById('title').value === 'The Social Media Confidence Checklist for Funeral Homes', 'title filled');
  ok(r.wp.d.querySelector('input[type="url"]').value === 'https://rrm-partner-assets.s3.us-east-2.amazonaws.com/x.pdf', 'PDF address filled');
  ok(r.downloads === 1 && r.uploads === 1, `cover downloaded + uploaded once (d=${r.downloads}, u=${r.uploads})`);
  ok(r.wp.d.getElementById('_thumbnail_id').value === '901', 'picture set');
  ok(r.step && r.step.dataset.status === 'done', 'Picture step done: ' + (r.step && r.step.textContent.trim()));
  ok(r.panel.dataset.state === 'success', 'panel success');
  ok(/Image ID/.test(r.preview.textContent), 'cover preview on card');

  // Guide that already has a picture: nothing downloaded/uploaded, step skipped
  r = await run(555);
  ok(r.downloads === 0 && r.uploads === 0, 'no download/upload when picture exists');
  ok(r.step && r.step.dataset.status === 'skipped', 'Picture step skipped');
  ok(r.wp.d.getElementById('_thumbnail_id').value === '555', 'existing picture kept');
  ok(r.panel.dataset.state === 'success', 'panel success (skipped counts as ok)');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
