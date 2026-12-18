// "All Industry" training emails (all-in-one only; the old Training helper doesn't have this).
// Poll 2026-12-04: All Industry = RRM (one post, Funeral + Cemetery both ticked), RRM@home, SCMM.
// Hospice is not included.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

const email = `All Industry
Title: The Content Is Already There: Turning Everyday Work Into Social Media Stories
Short Description:
Find Better Social Media Stories in the Work You’re Already Doing
Good content doesn’t always start with a big idea.
Sometimes it starts with a customer question.
In this workshop recording, Savannah Evanoff, Director of Social Media, shows you how to recognize those everyday moments and turn them into social media stories people actually care about.
You’ll learn how to:
Spot content opportunities in your everyday work
Find a stronger, more human angle for ordinary topics

Instead of constantly asking, “What should we post?” you’ll learn how to start with what’s already happening around you.
CTA Button: Watch the Recording Now
Date of WS if needed: November 09, 2026
YT Link: https://youtu.be/RBF4HpBuJ7I`;

function panel(tabUrl) {
  const html = fs.readFileSync(EXT + '/tools/training/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const w = new JSDOM(html, { runScripts: 'outside-only' }).window;
  const sent = [];
  w.chrome = { tabs: {
    query: async () => [{ id: 1, url: tabUrl }],
    sendMessage: async (id, msg) => { sent.push(msg); return { ok: true, status: {} }; },
    onActivated: { addListener() {} }, onUpdated: { addListener() {} }
  } };
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8'));
  w.eval(fs.readFileSync(EXT + '/tools/training/sidepanel.js', 'utf8') +
    '\n;window.__t = { parseEmail, buildPostContent, NICHES, renderCards, setParsed: v => { parsedTrainings = v; } };');
  return { w, T: w.__t, sent };
}

function contentPage() {
  const html = `<body class="wp-admin post-type-rrm_training"><div id="poststuff">
  <input id="title" type="text">
  <div id="wp-content-wrap" class="html-active"><textarea id="content"></textarea></div>
  <div class="postbox" id="rrm_industrydiv"><h2 class="hndle">Industries</h2><ul id="rrm_industrychecklist">
     <li><label><input type="checkbox" value="3"> Funeral</label></li>
     <li><label><input type="checkbox" value="4"> Cemetery</label></li></ul></div>
  <div class="postbox"><div class="postbox-header"><h2 class="hndle">Training recording</h2></div><div class="inside">
     <p>YouTube link of the recording</p><input type="url" name="rrmw_training_url" class="widefat"></div></div>
  <input type="hidden" id="_thumbnail_id" value="-1">
  </div></body>`;
  const w = new JSDOM(html, { runScripts: 'outside-only', url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training' }).window;
  let listener;
  w.chrome = { runtime: { onMessage: { addListener: f => { listener = f; } } } };
  w.CSS = w.CSS || { escape: s => s };
  w.eval(fs.readFileSync(EXT + '/tools/training/content-wp.js', 'utf8'));
  const send = (type, payload) => new Promise(res => { const r = listener({ type, payload }, {}, res); if (r !== true) res(undefined); });
  return { d: w.document, send };
}

(async () => {
  // 1. Parsing: one card each for RRM (Funeral + Cemetery), RRM@home, SCMM — no Hospice
  const { T } = panel('https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training');
  let list = T.parseEmail(email);
  ok(JSON.stringify(list.map(t => t.nicheKey)) === JSON.stringify(['rrm-all', 'rrmathome', 'scmm']), 'All Industry → rrm-all, rrmathome, scmm: ' + JSON.stringify(list.map(t => t.nicheKey)));
  ok(list.every(t => t.title === 'The Content Is Already There: Turning Everyday Work Into Social Media Stories'), 'every card has the title');
  ok(list.every(t => t.ytLink === 'https://youtu.be/RBF4HpBuJ7I' && /November 09, 2026/.test(t.dateStr)), 'every card has the YT link and date');
  ok(list[0] !== list[1] && list[1] !== list[2], 'cards are separate objects (own picture each)');
  ok(T.NICHES['rrm-all'].rrmTraining === true, 'RRM All card uses the new Trainings editor');
  ok(JSON.stringify(T.NICHES['rrm-all'].industries) === '["Funeral","Cemetery"]', 'RRM All industries = Funeral + Cemetery');

  // Header variants
  for (const h of ['<strong>All Industry</strong>', 'All Industries', 'ALL INDUSTRY']) {
    const l = T.parseEmail(email.replace(/^All Industry/, h));
    ok(l.length === 3 && l[0].nicheKey === 'rrm-all', `header variant "${h}"`);
  }
  // A normal Cemetery email is unchanged
  const cem = T.parseEmail(email.replace(/^All Industry/, 'Cemetery'));
  ok(cem.length === 1 && cem[0].nicheKey === 'rrm-cemetery', 'single Cemetery email unchanged');

  // RRM post body: no popup button; old-site body keeps its button
  ok(!/popmake/.test(T.buildPostContent(list[0], T.NICHES['rrm-all'])), 'RRM All body has no popmake button');
  ok(/popmake-2330/.test(T.buildPostContent(list[1], T.NICHES.rrmathome)), 'RRM@home body keeps its popmake button');

  // 2. Fill payload from the RRM All card carries both industries
  {
    const { w, T: P, sent } = panel('https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training');
    await tick();
    P.setParsed(P.parseEmail(email));
    P.renderCards();
    await tick();
    const cards = w.document.querySelectorAll('.card');
    ok(cards.length === 3, '3 cards rendered');
    ok(/Funeral \+ Cemetery/.test(cards[0].textContent), 'RRM card shows Funeral + Cemetery');
    const btn = cards[0].querySelector('.fill-post-btn');
    ok(btn && !btn.disabled, 'RRM card Fill enabled on the RRM Trainings editor');
    btn.click();
    await tick(50);
    const msg = sent.find(m => m.type === 'RRM_TRAINING_FILL_POST');
    ok(msg && JSON.stringify(msg.payload.industries) === '["Funeral","Cemetery"]', 'payload industries: ' + JSON.stringify(msg && msg.payload));
    ok(msg && msg.payload.rrmTraining === true, 'payload uses the RRM Trainings path');
    ok(cards[1].querySelector('.fill-post-btn').disabled, 'RRM@home card not fillable on the RRM tab');
  }

  // 3. Content script ticks both Funeral and Cemetery
  {
    const { d, send } = contentPage();
    const res = await send('RRM_TRAINING_FILL_POST', {
      rrmTraining: true, title: 'T', content: '<p>x</p>', industry: 'Funeral + Cemetery',
      industries: ['Funeral', 'Cemetery'], ytUrl: 'https://www.youtube.com/watch?v=RBF4HpBuJ7I'
    });
    const cbs = d.querySelectorAll('#rrm_industrychecklist input');
    ok(res && res.ok && cbs[0].checked && cbs[1].checked, 'both Funeral and Cemetery ticked');
    const step = d.querySelector('#rrm-training-progress-panel li[data-key="industry"]');
    ok(step && step.dataset.status === 'done' && /Funeral \+ Cemetery/.test(step.textContent), 'industry step done, names both');
  }

  // 4. Single-industry payload still works (old payload shape)
  {
    const { d, send } = contentPage();
    await send('RRM_TRAINING_FILL_POST', { rrmTraining: true, title: 'T', content: '<p>x</p>', industry: 'Cemetery' });
    const cbs = d.querySelectorAll('#rrm_industrychecklist input');
    ok(!cbs[0].checked && cbs[1].checked, 'single industry payload: only Cemetery ticked');
  }

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
