const { JSDOM } = require('jsdom');
const fs = require('fs');
const EXT = process.argv[2];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };

function makeShell() {
  const html = fs.readFileSync(EXT + '/shell.html', 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const w = dom.window;
  w.chrome = {
    tabs: { query: async () => [], onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
    scripting: { executeScript: async () => [{ result: '' }] },
    storage: { local: { get: async () => ({}), set: async () => {} } },
    runtime: { getManifest: () => ({ version: '0.1.0' }) }
  };
  w.__aioTest = true;
  w.eval(fs.readFileSync(EXT + '/shared/site-modes.js', 'utf8'));
  w.eval(fs.readFileSync(EXT + '/shell.js', 'utf8'));
  w.__aio.TOOLS.forEach(t => { t.enabled = true; });
  return { w, aio: w.__aio };
}

// Gives a tool's (about:blank, same-origin) iframe a fake panel: #bulk + #extractBtn.
function fakePanel(aio, w, id) {
  aio.showTool(id);
  const f = w.document.querySelector(`iframe[data-tool="${id}"]`);
  f.contentDocument.body.innerHTML = '<textarea id="bulk"></textarea><button id="extractBtn">Extract</button>';
  aio.hookExtract(id, f);
  return f;
}

const guideEmail = `Cemetery
Site: https://www.ringringmarketing.com/
Lead Magnet Title: How Reviews Build Trust Before Families Choose: A Cemetery Reputation Checklist
AWS Link: https://rrm-partner-assets.s3.us-east-2.amazonaws.com/How+Reviews+Build+Trust

Subheading: A simple, practical way to strengthen credibility
Body: Families form opinions about your cemetery long before they ever call.
CTA Button: Download`;
const trainingEmail = 'Title: X\nShort Description: Y\nYT Link: https://youtu.be/abc';

(async () => {
  const { w, aio } = makeShell();
  const { classifyEmail } = aio;

  ok(classifyEmail(guideEmail) === 'guide', 'guide email → guide');
  ok(classifyEmail(trainingEmail) === 'training', 'training email → training');
  ok(classifyEmail('Destination Link: https://x\nVideo Link: https://youtu.be/a\nVideo Title: T') === 'video', 'video email → video');
  ok(classifyEmail('Lead Magnet Title: A\nVideo Link: https://youtu.be/a') === null, 'classifyEmail: tie → null');
  ok(classifyEmail('hello') === null, 'no labels → null');
  ok(classifyEmail('<strong>AWS Link:</strong> https://x\nSubheading: s') === 'guide', 'rich-paste <strong> labels counted');
  ok(classifyEmail('Body: please send the video link: soon') === null, 'label mid-line not counted');

  // Training email extracted in the Guide tool → one amber note naming Training
  const tf = fakePanel(aio, w, 'training');
  const gf = fakePanel(aio, w, 'guide');
  gf.contentDocument.getElementById('bulk').value = trainingEmail;
  gf.contentDocument.getElementById('extractBtn').click();
  const note = w.document.getElementById('aioNote');
  ok(!note.hidden && /Training/.test(note.textContent), 'mismatch note shown: ' + note.textContent);
  ok(w.document.querySelectorAll('.note-warn:not([hidden])').length === 1, 'exactly one note');

  // Clicking Switch moves to Training and carries the text (no auto-Extract)
  let inputFired = false;
  tf.contentDocument.getElementById('bulk').addEventListener('input', () => { inputFired = true; });
  let extractClicked = false;
  tf.contentDocument.getElementById('extractBtn').addEventListener('click', () => { extractClicked = true; });
  note.querySelector('button').click();
  ok(!tf.hidden && gf.hidden, 'switched to Training');
  ok(tf.contentDocument.getElementById('bulk').value === trainingEmail && inputFired, 'text carried over with input event');
  ok(!extractClicked, 'Extract not clicked automatically');
  ok(note.hidden, 'note cleared after switching');

  // Matching email → no note
  gf.contentDocument.getElementById('bulk').value = guideEmail;
  aio.showTool('guide');
  gf.contentDocument.getElementById('extractBtn').click();
  ok(note.hidden, 'matching email → no note');

  // Other tool disabled → no note
  {
    const s = makeShell();
    const f = fakePanel(s.aio, s.w, 'guide');
    s.aio.TOOLS.find(t => t.id === 'training').enabled = false;
    f.contentDocument.getElementById('bulk').value = trainingEmail;
    f.contentDocument.getElementById('extractBtn').click();
    ok(s.w.document.getElementById('aioNote').hidden, 'other tool disabled → no note');
  }

  // Panel without #extractBtn → hookExtract does nothing, no throw
  {
    const s = makeShell();
    s.aio.showTool('video');
    const f = s.w.document.querySelector('iframe[data-tool="video"]');
    let threw = false;
    try { s.aio.hookExtract('video', f); } catch { threw = true; }
    ok(!threw, 'missing Extract button tolerated');
  }

  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
