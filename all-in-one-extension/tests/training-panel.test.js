// Ported from tests/current-helpers/panel.test.js (original helper: training-extension). Only file paths,
// script stripping and the site-modes.js preload changed; assertions are unchanged.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
const html = fs.readFileSync(EXT + '/tools/training/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
const dom = new JSDOM(html, { runScripts: 'outside-only' });
const w = dom.window;
let tabUrl = 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_training';
w.chrome = { tabs: { query: async () => [{ id: 1, url: tabUrl }], onActivated: { addListener() {} }, onUpdated: { addListener() {} } } };
w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8')); w.eval(fs.readFileSync(EXT + '/tools/training/sidepanel.js', 'utf8') + '\n;window.__t = { parseEmail, buildPostContent, NICHES, pictureBaseName, youTubeWatchUrl, renderCards, setParsed: v => { parsedTrainings = v; } };');
const T = w.__t;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

const plain = `Cemetery
Title: What Types of Ads Work Best for Cemeteries?
Short Description: 
Compare Cemetery Ad Types Before You Choose One
Google Search can reach people actively looking for cemetery property. Facebook can support preneed awareness. Cemeteries can also consider YouTube Ads, Smart TV/Cable Ads (OTT), Banner Ads, Geofencing and ChatGPT Ads.
This recorded workshop shows you what to compare before choosing an ad type and what to measure once the campaign runs.
Watch as Welton Hong explains how to:
Compare ad types by who you want to reach 
Distinguish at-need from preneed intent 
Match Google Search, Facebook and other ad types to cemetery goals 
Measure calls, form submissions and appointment requests beyond clicks 
Check whether the landing page supports the ad’s goal 
Use this recording when your team is deciding where to put cemetery advertising budget.
CTA Button: Watch the Recording
Date of WS if needed: October 20, 2026
YT Link: https://youtu.be/psHWY6o4NQc`;

// Outlook rich paste: bullets arrive as <li>
const rich = `<div>Cemetery</div><div><b>Title:</b> What Types of Ads Work Best for Cemeteries?</div><div><b>Short Description:</b></div><div><b>Compare Cemetery Ad Types Before You Choose One</b></div><div>Google Search can reach people actively looking for cemetery property. Facebook can support preneed awareness.</div><div>This recorded workshop shows you what to compare.</div><div>Watch as Welton Hong explains how to:</div><ul><li>Compare ad types by who you want to reach</li><li>Check whether the landing page supports the ad’s goal</li></ul><div>Use this recording when your team is deciding where to put cemetery advertising budget.</div><div><b>CTA Button:</b> Watch the Recording</div><div><b>Date of WS if needed:</b> October 20, 2026</div><div><b>YT Link:</b> https://youtu.be/psHWY6o4NQc</div>`;

for (const [name, src] of [['plain', plain], ['rich', rich]]) {
  const r = T.parseEmail(src);
  ok(r.length === 1 && r[0].nicheKey === 'rrm-cemetery', name + ' niche cemetery');
  const t = r[0];
  ok(t.title === 'What Types of Ads Work Best for Cemeteries?', name + ' title');
  ok(t.shortDesc === 'Compare Cemetery Ad Types Before You Choose One', name + ' shortDesc');
  const body = T.buildPostContent(t, T.NICHES[t.nicheKey]);
  console.log(`--- ${name} body ---\n${body}\n`);
  ok(body.startsWith('<p><strong>Compare Cemetery Ad Types Before You Choose One</strong></p>'), name + ' bold lead in <p>');
  ok(!/popmake|cstm-btn|Watch the Recording/.test(body), name + ' no button');
  ok(!/CTA Button|YT Link|Date of WS/.test(body), name + ' no labels leak');
  ok(/<p>Use this recording when your team is deciding where to put cemetery advertising budget\.<\/p>$/.test(body), name + ' closing paragraph');
  if (name === 'rich') ok(/<ul>\n\t<li>Compare ad types by who you want to reach<\/li>/.test(body), 'rich bullets → ul');
  ok(T.youTubeWatchUrl(t.ytLink) === 'https://www.youtube.com/watch?v=psHWY6o4NQc', name + ' yt watch url');
}
ok(T.pictureBaseName('What Types of Ads Work Best for Cemeteries?') === 'what-types-of-ads-work-best-for-cemeteries-training-thumb', 'filename');
ok(T.pictureBaseName('What Types of Ads Work Best for Funeral Homes?') === 'what-types-of-ads-work-best-for-funeral-homes-training-thumb', 'filename funeral (matches published slug)');
ok(T.pictureBaseName('Don’t Miss: Q&A — 2027 Plans') === 'dont-miss-q-a-2027-plans-training-thumb', 'filename punctuation');
ok(T.pictureBaseName('x'.repeat(300)).length <= 105, 'filename capped');

// Old-way niche (RRM@home) unchanged: old format with popmake button + page
const s = T.parseEmail(plain.replace(/^Cemetery/, 'RRM@home'))[0];
ok(s.nicheKey === 'rrmathome', 'rrmathome niche');
const sb = T.buildPostContent(s, T.NICHES.rrmathome);
ok(/<div class="cstm-btn-wrap"><a class="popmake-2330 cstm-btn-popup">Watch the Recording<\/a><\/div>$/.test(sb), 'rrmathome keeps popup button');
ok(sb.startsWith('<strong>Compare'), 'rrmathome keeps old lead format');

// SCMM revamp (2026-12-15): Trainings post type like RRM, Industries left blank (Poll)
const sc = T.parseEmail(plain.replace(/^Cemetery/, 'SCMM'))[0];
ok(sc.nicheKey === 'scmm', 'scmm niche');
ok(T.NICHES.scmm.rrmTraining === true, 'scmm uses the Trainings post type');
ok(Array.isArray(T.NICHES.scmm.industries) && T.NICHES.scmm.industries.length === 0, 'scmm ticks no industry');
const scb = T.buildPostContent(sc, T.NICHES.scmm);
ok(scb.startsWith('<p><strong>Compare') && !/popmake|cstm-btn/.test(scb), 'scmm uses the new format, no button');

// Cards
T.setParsed([T.parseEmail(plain)[0], s, sc]);
T.renderCards();
const cards = w.document.querySelectorAll('.card');
ok(cards.length === 3, '3 cards');
ok(!cards[0].querySelector('.fill-page-btn'), 'RRM card has no Fill This Page');
ok(!/Page Content/.test(cards[0].textContent), 'RRM card has no page preview');
ok(!/Popmake|CTA Button/.test(cards[0].textContent), 'RRM card hides popmake/CTA');
ok(/Industry/.test(cards[0].textContent) && /Cemetery/.test(cards[0].textContent), 'RRM card shows Industry');
ok(cards[0].querySelector('.pic-zone'), 'RRM card has picture zone');
ok(cards[1].querySelector('.fill-page-btn') && cards[1].querySelector('.pic-zone'), 'RRM@home card keeps page btn + has picture zone');
ok(/Popmake/.test(cards[1].textContent), 'RRM@home card keeps popmake row');
ok(!cards[2].querySelector('.fill-page-btn') && cards[2].querySelector('.pic-zone'), 'SCMM card: no Fill This Page, has picture zone');
ok(!/Popmake|CTA Button/.test(cards[2].textContent), 'SCMM card hides popmake/CTA');
ok(/Industry\s*—\s*\(left blank\)/.test(cards[2].textContent), 'SCMM card says Industry is left blank: ' + cards[2].textContent.replace(/\s+/g, ' ').slice(0, 400));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
