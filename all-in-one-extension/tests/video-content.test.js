// Video content script on the revamped Videos editor (post_type=rrm_video).
// "Videos" is never an Industries term (the post type IS Videos): it is dropped
// from the path. SCMM sends only ["Videos"] (from the panel and from the Web
// Support Tools page), so its Industries are left blank (Poll 2026-12-16);
// RRM's ["Funeral", "Videos"] still ticks Funeral.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const src = fs.readFileSync(EXT + '/tools/video/content-wp.js', 'utf8');

function page(url, terms) {
  const html = `<body class="wp-admin post-type-rrm_video"><form id="post"><div id="poststuff">
    <input id="title"><div id="wp-content-wrap" class="html-active"><textarea id="content"></textarea></div>
    <div class="postbox" id="rrm_industrydiv"><h2 class="hndle">Industries</h2><ul id="rrm_industrychecklist">
      ${terms.map((t, i) => `<li><label><input type="checkbox" value="${i + 3}"> ${t}</label></li>`).join('')}</ul></div>
    <div class="postbox" id="rrmw-video"><h2 class="hndle">YouTube</h2><div class="inside"><input type="text" id="rrmw-youtube"></div></div>
  </div></form></body>`;
  const w = new JSDOM(html, { runScripts: 'outside-only', url }).window;
  const listeners = [];
  w.chrome = {
    runtime: { onMessage: { addListener: f => listeners.push(f) } },
    storage: { local: { get: async () => ({}), remove: async () => {} } }
  };
  w.CSS = w.CSS || { escape: s => s };
  w.eval(src);
  const send = (payload) => new Promise(res => {
    for (const l of listeners) if (l({ type: 'RRM_FILL_POST', payload }, {}, res) === true) return;
    res();
  });
  return { d: w.document, send };
}
const step = (d, k) => d.querySelector(`#rrm-progress-panel li[data-key="${k}"]`);
const payload = { title: 'T', content: '<p>C</p>', ytId: 'RBF4HpBuJ7I', categories: ['Videos'] };

(async () => {
  // SCMM Videos editor, ["Videos"] → no industry, no Industry step, YouTube link filled
  let { d, send } = page('https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_video', ['Assisted Living', 'Home Care']);
  const r = await send(payload);
  ok(r && r.ok, 'scmm video fill returns ok');
  ok([...d.querySelectorAll('#rrm_industrychecklist input')].every(cb => !cb.checked), 'scmm: no industry ticked');
  ok(!step(d, 'category'), 'scmm: no Industry/category step: ' + (step(d, 'category') || {}).textContent);
  ok(d.getElementById('rrmw-youtube').value === 'https://www.youtube.com/watch?v=RBF4HpBuJ7I', 'scmm: YouTube link filled');
  ok(d.getElementById('title').value === 'T', 'scmm: title filled');

  // RRM Videos editor, ["Funeral", "Videos"] → Funeral ticked (unchanged)
  ({ d, send } = page('https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_video', ['Funeral', 'Cemetery']));
  await send({ ...payload, categories: ['Funeral', 'Videos'] });
  const cbs = d.querySelectorAll('#rrm_industrychecklist input');
  ok(cbs[0].checked && !cbs[1].checked, 'rrm: Funeral ticked, Cemetery not');
  ok(step(d, 'category') && step(d, 'category').dataset.status === 'done', 'rrm: Industry step done');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
