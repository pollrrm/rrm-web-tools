// "Open the Add New page" links on Training and Marketing Guide cards (Poll 2026-12-04).
// The link opens the right editor in a new tab; it never fills anything by itself.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));
const SM = fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8');

(async () => {
  // 1. URL builder
  {
    const w = new JSDOM('', { runScripts: 'outside-only' }).window;
    w.eval(SM + '\n;window.__s = { rrmAddNewUrl };');
    const u = w.__s.rrmAddNewUrl;
    ok(u('rrm', 'training', 'post') === 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training', 'RRM training → Trainings Add New');
    ok(u('rrm', 'guide', 'post') === 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_guide', 'RRM guide → Marketing Guides Add New');
    ok(u('rrm', 'guide', 'page') === null, 'RRM has no companion page');
    ok(u('scmm', 'guide', 'post') === 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_guide', 'SCMM guide → Marketing Guides Add New (revamp)');
    ok(u('scmm', 'video', 'post') === 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_video', 'SCMM video → Videos Add New');
    ok(u('scmm', 'training', 'page') === null, 'SCMM has no companion page');
    ok(u('rrmathome', 'guide', 'post') === 'https://www.rrmathome.com/wp-admin/post-new.php', 'RRM@home post (old way)');
    ok(u('rrmathome', 'training', 'page') === 'https://www.rrmathome.com/wp-admin/post-new.php?post_type=page', 'RRM@home page');
    ok(u('nope', 'guide', 'post') === null, 'unknown site → null');
  }

  // 2. Shell opens the tab and remembers the tool for that site; rejects other URLs
  {
    const html = fs.readFileSync(EXT + '/shell.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
    const w = new JSDOM(html, { runScripts: 'outside-only', url: 'https://ext.test/shell.html' }).window;
    const created = [], sets = [];
    w.chrome = {
      tabs: { query: async () => [], create: async (o) => { created.push(o); return { id: 9 }; }, onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
      scripting: { executeScript: async () => [{ result: '' }] },
      storage: { local: { get: async () => ({}), set: async (v) => { sets.push(v); } } },
      runtime: { getManifest: () => ({ version: 'x' }) }
    };
    w.__aioTest = true;
    w.eval(SM); w.eval(fs.readFileSync(EXT + '/shell.js', 'utf8'));
    const post = (data, origin = 'https://ext.test') => w.dispatchEvent(new w.MessageEvent('message', { data, origin }));
    post({ type: 'aio-open-add-new', tool: 'guide', url: 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php' });
    await tick();
    ok(created.length === 1 && created[0].url === 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php', 'shell opened the SCMM New Post tab');
    ok(sets.some(s => s.aio_lastTool && s.aio_lastTool.scmm === 'guide'), 'shell remembered Guide for SCMM before opening: ' + JSON.stringify(sets));
    post({ type: 'aio-open-add-new', tool: 'guide', url: 'https://evil.example/wp-admin/post-new.php' });
    post({ type: 'aio-open-add-new', tool: 'guide', url: 'https://www.seniorcaremarketingmax.com/wp-admin/options.php' });
    post({ type: 'aio-open-add-new', tool: 'guide', url: 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php' }, 'https://evil.example');
    await tick();
    ok(created.length === 1, 'non-editor URLs and foreign senders are ignored');
  }

  // 3. Training cards: RRM + SCMM cards → Trainings link only; RRM@home card → post + page links
  {
    const html = fs.readFileSync(EXT + '/tools/training/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
    const w = new JSDOM(html, { runScripts: 'outside-only' }).window;
    const created = [];
    w.chrome = { tabs: { query: async () => [{ id: 1, url: 'https://outlook.office.com/' }], create: async (o) => { created.push(o); }, onActivated: { addListener() {} }, onUpdated: { addListener() {} } } };
    w.eval(SM); w.eval(fs.readFileSync(EXT + '/tools/training/sidepanel.js', 'utf8'));
    await tick();
    w.document.getElementById('bulk').value = fs.readFileSync(__dirname + '/sample-emails.md', 'utf8').split('## 4.')[1].split('```')[1].trim();
    w.document.getElementById('extractBtn').click();
    await tick();
    const cards = [...w.document.querySelectorAll('#results .card')];
    const links = c => [...c.querySelectorAll('[data-aio-open]')].map(a => a.dataset.aioOpen);
    ok(cards.length === 3, '3 training cards from the sample All Industry email');
    ok(JSON.stringify(links(cards[0])) === JSON.stringify(['https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training']), 'RRM card: Trainings Add New only: ' + JSON.stringify(links(cards[0])));
    ok(JSON.stringify(links(cards[1])) === JSON.stringify(['https://www.rrmathome.com/wp-admin/post-new.php', 'https://www.rrmathome.com/wp-admin/post-new.php?post_type=page']), 'RRM@home card: post + page links');
    ok(JSON.stringify(links(cards[2])) === JSON.stringify(['https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_training']), 'SCMM card: Trainings Add New only: ' + JSON.stringify(links(cards[2])));
    // Standalone (no shell parent) → opens the tab directly
    cards[2].querySelector('[data-aio-open]').click();
    await tick();
    ok(created.length === 1 && created[0].url === 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_training', 'link opens the SCMM Trainings Add New tab');
  }

  // 4. Marketing Guide card follows the Site dropdown
  {
    const html = fs.readFileSync(EXT + '/tools/guide/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
    const w = new JSDOM(html, { runScripts: 'outside-only' }).window;
    w.chrome = { tabs: { query: async () => [{ id: 1, url: 'https://outlook.office.com/' }], create: async () => {}, onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
                 runtime: { getManifest: () => ({ version: 'x' }) } };
    w.eval(SM); w.eval(fs.readFileSync(EXT + '/tools/guide/sidepanel.js', 'utf8'));
    await tick();
    w.document.getElementById('bulk').value = fs.readFileSync(__dirname + '/sample-emails.md', 'utf8').split('## 1.')[1].split('```')[1].trim();
    w.document.getElementById('extractBtn').click();
    await tick();
    const links = () => [...w.document.querySelectorAll('.card [data-aio-open]')].map(a => a.dataset.aioOpen);
    ok(JSON.stringify(links()) === JSON.stringify(['https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_guide']), 'RRM guide card: Marketing Guides Add New only: ' + JSON.stringify(links()));
    const sel = w.document.getElementById('siteSelect');
    sel.value = 'scmm'; sel.dispatchEvent(new w.Event('change'));
    await tick();
    ok(JSON.stringify(links()) === JSON.stringify(['https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_guide']), 'SCMM guide card: Marketing Guides Add New only: ' + JSON.stringify(links()));
    sel.value = 'rrmathome'; sel.dispatchEvent(new w.Event('change'));
    await tick();
    ok(JSON.stringify(links()) === JSON.stringify(['https://www.rrmathome.com/wp-admin/post-new.php', 'https://www.rrmathome.com/wp-admin/post-new.php?post_type=page']), 'RRM@home guide card: post + page links: ' + JSON.stringify(links()));
  }

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
