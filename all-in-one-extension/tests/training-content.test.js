// Ported from tests/current-helpers/content.test.js (original helper: training-extension). Only file paths,
// script stripping and the site-modes.js preload changed; assertions are unchanged.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
const src = fs.readFileSync(EXT + '/tools/training/content-wp.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

function page({ training = true, url } = {}) {
  const html = `<body class="wp-admin ${training ? 'post-type-rrm_training' : 'post-type-post'}"><div id="poststuff">
  <input id="title" type="text">
  <a class="edit-timestamp" href="#">Edit</a>
  <select id="mm">${[...Array(12)].map((_, i) => `<option value="${String(i + 1).padStart(2, '0')}">${i + 1}</option>`).join('')}</select>
  <input id="jj"><input id="aa"><input id="hh"><input id="mn"><a class="save-timestamp">OK</a>
  <div id="wp-content-wrap" class="html-active"><textarea id="content"></textarea></div>
  ${training ? `<div class="postbox" id="rrm_industrydiv"><h2 class="hndle">Industries</h2><ul id="rrm_industrychecklist">
     <li><label><input type="checkbox" value="3"> Funeral</label></li>
     <li><label><input type="checkbox" value="4"> Cemetery</label></li></ul></div>
   <div class="postbox"><div class="postbox-header"><h2 class="hndle">Training recording</h2></div><div class="inside">
     <p>YouTube link of the recording</p><input type="url" name="rrmw_training_url" class="widefat"></div></div>`
   : `<ul id="categorychecklist"><li><label><input type="checkbox"> Funeral</label></li></ul>`}
  <div id="authordiv"><select id="post_author_override"><option value="1">Poll</option><option value="7">Welton Hong (welton@funeralhomeprofits.com)</option></select></div>
  <input type="hidden" id="_thumbnail_id" value="-1">
  </div></body>`;
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: url || 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training' });
  const w = dom.window;
  let listener;
  w.chrome = { runtime: { onMessage: { addListener: f => { listener = f; } } } };
  w.CSS = w.CSS || { escape: s => s };
  w.eval(src);
  const send = (type, payload) => new Promise(res => { const r = listener({ type, payload }, {}, res); if (r !== true) res(undefined); });
  return { w, send, d: w.document };
}

const payload = {
  rrmTraining: true,
  title: 'What Types of Ads Work Best for Cemeteries?',
  content: '<p><strong>Compare</strong></p>\n<p>Body.</p>',
  author: 'Welton Hong',
  industry: 'Cemetery',
  ytUrl: 'https://www.youtube.com/watch?v=psHWY6o4NQc',
  publishDate: { year: 2026, month: 10, day: 20, hour: 5, minute: 0 },
  hasPicture: true
};

(async () => {
  // 1. Training page, recording input has an unknown id (found via the box heading)
  let { send, d } = page();
  let res = await send('RRM_TRAINING_FILL_POST', payload);
  ok(res && res.ok && !res.status.error, 'fill ok');
  ok(d.getElementById('title').value === payload.title, 'title');
  ok(d.getElementById('mm').value === '10' && d.getElementById('jj').value === '20' && d.getElementById('aa').value === '2026' && d.getElementById('hh').value === '05' && d.getElementById('mn').value === '00', 'date Oct 20 2026 05:00');
  ok(d.getElementById('post_author_override').value === '7', 'author Welton Hong');
  const cbs = d.querySelectorAll('#rrm_industrychecklist input');
  ok(!cbs[0].checked && cbs[1].checked, 'Cemetery ticked, Funeral not');
  ok(d.querySelector('input[name="rrmw_training_url"]').value === payload.ytUrl, 'recording link');
  ok(d.getElementById('content').value === payload.content, 'content');
  const step = s => d.querySelector(`#rrm-training-progress-panel li[data-key="${s}"]`);
  ok(step('picture') && step('picture').dataset.status === 'running', 'picture step waits');
  ok(!d.getElementById('rrm-training-progress-panel').dataset.state, 'panel not finished yet');
  await send('RRM_TRAINING_PICTURE_RESULT', { status: 'done', detail: 'uploaded #123' });
  ok(step('picture').dataset.status === 'done', 'picture step done');
  ok(d.getElementById('rrm-training-progress-panel').dataset.state === 'success', 'panel success');

  // 2. Known id path (#rrmw-youtube, like the Videos editor)
  ({ send, d } = page());
  d.querySelector('input[name="rrmw_training_url"]').id = 'rrmw-youtube';
  await send('RRM_TRAINING_FILL_POST', { ...payload, hasPicture: false });
  ok(d.getElementById('rrmw-youtube').value === payload.ytUrl, 'recording via #rrmw-youtube');
  ok(d.getElementById('rrm-training-progress-panel').dataset.state === 'success', 'no-picture fill finishes at once');

  // 3. Guard: a normal Blog post on RRM is refused, nothing touched
  ({ send, d } = page({ training: false, url: 'https://www.ringringmarketing.com/wp-admin/post-new.php' }));
  res = await send('RRM_TRAINING_FILL_POST', payload);
  ok(res.status.error === 'not-rrm-training', 'blog post refused');
  ok(d.getElementById('title').value === '', 'blog post untouched');

  // 4. Old-way path (RRM@home) still works + picture step
  ({ send, d } = page({ training: false, url: 'https://www.rrmathome.com/wp-admin/post-new.php' }));
  d.getElementById('categorychecklist').innerHTML = '<li><label><input type="checkbox"> Trainings</label></li>';
  res = await send('RRM_TRAINING_FILL_POST', { title: 'T', content: 'C', author: 'Welton Hong', categories: ['Trainings'], primaryCategory: null, publishDate: null, hasPicture: true });
  ok(res.ok && d.getElementById('title').value === 'T', 'scmm fill');
  ok(d.querySelector('#categorychecklist input').checked, 'scmm category');
  await send('RRM_TRAINING_PICTURE_RESULT', { status: 'skipped', detail: 'already has one' });
  ok(step('picture').dataset.status === 'skipped', 'scmm picture step');

  // 5. SCMM Trainings (revamp): no industries → nothing ticked, no Industry step, still a success
  ({ send, d } = page({ url: 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_training' }));
  d.getElementById('rrm_industrychecklist').innerHTML = '<li><label><input type="checkbox" value="5"> Assisted Living</label></li><li><label><input type="checkbox" value="4"> Home Care</label></li>';
  res = await send('RRM_TRAINING_FILL_POST', { ...payload, industry: '', industries: [], hasPicture: false });
  ok(res && res.ok && !res.status.error, 'scmm training fill ok');
  ok([...d.querySelectorAll('#rrm_industrychecklist input')].every(cb => !cb.checked), 'scmm: no industry ticked');
  ok(!step('industry'), 'scmm: no Industry step');
  ok(d.querySelector('input[name="rrmw_training_url"]').value === payload.ytUrl, 'scmm recording link');
  ok(d.getElementById('rrm-training-progress-panel').dataset.state === 'success', 'scmm panel success');

  // 6. An id on the recording PANEL (not the input) never takes the link
  ({ send, d } = page());
  d.querySelector('input[name="rrmw_training_url"]').closest('.postbox').id = 'rrmw-recording';
  await send('RRM_TRAINING_FILL_POST', { ...payload, hasPicture: false });
  ok(d.querySelector('input[name="rrmw_training_url"]').value === payload.ytUrl, 'recording input filled even when its panel has a matching id');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
