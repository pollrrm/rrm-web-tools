// The panel fetches PDFs (Marketing Guide cover) and thumbnails straight from
// their hosts; that only works for hosts listed in host_permissions. Guide
// PDFs have moved buckets before (rrm-partner-assets → ringringmktg), so any
// S3 bucket must be covered.
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

const hosts = JSON.parse(fs.readFileSync(EXT + '/manifest.json', 'utf8')).host_permissions;
// Chrome match pattern → RegExp (scheme://host/path, '*.' = any subdomain).
const toRe = (p) => {
  const m = /^(https?|\*):\/\/(\*|(?:\*\.)?[^/*]+)(\/.*)$/.exec(p);
  if (!m) return null;
  const host = m[2] === '*' ? '[^/]+' : m[2].replace(/\./g, '\\.').replace(/^\\\*\\\./, '(?:[^/]+\\.)?').replace(/^\*\\\./, '(?:[^/]+\\.)?');
  return new RegExp('^' + (m[1] === '*' ? 'https?' : m[1]) + ':\\/\\/' + host + m[3].replace(/[.?+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
};
const covered = (url) => hosts.some(p => { const re = toRe(p); return re && re.test(url); });

for (const url of [
  'https://ringringmktg.s3.us-west-2.amazonaws.com/Future-Ready+SEO%3A+Build+Lasting+Visibility+for+Your+Funeral+Home',
  'https://ringringmktg.s3.amazonaws.com/Some+Guide',
  'https://rrm-partner-assets.s3.us-east-2.amazonaws.com/Some+Guide',
  'https://rrm-partner-assets.s3.amazonaws.com/Some+Guide',
  'https://img.youtube.com/vi/RBF4HpBuJ7I/hqdefault.jpg'
]) ok(covered(url), 'host_permissions cover ' + url);

// Promo filler runs on the RRM + SCMM editors (Add New and Edit).
const cs = JSON.parse(fs.readFileSync(EXT + '/manifest.json', 'utf8')).content_scripts;
const promoCs = cs.find(c => c.js.includes('tools/promo/content-wp.js'));
ok(promoCs, 'promo content script registered');
for (const url of ['https://www.ringringmarketing.com/wp-admin/post-new.php', 'https://ringringmarketing.com/wp-admin/post.php',
  'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php', 'https://seniorcaremarketingmax.com/wp-admin/post.php'])
  ok(promoCs && promoCs.matches.some(p => toRe(p).test(url + '?post_type=rrm_promo')), 'promo content script matches ' + url);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
