// Promo Helper — parser + house-markup builders (run against the all-in-one's tools/promo).
//   node promo-panel.test.js ..
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2] + '/tools/promo';
const html = fs.readFileSync(EXT + '/sidepanel.html', 'utf8').replace(/<script src="sidepanel.js"><\/script>/, '');
const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://www.ringringmarketing.com/wp-admin/post-new.php' });
const w = dom.window;
w.chrome = { tabs: { query: async () => [{ id: 1, url: 'https://www.ringringmarketing.com/wp-admin/post-new.php' }], onActivated: { addListener() {} }, onUpdated: { addListener() {} } } };
w.eval(fs.readFileSync(EXT + '/sidepanel.js', 'utf8'));
const T = w.__rrmPromo;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

// ---- parse a solo workshop email -----------------------------------------
const soloEmail = `Posting Schedule: Dec. 29, 2026 - Jan. 11, 2027
Title: Who Sends You Families? How Funeral Homes and Cemeteries Use LinkedIn to Build a Referral Network
Details: Tuesday, Jan. 12, at 2 p.m. Eastern
Short Description: Professional referrals can help more families discover your funeral home or cemetery. Join Welton Hong for a free workshop.
CTA Button: Save My Spot
Signup Link: https://get.ringringmarketing.com/sign-up?utm_source=rrm&utm_medium=home-page`;

const p = T.parseEmail(soloEmail);
ok(p.template === 'single', 'solo email → single template');
ok(p.start === '2026-12-29', 'start parsed 2026-12-29');
ok(p.end === '2027-01-11', 'end parsed 2027-01-11 (rolls to next year)');
ok(/Who Sends You Families/.test(p.title), 'title parsed');
ok(p.cta === 'Save My Spot', 'cta parsed');
ok(p.link === 'https://get.ringringmarketing.com/sign-up?utm_source=rrm&utm_medium=home-page', 'link parsed');
ok(/referrals can help/.test(p.desc), 'description parsed');

// ---- dateline → machine datetime -----------------------------------------
ok(T.datelineToIso('Tuesday, Jan. 12, at 2 p.m. Eastern', 2027) === '2027-01-12T14:00-05:00', 'dateline → ISO with Eastern zone');
ok(T.datelineToIso('Wed., March 3 at 11 a.m. Central', 2027) === '2027-03-03T11:00-06:00', 'dateline → ISO Central');
ok(T.datelineToIso('No date here', 2027) === '', 'un-parseable dateline → empty');

// ---- solo builder --------------------------------------------------------
const solo = T.buildSolo({
  title: 'Who Sends You Families?',
  dateline: 'Tuesday, Jan. 12, at 2 p.m. Eastern',
  datetime: '2027-01-12T14:00-05:00',
  desc: 'Build a referral network.',
  cta: 'Save My Spot',
  link: 'https://get.ringringmarketing.com/sign-up?utm_source=rrm&utm_medium=home-page',
  img: 'https://www.ringringmarketing.com/wp-content/uploads/x.webp',
  imgW: '500', imgH: '514', name: 'Welton Hong', eyebrow: 'Next Workshop · Free Event'
});
console.log('--- solo ---\n' + solo + '\n');
ok(/^<article class="wsp-solo">/.test(solo), 'solo root article');
ok(solo.includes('<h3 class="wsp-solo__title">Who Sends You Families?</h3>'), 'solo title');
ok(solo.includes('<time datetime="2027-01-12T14:00-05:00">Tuesday, Jan. 12, at 2 p.m. Eastern</time>'), 'solo <time> machine + human');
ok(solo.includes('class="wsp-btn wsp-btn--solo"'), 'solo button class');
ok(!solo.includes('rrmw-sr'), 'no rrmw-sr span (theme adds the "opens in a new tab" note itself)');
ok(solo.includes('aria-hidden="true" tabindex="-1"'), 'solo image link is aria-hidden');
ok(solo.includes('href="https://get.ringringmarketing.com/sign-up?utm_source=rrm&amp;utm_medium=home-page"'), 'ampersand encoded as &amp; in href');
ok(!/&(?!amp;|lt;|gt;|quot;)/.test(solo), 'no bare ampersands anywhere');
ok(solo.includes('width="500" height="514"'), 'solo image dimensions');
ok(solo.includes('<figcaption class="wsp-name">Welton Hong</figcaption>'), 'solo figcaption');
ok(solo.includes('<p class="wsp-eyebrow">Next Workshop · Free Event</p>'), 'solo eyebrow');

// figcaption omitted when no name
ok(!T.buildSolo({ title: 't', dateline: 'd', desc: 'x', cta: 'c', link: 'https://e.com', img: 'https://i.com' }).includes('figcaption'), 'no name → no figcaption');

// ---- dual builder --------------------------------------------------------
const dual = T.buildDual({
  headline: 'Two Workshops', body: 'Pick your track.',
  cta1: 'FH Workshop', link1: 'https://a.com?x=1&y=2', img1: 'https://i1.com',
  cta2: 'CEM Workshop', link2: 'https://b.com', img2: 'https://i2.com', eyebrow: 'Next Workshop'
});
ok(/^<article class="wsp-dual">/.test(dual), 'dual root article');
ok((dual.match(/wsp-dual__item/g) || []).length === 2, 'dual has two items');
ok(dual.includes('class="wsp-btn wsp-btn--dual"'), 'dual button class');
ok(dual.includes('href="https://a.com?x=1&amp;y=2"'), 'dual ampersand encoded');

// ---- per-site default images ---------------------------------------------
ok(/ringringmarketing\.com/.test(T.SITE_IMAGES.rrm.img) && T.SITE_IMAGES.rrm.img.endsWith('.jpg'), 'RRM default = ringringmarketing jpg');
ok(/seniorcaremarketingmax\.com/.test(T.SITE_IMAGES.scmm.img) && T.SITE_IMAGES.scmm.img.endsWith('.webp'), 'SCMM default = seniorcaremarketingmax webp');
// init (tab = RRM) seeds the RRM default into the image field.
ok(w.document.getElementById('s_img').value === T.SITE_IMAGES.rrm.img, 'panel seeds RRM default on an RRM tab');

// ---- paste-image zones present, wired to the right fields -----------------
const zones = [...w.document.querySelectorAll('.pic-zone')];
ok(zones.length === 3, 'three paste zones (solo + 2 dual)');
ok(zones.some(z => z.dataset.img === 's_img' && z.dataset.w === 's_imgw' && z.dataset.h === 's_imgh'), 'solo zone targets s_img + width/height');
ok(zones.some(z => z.dataset.img === 'd1_img') && zones.some(z => z.dataset.img === 'd2_img'), 'dual zones target d1_img / d2_img');
ok(zones.every(z => z.querySelector('.pic-upload') && z.querySelector('.pic-remove')), 'each zone has an explicit Upload + Remove button');
ok(typeof T.slugify === 'function' && T.slugify('Who Sends You Families?!') === 'who-sends-you-families', 'slugify cleans a title for a filename');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
