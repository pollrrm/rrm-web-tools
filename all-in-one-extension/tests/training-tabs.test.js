// Site tabs for multi-card Training emails (all-in-one only, Poll 2026-12-04):
// one card at a time, auto-follows the WordPress tab's site, ✓ after a successful Fill This Post.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

const RRM  = 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training';
const HOME = 'https://www.rrmathome.com/wp-admin/post-new.php';
const SCMM = 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php';

const email = `All Industry
Title: The Content Is Already There
Short Description:
Find Better Social Media Stories
You’ll learn how to:
Spot content opportunities
CTA Button: Watch the Recording Now
Date of WS if needed: November 09, 2026
YT Link: https://youtu.be/RBF4HpBuJ7I`;

async function panel(startUrl, { fillOk = true } = {}) {
  const html = fs.readFileSync(EXT + '/tools/training/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const w = new JSDOM(html, { runScripts: 'outside-only' }).window;
  const env = { url: startUrl, activated: [], updated: [] };
  w.chrome = { tabs: {
    query: async () => [{ id: 1, url: env.url }],
    sendMessage: async () => (fillOk ? { ok: true, status: {} } : { ok: false, error: 'x' }),
    onActivated: { addListener: f => env.activated.push(f) },
    onUpdated: { addListener: f => env.updated.push(f) }
  } };
  w.alert = () => {};
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8'));
  w.eval(fs.readFileSync(EXT + '/tools/training/sidepanel.js', 'utf8'));
  await tick();
  const d = w.document;
  const extract = async (text) => { d.getElementById('bulk').value = text; d.getElementById('extractBtn').click(); await tick(); };
  const switchTab = async (url) => { env.url = url; env.activated.forEach(f => f({})); await tick(); };
  const reload = async () => { env.updated.forEach(f => f(1, { status: 'complete' })); await tick(); };
  const visible = () => [...d.querySelectorAll('#results .card')].filter(c => !c.hidden);
  const tabs = () => [...d.querySelectorAll('.niche-tab')];
  return { w, d, extract, switchTab, reload, visible, tabs };
}

(async () => {
  // 1. RRM tab: three site tabs, only the RRM card shows
  let p = await panel(RRM);
  await p.extract(email);
  ok(p.tabs().length === 3, '3 site tabs');
  ok(/Funeral \+ Cemetery/.test(p.tabs()[0].textContent) && /RRM@home/.test(p.tabs()[1].textContent) && /SCMM/.test(p.tabs()[2].textContent), 'tab labels');
  ok(p.visible().length === 1 && /Funeral \+ Cemetery/.test(p.visible()[0].textContent), 'only the RRM card shows on the RRM tab');
  ok(p.tabs()[0].classList.contains('active'), 'RRM tab marked active');

  // 2. Clicking a tab shows that card
  p.tabs()[1].click();
  ok(p.visible().length === 1 && /RRM@home/.test(p.visible()[0].querySelector('.niche-chip').textContent), 'clicking RRM@home shows its card');
  ok(p.tabs()[1].classList.contains('active') && !p.tabs()[0].classList.contains('active'), 'active tab follows the click');

  // 3. Manual pick survives a reload of the same WordPress tab
  await p.reload();
  ok(/RRM@home/.test(p.visible()[0].querySelector('.niche-chip').textContent), 'manual pick kept when the same site reloads');

  // 4. Switching the WordPress tab to SCMM follows it
  await p.switchTab(SCMM);
  ok(/SCMM/.test(p.visible()[0].querySelector('.niche-chip').textContent), 'follows the WordPress tab to SCMM');

  // 5. Successful Fill This Post → ✓ on that site's tab
  p.visible()[0].querySelector('.fill-post-btn').click();
  await tick(50);
  ok(/✓/.test(p.tabs()[2].textContent), 'SCMM tab ticked after a successful fill');
  ok(!/✓/.test(p.tabs()[0].textContent) && !/✓/.test(p.tabs()[1].textContent), 'other tabs not ticked');

  // 6. Re-Extract resets the ticks and re-follows the current tab
  await p.extract(email);
  ok(p.tabs().every(t => !/✓/.test(t.textContent)), 'new Extract clears ticks');
  ok(/SCMM/.test(p.visible()[0].querySelector('.niche-chip').textContent), 'new Extract follows the current WordPress tab');

  // 7. Failed fill → no tick
  p = await panel(HOME, { fillOk: false });
  await p.extract(email);
  ok(/RRM@home/.test(p.visible()[0].querySelector('.niche-chip').textContent), 'starts on RRM@home tab');
  p.visible()[0].querySelector('.fill-post-btn').click();
  await tick(50);
  ok(p.tabs().every(t => !/✓/.test(t.textContent)), 'failed fill → no tick');

  // 8. Not on any WordPress editor → first card shown, tabs still there
  p = await panel('https://outlook.office.com/mail/');
  await p.extract(email);
  ok(p.tabs().length === 3 && p.visible().length === 1 && p.tabs()[0].classList.contains('active'), 'no editor open → first card');

  // 9. Single-card email → no tab row, card visible
  p = await panel(RRM);
  await p.extract(email.replace(/^All Industry/, 'Cemetery'));
  ok(p.tabs().length === 0 && !p.d.querySelector('.niche-tabs') && p.visible().length === 1, 'single card → no tabs');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
