const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

// Builds a shell panel in jsdom. `tab` is what chrome.tabs.query returns
// (or a function that throws/rejects); `bodyClass` is what the page probe returns.
function makeShell({ tab = null, queryRejects = false, bodyClass = '', stored = {} } = {}) {
  const html = fs.readFileSync(EXT + '/shell.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const w = dom.window;
  const sets = [];
  w.chrome = {
    tabs: {
      query: async () => { if (queryRejects) throw new Error('No tab'); return tab ? [tab] : []; },
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} }
    },
    scripting: { executeScript: async () => [{ result: bodyClass }] },
    storage: { local: {
      get: async () => stored,
      set: async (v) => { sets.push(v); Object.assign(stored, v); }
    } },
    runtime: { getManifest: () => ({ version: '0.1.0' }) }
  };
  w.__aioTest = true;
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8'));
  w.eval(fs.readFileSync(EXT + '/shell.js', 'utf8'));
  w.__aio.TOOLS.forEach(t => { t.enabled = true; });
  return { w, aio: w.__aio, sets };
}

(async () => {
  const { aio } = makeShell();
  const { pickTool } = aio;

  ok(pickTool({ url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_guide', bodyClass: '', lastTool: null }) === 'guide',
     'pickTool: new-post url');
  ok(pickTool({ url: 'https://ringringmarketing.com/wp-admin/post.php?post=9&action=edit', bodyClass: 'wp-admin post-type-rrm_training', lastTool: null }) === 'training',
     'pickTool: edit page uses body class');
  // SCMM revamp (2026-12-15): its Videos / Marketing Guides / Trainings editors pick their tool too
  ok(pickTool({ url: 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_video', bodyClass: '', lastTool: 'guide' }) === 'video',
     'pickTool: SCMM Videos editor → Video');
  ok(pickTool({ url: 'https://seniorcaremarketingmax.com/wp-admin/post.php?post=5&action=edit', bodyClass: 'wp-admin post-type-rrm_guide', lastTool: null }) === 'guide',
     'pickTool: SCMM guide edit page (body class) → Marketing Guide');
  ok(pickTool({ url: 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_training', bodyClass: '', lastTool: null }) === 'training',
     'pickTool: SCMM Trainings editor → Training');
  // Promo (Promo Scheduler plugin, RRM + SCMM only)
  ok(aio.TOOLS.some(t => t.id === 'promo' && t.page === 'tools/promo/sidepanel.html'), 'Promo tool is in the tab list');
  ok(pickTool({ url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_promo', bodyClass: '', lastTool: 'video' }) === 'promo',
     'pickTool: RRM Promos editor → Promo');
  ok(pickTool({ url: 'https://seniorcaremarketingmax.com/wp-admin/post.php?post=7&action=edit', bodyClass: 'wp-admin post-type-rrm_promo', lastTool: null }) === 'promo',
     'pickTool: SCMM promo edit page (body class) → Promo');
  ok(pickTool({ url: 'https://www.rrmathome.com/wp-admin/post-new.php?post_type=rrm_promo', bodyClass: '', lastTool: 'video' }) === 'video',
     'pickTool: rrmathome has no Promo Scheduler → lastTool');
  ok(pickTool({ url: 'https://www.rrmathome.com/wp-admin/post-new.php', bodyClass: 'post-type-post', lastTool: 'video' }) === 'video',
     'pickTool: old site uses lastTool');
  ok(pickTool({ url: 'https://www.rrmathome.com/wp-admin/post-new.php', bodyClass: '', lastTool: null }) === null,
     'pickTool: old site, no lastTool');
  ok(pickTool({ url: 'https://mail.google.com/', bodyClass: '', lastTool: 'video' }) === null,
     'pickTool: non-WP url');
  ok(pickTool({ url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=post', bodyClass: '', lastTool: 'guide' }) === 'guide',
     'pickTool: RRM Blog post (post_type=post) uses lastTool, not a CPT');
  aio.TOOLS.find(t => t.id === 'video').enabled = false;
  ok(pickTool({ url: 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_video', bodyClass: '', lastTool: null }) === null,
     'pickTool: disabled tool never returned');
  ok(pickTool({ url: 'https://www.rrmathome.com/wp-admin/post-new.php', bodyClass: '', lastTool: 'video' }) === null,
     'pickTool: disabled lastTool ignored');

  // probe failure → no pick, no throw
  {
    const { aio: a, w } = makeShell({ queryRejects: true });
    let threw = false, r;
    try { r = await a.autoPick(); } catch { threw = true; }
    ok(!threw && r === null, 'probe failure → no pick, no throw');
    ok(w.document.querySelectorAll('iframe').length === 0, 'probe failure → no tool shown');
  }

  // switching keeps the same iframe element
  {
    const { aio: a, w } = makeShell();
    a.showTool('guide');
    const f = w.document.querySelector('iframe[data-tool="guide"]');
    a.showTool('video');
    a.showTool('guide');
    const v = w.document.querySelector('iframe[data-tool="video"]');
    ok(f && w.document.querySelector('iframe[data-tool="guide"]') === f, 'switching keeps the same iframe element');
    ok(v && v.hidden && !f.hidden, 'inactive tool hidden, active shown');
    ok(w.document.querySelectorAll('iframe').length === 2, 'no duplicate iframes');
    ok(/clipboard-write/.test(f.getAttribute('allow') || ''), 'iframe allows clipboard');
    ok(w.document.querySelector('[data-tab="guide"]').classList.contains('active'), 'active tab marked');
  }

  // lastTool saved per site
  {
    const { aio: a, sets } = makeShell({ tab: { id: 3, url: 'https://www.rrmathome.com/wp-admin/post-new.php' } });
    await a.autoPick();
    a.showTool('training');
    await new Promise(r => setTimeout(r, 10));
    const last = sets[sets.length - 1];
    ok(last && last.aio_lastTool && last.aio_lastTool.rrmathome === 'training', 'lastTool saved per site: ' + JSON.stringify(sets));
  }

  // autoPick on an RRM guide edit page shows the Guide tool
  {
    const { aio: a, w } = makeShell({ tab: { id: 4, url: 'https://www.ringringmarketing.com/wp-admin/post.php?post=5&action=edit' }, bodyClass: 'post-type-rrm_guide' });
    const r = await a.autoPick();
    const f = w.document.querySelector('iframe[data-tool="guide"]');
    ok(r === 'guide' && f && !f.hidden, 'autoPick shows the Guide tool on a guide edit page');
  }

  // autoPick on an old site restores the remembered tool
  {
    const { aio: a } = makeShell({ tab: { id: 5, url: 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php' }, stored: { aio_lastTool: { scmm: 'training' } } });
    ok(await a.autoPick() === 'training', 'autoPick restores the remembered tool for the site');
  }

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
