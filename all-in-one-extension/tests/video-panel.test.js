// Video tool panel inside the All-in-One: site-modes hook on the RRM niche, and
// "Open & Fill" remembering Video for the opened site (so the shell's auto-pick
// keeps the panel on Video instead of jumping to that site's last-used tool).
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

(async () => {
  const html = fs.readFileSync(EXT + '/tools/video/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const w = new JSDOM(html, { runScripts: 'outside-only' }).window;
  const sets = [], created = [];
  w.chrome = {
    tabs: {
      query: async () => [{ id: 1, url: 'https://outlook.office.com/' }],
      create: async (o) => { created.push(o); throw new Error('stop here'); },
      onActivated: { addListener() {} }, onUpdated: { addListener() {}, removeListener() {} }
    },
    storage: { local: { get: async () => ({}), set: async (v) => { sets.push(v); } } },
    runtime: { getManifest: () => ({ version: 'x' }) }
  };
  w.alert = () => {};
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8'));
  w.eval(fs.readFileSync(EXT + '/tools/video/sidepanel.js', 'utf8') + '\n;window.__t = { NICHES, openAndFill };');
  await tick();

  const N = w.__t.NICHES;
  ok(N.rrm.newPostUrl === 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_video', 'RRM new way → Videos Add New');
  ok(JSON.stringify(N.rrm.categories) === '["Funeral"]', 'RRM new way → Industries term Funeral');

  // Open & Fill on SCMM remembers Video for SCMM before opening the tab
  const sel = w.document.getElementById('nicheSelect');
  sel.value = 'scmm'; sel.dispatchEvent(new w.Event('change'));
  const btn = w.document.createElement('button');
  await w.__t.openAndFill({ title: 'T' }, btn);
  ok(created.length === 1 && created[0].url === 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_video', 'Open & Fill opens the SCMM Videos Add New tab (revamp): ' + (created[0] || {}).url);
  ok(N['rrm-at-home'].newPostUrl === 'https://www.rrmathome.com/wp-admin/post-new.php', 'RRM@home Open & Fill still opens a New Post (old way)');
  ok(sets.some(s => s.aio_lastTool && s.aio_lastTool.scmm === 'video'), 'Open & Fill remembers Video for SCMM: ' + JSON.stringify(sets));

  // The sample Video email (tests/sample-emails.md #5) gives one card per niche
  const sample = fs.readFileSync(__dirname + '/sample-emails.md', 'utf8').split('## 5.')[1].split('```')[1].trim();
  const cardsFor = async (niche) => {
    sel.value = niche; sel.dispatchEvent(new w.Event('change'));
    w.document.getElementById('bulk').value = sample;
    w.document.getElementById('extractBtn').click();
    await tick();
    return [...w.document.querySelectorAll('#results .item, #results .card')];
  };
  let c = await cardsFor('rrm');
  ok(c.length === 1 && /Funeral Home Online/.test(c[0].textContent), 'sample email: one RRM card (' + c.length + ')');
  c = await cardsFor('scmm');
  ok(c.length === 1 && /Home Care Agency Online/.test(c[0].textContent), 'sample email: one SCMM card (' + c.length + ')');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
