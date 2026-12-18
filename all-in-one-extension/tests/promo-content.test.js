// Promo Helper — content-script fill of a Promo post (run against the all-in-one's tools/promo).
//   node promo-content.test.js ..
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2] + '/tools/promo';
const src = fs.readFileSync(EXT + '/content-wp.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

function page({ withSchedule = true, withGroup = true, withNotRunning = true } = {}) {
  const html = `<body class="wp-admin"><div id="poststuff">
    <input id="title" type="text">
    <div id="wp-content-wrap" class="html-active"><textarea id="content"></textarea></div>
    ${withGroup ? `<div class="postbox"><h2>Promo groups</h2><ul id="promo-groupchecklist">
       <li><label><input type="checkbox" value="5"> Home workshop</label></li>
       <li><label><input type="checkbox" value="6"> Seasonal</label></li></ul></div>` : ''}
    ${withSchedule ? `<div class="postbox"><h2>Schedule</h2><div class="inside">
       <label for="promo_start">Starts</label><input id="promo_start" type="text">
       <label for="promo_end">Ends</label><input id="promo_end" type="text"></div></div>` : ''}
    ${withNotRunning ? `<div class="postbox"><h2>When the promo is not running</h2><div class="inside">
       <h4>Before it starts</h4>
       <label><input type="radio" name="before_mode" value="text" checked> Show this text</label>
       <label><input type="radio" name="before_mode" value="nothing"> Show nothing</label>
       <h4>After it ends</h4>
       <label><input type="radio" name="after_mode" value="text" checked> Show this text</label>
       <label><input type="radio" name="after_mode" value="nothing"> Show nothing</label></div></div>` : ''}
  </div></body>`;
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_promo' });
  const w = dom.window;
  let listener;
  w.chrome = { runtime: { onMessage: { addListener: f => { listener = f; } } } };
  w.eval(src);
  const send = (type, payload) => new Promise(res => { const r = listener({ type, payload }, {}, res); if (r !== true) res(undefined); });
  return { w, send, d: w.document };
}

const payload = {
  label: 'Home · LinkedIn referral network workshop',
  html: '<article class="wsp-solo"><h3>Who Sends You Families?</h3></article>',
  group: 'Home workshop',
  start: '12/29/2026 00:00:00',
  end: '01/11/2027 23:59:59'
};

(async () => {
  // 1. Full Promo editor: everything fills, no leftovers to set by hand.
  let { send, d } = page();
  let res = await send('RRM_PROMO_FILL', payload);
  ok(res && res.ok, 'fill ok');
  ok(d.getElementById('title').value === payload.label, 'title = staff label');
  ok(d.getElementById('content').value === payload.html, 'content = promo html');
  const cbs = d.querySelectorAll('#promo-groupchecklist input');
  ok(cbs[0].checked && !cbs[1].checked, 'Home workshop ticked, Seasonal not');
  ok(d.getElementById('promo_start').value === '12/29/2026 00:00:00', 'start filled');
  ok(d.getElementById('promo_end').value === '01/11/2027 23:59:59', 'end filled');
  const nothings = [...d.querySelectorAll('input[type="radio"]')].filter(r => /nothing/.test(r.value));
  ok(nothings.length === 2 && nothings.every(r => r.checked), 'both "Show nothing" selected');
  const texts = [...d.querySelectorAll('input[type="radio"]')].filter(r => r.value === 'text');
  ok(texts.every(r => !r.checked), '"Show this text" deselected in both sections');
  ok((res.notes || []).length === 0, 'nothing left to set by hand');

  // 2. date-typed Schedule inputs get ISO (YYYY-MM-DD).
  ({ send, d } = page());
  d.getElementById('promo_start').setAttribute('type', 'date');
  await send('RRM_PROMO_FILL', payload);
  ok(d.getElementById('promo_start').value === '2026-12-29', 'date input → ISO');

  // 3. No Schedule / group / not-running box → reported as "set by hand", title+content still fill.
  ({ send, d } = page({ withSchedule: false, withGroup: false, withNotRunning: false }));
  res = await send('RRM_PROMO_FILL', payload);
  ok(res.ok && d.getElementById('content').value === payload.html, 'content still fills');
  ok(res.notes.some(n => /Promo group/.test(n)), 'missing group reported');
  ok(res.notes.some(n => /Schedule Starts/.test(n)) && res.notes.some(n => /Schedule Ends/.test(n)), 'missing schedule reported');
  ok(res.notes.some(n => /not running/.test(n)), 'missing not-running box reported');

  // 4. No #content (not a classic editor) → clean error, nothing touched.
  const bare = new JSDOM('<body><input id="title"></body>', { runScripts: 'outside-only' });
  let listener; bare.window.chrome = { runtime: { onMessage: { addListener: f => { listener = f; } } } };
  bare.window.eval(src);
  res = await new Promise(r => { const ret = listener({ type: 'RRM_PROMO_FILL', payload }, {}, r); if (ret !== true) r(undefined); });
  ok(res && res.error === 'no-content', 'no #content → no-content error');
  ok(bare.window.document.getElementById('title').value === '', 'title untouched when no content box');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
