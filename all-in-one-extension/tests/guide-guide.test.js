// Ported from tests/current-helpers/guide.test.js (original helper: marketing-guide-extension). Only file paths,
// script stripping and the site-modes.js preload changed; assertions are unchanged.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));

const email = `Link: https://rrm-partner-assets.s3.us-east-2.amazonaws.com/The+Social+Media+Confidence+Checklist+for+Funeral+Homes
Title: The Social Media Confidence Checklist for Funeral Homes
Subheading: A simple, practical way to build trust, show up with clarity and become the funeral home families trust
Body:
Families form opinions about your funeral home through social media long before they ever reach out. This free checklist shows you how to build a consistent, authentic presence that reassures families rather than promotes to them.
CTA Button: Download the Checklist`;

function panel(tabUrl) {
  const html = fs.readFileSync(EXT + '/tools/guide/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const w = dom.window;
  w.chrome = {
    tabs: { query: async () => [{ id: 1, url: tabUrl }], onActivated: { addListener() {} }, onUpdated: { addListener() {} },
            sendMessage: async (id, m) => { if (m.type !== 'RRM_GUIDE_PICTURE_RESULT') w.__sent = m; else w.__pic = m.payload; return { ok: true, status: {} }; } },
    runtime: { getManifest: () => ({ version: 'x' }) }
  };
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8')); w.eval(fs.readFileSync(EXT + '/tools/guide/sidepanel.js', 'utf8') + '\n;window.__t = { sel: () => selectedSite };');
  return w;
}

(async () => {
  // ---- RRM side panel ----
  let w = panel('https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_guide');
  await tick();
  ok(w.__t.sel().id === 'rrm', 'auto-selected RRM');
  w.document.getElementById('bulk').value = email;
  w.document.getElementById('extractBtn').click();
  const card = w.document.querySelector('.card');
  const labels = [...card.querySelectorAll('.field .label')].map(l => l.textContent).join('|');
  ok(/Industry/.test(labels) && /Funeral/.test(card.textContent), 'Industry Funeral shown');
  ok(!card.querySelector('.fill-page-btn') && !card.querySelector('#imageIdInput') && !card.querySelector('#pagePreview'), 'no page button / image id / page preview');
  ok(!/Page slug|Category|Button/.test(labels), 'no button/category/page rows: ' + labels);
  ok(card.querySelector('#coverBtn'), 'Get Cover button kept');
  const pre = card.querySelector('.content-block pre').textContent;
  console.log('--- RRM body ---\n' + pre + '\n');
  ok(pre === '<p><strong>A simple, practical way to build trust, show up with clarity and become the funeral home families trust</strong></p>\n<p>Families form opinions about your funeral home through social media long before they ever reach out. This free checklist shows you how to build a consistent, authentic presence that reassures families rather than promotes to them.</p>', 'body matches published guide format');
  ok(!/popmake|Download the Checklist/.test(pre), 'no button in body');
  card.querySelector('.fill-post-btn').disabled = false;
  card.querySelector('.fill-post-btn').click();
  await tick();
  const m = w.__sent;
  ok(m && m.type === 'RRM_GUIDE_FILL_POST' && m.payload.rrmGuide && m.payload.industry === 'Funeral', 'payload rrmGuide Funeral');
  ok(m.payload.pdfUrl === 'https://rrm-partner-assets.s3.us-east-2.amazonaws.com/The+Social+Media+Confidence+Checklist+for+Funeral+Homes', 'payload pdf');
  ok(!('categoryPaths' in m.payload), 'no categories sent');
  ok(m.payload.hasPicture === true, 'fill asks for picture');
  await tick(60); ok(w.__pic && w.__pic.status === 'failed', 'cover result reported to page even on failure (no scripting in mock)');
  const ts = w.document.getElementById('topicSelect'); ts.value = 'cemetery'; ts.dispatchEvent(new w.Event('change'));
  ok(/Cemetery/.test(w.document.querySelector('.card').textContent), 'Cemetery topic shows Industry Cemetery');

  // ---- Old-way side panel (RRM@home) unchanged ----
  w = panel('https://www.rrmathome.com/wp-admin/post-new.php');
  await tick();
  w.document.getElementById('bulk').value = email;
  w.document.getElementById('extractBtn').click();
  const c2 = w.document.querySelector('.card');
  ok(w.__t.sel().id === 'rrmathome', 'rrmathome selected');
  ok(c2.querySelector('.fill-page-btn') && c2.querySelector('#imageIdInput') && c2.querySelector('#pagePreview'), 'rrmathome keeps page + image id');
  ok(/popmake-2273 cstm-btn-popup">Download the Checklist/.test(c2.querySelector('.content-block pre').textContent), 'rrmathome keeps popup button');
  c2.querySelector('.fill-post-btn').disabled = false; c2.querySelector('.fill-post-btn').click(); await tick();
  ok(w.__sent.payload.categoryPaths && !w.__sent.payload.rrmGuide, 'rrmathome payload uses categories');

  // ---- SCMM revamp (2026-12-15): Marketing Guides post type, topic → Industries term ----
  w = panel('https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_guide');
  await tick();
  w.document.getElementById('bulk').value = 'Home Care\n' + email;
  w.document.getElementById('extractBtn').click();
  const c3 = w.document.querySelector('.card');
  ok(w.__t.sel().id === 'scmm', 'scmm selected');
  ok(!c3.querySelector('.fill-page-btn') && !c3.querySelector('#imageIdInput') && !c3.querySelector('#pagePreview'), 'scmm: no page button / image id / page preview');
  ok(!/popmake|Download the Checklist/.test(c3.querySelector('.content-block pre').textContent), 'scmm: no button in body');
  ok(/Industry/.test(c3.textContent) && /Home Care/.test(c3.textContent), 'scmm: Industry Home Care shown');
  c3.querySelector('.fill-post-btn').disabled = false; c3.querySelector('.fill-post-btn').click(); await tick();
  ok(w.__sent.payload.rrmGuide === true && w.__sent.payload.industry === 'Home Care' && !('categoryPaths' in w.__sent.payload), 'scmm payload: rrmGuide, Industry Home Care: ' + JSON.stringify(w.__sent.payload).slice(0, 200));
  const ts3 = w.document.getElementById('topicSelect');
  ts3.value = 'assistedliving'; ts3.dispatchEvent(new w.Event('change'));
  w.document.querySelector('.card .fill-post-btn').disabled = false; w.document.querySelector('.card .fill-post-btn').click(); await tick();
  ok(w.__sent.payload.industry === 'Assisted Living', 'scmm Assisted Living topic → Industry Assisted Living');
  ts3.value = 'general'; ts3.dispatchEvent(new w.Event('change'));
  ok(/Industry\s*—\s*\(left blank\)/.test(w.document.querySelector('.card').textContent), 'scmm General topic shows Industry left blank');
  w.document.querySelector('.card .fill-post-btn').disabled = false; w.document.querySelector('.card .fill-post-btn').click(); await tick();
  ok(w.__sent.payload.rrmGuide === true && w.__sent.payload.industry === '', 'scmm General topic → no Industry');

  // ---- Content script on a mock rrm_guide editor (Cemetery listed first, like the Add screen) ----
  const src = fs.readFileSync(EXT + '/tools/guide/content-wp.js', 'utf8');
  function page(guide) {
    const html = `<body class="${guide ? 'post-type-rrm_guide' : 'post-type-post'}"><form id="post"><div id="poststuff">
      <input id="title"><div id="wp-content-wrap" class="html-active"><textarea id="content"></textarea></div>
      ${guide ? `<div class="postbox"><h2 class="hndle">Industries</h2><ul id="rrm_industrychecklist">
        <li><label><input type="checkbox"> Cemetery</label></li><li><label><input type="checkbox"> Funeral</label></li></ul></div>
        <div id="rrmw-download" class="postbox" role="region" aria-label="Guide download"><div class="postbox-header"><h2 class="hndle ui-sortable-handle" id="rrmw-download-title">Guide download</h2></div><div class="inside"><input type="hidden" id="rrmw_download_nonce" name="rrmw_download_nonce" value="c49de8fa3e"><input type="hidden" name="_wp_http_referer" value="/wp-admin/post-new.php?post_type=rrm_guide"><p><label for="rrmw-download-link"><strong>PDF address</strong></label></p><input type="url" class="widefat" id="rrmw-download-link" name="rrmw_download" value="" placeholder="https://"><p class="description">The guide's PDF.</p></div></div>
        <div class="postbox"><h2 class="hndle">Excerpt</h2><textarea id="excerpt"></textarea></div>` : '<ul id="categorychecklist"></ul>'}
      <div id="authordiv"><select id="post_author_override"><option>Poll (pollrrm)</option><option value="7">Welton Hong (welton@funeralhomeprofits.com)</option></select></div>
    </div></form></body>`;
    const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=' + (guide ? 'rrm_guide' : 'post') });
    let l; dom.window.chrome = { runtime: { onMessage: { addListener: f => { l = f; } } } };
    dom.window.CSS = dom.window.CSS || { escape: s => s };
    dom.window.eval(src);
    return { d: dom.window.document, send: (type, payload) => new Promise(res => { if (l({ type, payload }, {}, res) !== true) res(); }) };
  }
  const payload = { rrmGuide: true, title: 'The Social Media Confidence Checklist for Funeral Homes', content: '<p><strong>A</strong></p>\n<p>B</p>', pdfUrl: 'https://rrm-partner-assets.s3.us-east-2.amazonaws.com/x', author: 'Welton Hong', industry: 'Funeral', publishDate: null };
  let { d, send } = page(true);
  let res = await send('RRM_GUIDE_FILL_POST', payload);
  ok(res.ok && !res.status.error, 'guide fill ok');
  ok(d.getElementById('title').value === payload.title, 'title');
  const cbs = d.querySelectorAll('#rrm_industrychecklist input');
  ok(!cbs[0].checked && cbs[1].checked, 'Funeral ticked (not Cemetery)');
  ok(d.getElementById('rrmw-download-link').value === payload.pdfUrl, 'PDF address filled (real RRM box: #rrmw-download-link inside panel #rrmw-download)');
  ok(d.getElementById('content').value === payload.content, 'content');
  ok(d.getElementById('post_author_override').value === '7', 'author');
  ok(d.getElementById('excerpt').value === '', 'excerpt untouched');
  ok(d.getElementById('rrm-guide-progress-panel').dataset.state === 'success', 'panel success');

  ({ d, send } = page(false));
  res = await send('RRM_GUIDE_FILL_POST', payload);
  ok(res.status.error === 'not-rrm-guide' && d.getElementById('title').value === '', 'blog post refused + untouched');

  // SCMM "General" guide: no industry → nothing ticked, no Industry step, still a success
  ({ d, send } = page(true));
  res = await send('RRM_GUIDE_FILL_POST', { ...payload, industry: '' });
  ok(res.ok && !res.status.error, 'no-industry guide fill ok');
  ok([...d.querySelectorAll('#rrm_industrychecklist input')].every(cb => !cb.checked), 'no-industry: nothing ticked');
  ok(!d.querySelector('#rrm-guide-progress-panel li[data-key="industry"]'), 'no-industry: no Industry step');
  ok(d.getElementById('rrmw-download-link').value === payload.pdfUrl, 'no-industry: PDF address filled');
  ok(d.getElementById('rrm-guide-progress-panel').dataset.state === 'success', 'no-industry: panel success');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
