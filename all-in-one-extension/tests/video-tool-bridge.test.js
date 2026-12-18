// Web Support Tools page bridge (content-tool.js) with the step-aside rule
// (Poll 2026-12-03, option 2): if the OLD Video helper is still installed, the
// All-in-One does nothing with a "Send to WP" click (the old helper makes the one
// post) and shows a "please remove it" banner. Never two posts.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

function page({ preMeta = '' } = {}) {
  const w = new JSDOM(`<html><head>${preMeta}</head><body></body></html>`, {
    runScripts: 'outside-only', url: 'https://pollrrm.github.io/rrm-web-tools/yt-thumbnail-downloader.html'
  }).window;
  const sets = [], opens = [];
  let ready = 0;
  w.addEventListener('rrm-ext-ready', () => { ready++; });
  w.chrome = { storage: { local: { get: async () => ({}), set: (v, cb) => { sets.push(v); cb && cb(); return Promise.resolve(); } } } };
  w.open = (url, target) => { opens.push({ url, target }); return null; };
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8'));
  w.eval(fs.readFileSync(EXT + '/tools/video/content-tool.js', 'utf8'));
  const send = async (data) => {
    w.dispatchEvent(new w.MessageEvent('message', { data, source: w }));
    await tick();
  };
  return { w, d: w.document, sets, opens, send, ready: () => ready };
}
const click = { type: 'RRM_SEND_TO_WP', target: 'rrm', payload: { a: 1 } };
const banner = d => d.querySelectorAll('#rrm-aio-old-helper-banner');

(async () => {
  // alone: posts once, exactly as the old helper did
  let p = page();
  await p.send(click);
  const pend = p.sets.filter(v => v.rrm_pending);
  ok(pend.length === 1 && pend[0].rrm_pending.target === 'rrm', 'alone: saves rrm_pending once');
  ok(p.sets.some(v => v.aio_lastTool && v.aio_lastTool.rrm === 'video'), 'alone: remembers Video for the RRM site');
  ok(p.opens.length === 1 && p.opens[0].url === 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_video', 'alone: opens the RRM Videos Add New tab once');
  ok(banner(p.d).length === 0, 'alone: no banner');
  ok(p.ready() === 1, 'rrm-ext-ready event still fires');

  // SCMM revamp: Send to WP opens SCMM's Videos Add New; RRM@home stays on New Post
  p = page();
  await p.send({ ...click, target: 'scmm' });
  ok(p.opens.length === 1 && p.opens[0].url === 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php?post_type=rrm_video', 'scmm: opens the SCMM Videos Add New tab: ' + (p.opens[0] || {}).url);
  p = page();
  await p.send({ ...click, target: 'rrmathome' });
  ok(p.opens.length === 1 && p.opens[0].url === 'https://www.rrmathome.com/wp-admin/post-new.php', 'rrmathome: still opens a New Post');
  p = page();
  await p.send(click);

  // own marker present (page lights up its Send buttons)
  ok(p.d.querySelector('meta[name="rrm-ext-installed"][data-rrm-aio="1"]'), 'own marker present with data-rrm-aio');

  // old helper present: steps aside
  p = page({ preMeta: '<meta name="rrm-ext-installed" content="1">' });
  await p.send(click);
  ok(p.sets.length === 0 && p.opens.length === 0, 'old helper present: no save, no tab');
  ok(banner(p.d).length === 1 && /Old RRM WP Helper is still installed/.test(banner(p.d)[0].textContent), 'old helper present: banner shown');

  // repeated clicks: one banner
  await p.send(click);
  ok(banner(p.d).length === 1, 'repeated clicks: one banner');

  // old helper's marker added AFTER the all-in-one loaded (load order not guaranteed)
  p = page();
  const m = p.d.createElement('meta'); m.name = 'rrm-ext-installed'; m.content = '1'; p.d.head.appendChild(m);
  await p.send(click);
  ok(p.sets.length === 0 && p.opens.length === 0 && banner(p.d).length === 1, 'old helper loaded later: still steps aside');

  // blog helper marker is not the old Video helper
  p = page({ preMeta: '<meta name="rrm-blog-ext-installed" content="1">' });
  await p.send(click);
  ok(p.sets.filter(v => v.rrm_pending).length === 1 && p.opens.length === 1 && banner(p.d).length === 0, 'blog helper marker is not the old Video helper');

  // banner can be dismissed
  p = page({ preMeta: '<meta name="rrm-ext-installed" content="1">' });
  await p.send(click);
  const x = banner(p.d)[0] && banner(p.d)[0].querySelector('button');
  if (x) x.click();
  ok(x && banner(p.d).length === 0, 'banner dismissible');

  // unrelated messages ignored
  p = page();
  await p.send({ type: 'SOMETHING_ELSE' });
  await p.send({ type: 'RRM_SEND_TO_WP', target: 'nope', payload: {} });
  ok(p.sets.length === 0 && p.opens.length === 0, 'unrelated / unknown-target messages ignored');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
