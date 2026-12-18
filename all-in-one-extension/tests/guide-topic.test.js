// Ported from tests/current-helpers/topic.test.js (original helper: marketing-guide-extension). Only file paths,
// script stripping and the site-modes.js preload changed; assertions are unchanged.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));

const userEmail = `Cemetery
Site: https://www.ringringmarketing.com/
Lead Magnet Title: How Reviews Build Trust Before Families Choose: A Cemetery Reputation Checklist
AWS Link: https://rrm-partner-assets.s3.us-east-2.amazonaws.com/How+Reviews+Build+Trust+Before+Families+Choose+-+A+Cemetery+Reputation+Checklist

Subheading: A simple, practical way to strengthen credibility, improve review visibility and build trust before families make contact
Body: Families form opinions about your cemetery long before they ever call or visit the grounds. This free checklist shows you how to strengthen your review presence, respond with care and improve credibility signals so families feel confident reaching out.
CTA Button: Download`;

async function panel(tabUrl, text) {
  const html = fs.readFileSync(EXT + '/tools/guide/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const w = dom.window;
  w.chrome = { tabs: { query: async () => [{ id: 1, url: tabUrl }], onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
               runtime: { getManifest: () => ({ version: 'x' }) } };
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8')); w.eval(fs.readFileSync(EXT + '/tools/guide/sidepanel.js', 'utf8') + '\n;window.__t = { topic: () => selectedTopic, parsed: () => parsed };');
  await tick();
  w.document.getElementById('bulk').value = text;
  w.document.getElementById('extractBtn').click();
  return w;
}
const RRM = 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_guide';

(async () => {
  // 1. The user's exact email (as the panel shows it after an Outlook paste: <strong>Cemetery</strong>)
  let w = await panel(RRM, userEmail.replace(/^Cemetery/, '<strong>Cemetery</strong>'));
  ok(w.__t.topic().id === 'cemetery', 'Cemetery detected from niche line');
  ok(w.document.getElementById('topicSelect').value === 'cemetery', 'dropdown shows Cemetery');
  const card = w.document.querySelector('.card');
  ok(/Topic set to Cemetery from the email/.test(card.textContent), 'green note');
  ok(/Industry/.test(card.textContent) && /Cemetery/.test(card.querySelector('.field:nth-of-type(4)') ? card.textContent : ''), 'Industry Cemetery');
  ok(!/This email is for/.test(card.textContent), 'no site warning (matches)');
  ok(w.__t.parsed().pdfUrl.startsWith('https://rrm-partner-assets'), 'PDF link is the AWS link, not the Site URL');
  ok(w.__t.parsed().title === 'How Reviews Build Trust Before Families Choose: A Cemetery Reputation Checklist', 'title');

  // 2. Plain-text version
  w = await panel(RRM, userEmail);
  ok(w.__t.topic().id === 'cemetery', 'plain text: Cemetery');

  // 3. Funeral line
  w = await panel(RRM, userEmail.replace(/^Cemetery/, 'Funeral Homes'));
  ok(w.__t.topic().id === 'funeral', 'Funeral Homes line → Funeral');

  // 4. No niche line → title fallback (title says Cemetery)
  w = await panel(RRM, userEmail.replace(/^Cemetery\n/, ''));
  ok(w.__t.topic().id === 'cemetery', 'title fallback → Cemetery');
  ok(/from the title/.test(w.document.querySelector('.card').textContent), 'title note');

  // 5. Nothing to go on → dropdown untouched + amber note
  w = await panel(RRM, 'Title: Grow Your Phone Calls\nAWS Link: https://rrm-partner-assets.s3.us-east-2.amazonaws.com/x\nSubheading: S\nBody: B');
  ok(w.__t.topic().id === 'funeral', 'no signal → dropdown unchanged');
  ok(/check the Topic dropdown/.test(w.document.querySelector('.card').textContent), 'amber note');

  // 6. Manual topic change clears the note
  const ts = w.document.getElementById('topicSelect'); ts.value = 'cemetery'; ts.dispatchEvent(new w.Event('change'));
  ok(!/check the Topic dropdown/.test(w.document.querySelector('.card').textContent) && w.__t.topic().id === 'cemetery', 'manual pick respected');

  // 6b. Override a DETECTED topic → amber warning (top + above Fill); switch back → green
  w = await panel(RRM, userEmail);
  const sel = w.document.getElementById('topicSelect');
  sel.value = 'funeral'; sel.dispatchEvent(new w.Event('change'));
  let warns = [...w.document.querySelectorAll('.card .note-warn')].map(n => n.textContent);
  ok(warns.length === 2 && warns.every(t => /email says Cemetery, but Topic is set to Funeral/.test(t)), 'override warning shown twice: ' + JSON.stringify(warns));
  ok(/Funeral/.test(w.document.querySelector('.card').textContent), 'industry follows the user pick');
  sel.value = 'cemetery'; sel.dispatchEvent(new w.Event('change'));
  ok(w.document.querySelectorAll('.card .note-warn').length === 0 && /Topic set to Cemetery from the email/.test(w.document.querySelector('.card').textContent), 'switch back → green note');

  // 7. Email for RRM while on SCMM tab → warning
  w = await panel('https://www.seniorcaremarketingmax.com/wp-admin/post-new.php', userEmail);
  ok(/This email is for ringringmarketing\.com/.test(w.document.querySelector('.card').textContent), 'site mismatch warning');

  // 8. SCMM email with Home Care line
  w = await panel('https://www.seniorcaremarketingmax.com/wp-admin/post-new.php', userEmail.replace(/^Cemetery/, 'Home Care').replace('ringringmarketing.com', 'seniorcaremarketingmax.com'));
  ok(w.__t.topic().id === 'homecare', 'SCMM Home Care detected');

  // 9. rrmathome Window & Door alias
  w = await panel('https://www.rrmathome.com/wp-admin/post-new.php', userEmail.replace(/^Cemetery/, 'Windows & Doors').replace('ringringmarketing.com', 'rrmathome.com'));
  ok(w.__t.topic().id === 'windowdoor', 'rrmathome Windows & Doors → Window Door');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
