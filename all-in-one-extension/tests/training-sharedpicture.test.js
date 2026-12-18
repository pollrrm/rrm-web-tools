// One picture paste for every card of an "All Industry" email (all-in-one only, Poll 2026-12-04).
const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

const body = `Title: The Content Is Already There
Short Description:
Find Better Social Media Stories
CTA Button: Watch the Recording Now
Date of WS if needed: November 09, 2026
YT Link: https://youtu.be/RBF4HpBuJ7I`;

async function panel() {
  const html = fs.readFileSync(EXT + '/tools/training/sidepanel.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const w = new JSDOM(html, { runScripts: 'outside-only' }).window;
  const sent = [];
  w.chrome = { tabs: {
    query: async () => [{ id: 1, url: 'https://www.seniorcaremarketingmax.com/wp-admin/post-new.php' }],
    sendMessage: async (id, msg) => { sent.push(msg); return { ok: false, error: 'stop before upload' }; },
    onActivated: { addListener() {} }, onUpdated: { addListener() {} }
  } };
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8'));
  w.eval(fs.readFileSync(EXT + '/tools/training/sidepanel.js', 'utf8') + '\n;window.__t = { get: () => parsedTrainings };');
  // createImageBitmap/OffscreenCanvas don't exist in jsdom — stand in for the resize step.
  w.preparePicture = async (file, baseName) => ({ dataUrl: 'data:image/jpeg;base64,AAAA', filename: baseName + '.jpg', width: 800, height: 450, bytes: 2048, note: '' });
  await tick();
  const d = w.document;
  d.getElementById('bulk').value = '';
  const extract = async (text) => { d.getElementById('bulk').value = text; d.getElementById('extractBtn').click(); await tick(); };
  const paste = async (card) => {
    const zone = card.querySelector('.pic-zone');
    const e = new w.Event('paste', { bubbles: true, cancelable: true });
    e.clipboardData = { items: [{ kind: 'file', type: 'image/png', getAsFile: () => ({ type: 'image/png' }) }] };
    zone.dispatchEvent(e);
    await tick();
  };
  const cards = () => [...d.querySelectorAll('#results .card')];
  const shown = c => !c.querySelector('.pic-preview').hidden;
  return { w, d, extract, paste, cards, shown, T: w.__t, sent };
}

(async () => {
  // 1. All Industry: one paste fills every card
  let p = await panel();
  await p.extract('All Industry\n' + body);
  await p.paste(p.cards()[0]);
  const list = p.T.get();
  ok(list.length === 3 && list.every(t => t.picture && t.picture === list[0].picture), 'all three cards share the picture');
  ok(p.cards().every(p.shown), 'every card shows the picture preview');
  ok(/all 3 sites/i.test(p.cards()[0].querySelector('.pic-status').textContent), 'note says it is used for all sites: ' + p.cards()[0].querySelector('.pic-status').textContent);

  // 2. The SCMM card's Fill sends hasPicture (picture came from the RRM card's paste)
  p.cards()[2].querySelector('.fill-post-btn').click();
  await tick(50);
  const msg = p.sent.find(m => m.type === 'RRM_TRAINING_FILL_POST');
  ok(msg && msg.payload.hasPicture === true, 'SCMM fill carries the shared picture');

  // 3. Remove on any card clears all of them
  p.cards()[1].querySelector('.pic-remove').click();
  await tick();
  ok(p.T.get().every(t => !t.picture) && p.cards().every(c => !p.shown(c)), 'remove clears every card');

  // 4. Pasting on a later card also shares
  await p.paste(p.cards()[2]);
  ok(p.T.get().every(t => t.picture) && p.cards().every(p.shown), 'paste on the SCMM card also fills all');

  // 5. Separate per-niche sections are NOT shared
  p = await panel();
  await p.extract('Cemetery\n' + body + '\n\nFuneral\n' + body.replace('The Content', 'Other Content'));
  ok(p.T.get().length === 2, 'two separate sections parsed');
  await p.paste(p.cards()[0]);
  ok(p.T.get()[0].picture && !p.T.get()[1].picture, 'separate sections keep their own pictures');
  ok(p.shown(p.cards()[0]) && !p.shown(p.cards()[1]), 'only the pasted card shows a picture');

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
