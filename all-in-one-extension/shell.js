// RRM All-in-One Helper — shell panel.
// Hosts each tool's own side-panel page in its own <iframe> (same extension
// origin, so chrome.* APIs work inside). Iframes keep the tools isolated:
// separate globals, and one tool failing can't stop the others. Iframes are
// created on first show and then only hidden/shown — never reloaded — so a
// fill keeps running when you switch tabs.

const TOOLS = [
  { id: 'video',    label: 'Video',           page: 'tools/video/sidepanel.html',  enabled: true },
  { id: 'guide',    label: 'Marketing Guide', page: 'tools/guide/sidepanel.html',  enabled: true },
  { id: 'training', label: 'Training',        page: 'tools/training/sidepanel.html', enabled: true },
  { id: 'promo',    label: 'Promo',           page: 'tools/promo/sidepanel.html',    enabled: true }
];

// RRM revamped post types → tool (used only on sites whose mode is 'new').
const POST_TYPE_TOOL = { rrm_video: 'video', rrm_guide: 'guide', rrm_training: 'training', rrm_promo: 'promo' };

const EDITOR_PATH_RE = /\/wp-admin\/post(-new)?\.php$/;

let currentTool = null;
let currentSiteId = null;

const tabbar  = document.getElementById('tabbar');
const framesEl = document.getElementById('frames');
const emptyMsg = document.getElementById('emptyMsg');

function toolById(id) { return TOOLS.find(t => t.id === id) || null; }
function isEnabled(id) { const t = toolById(id); return !!(t && t.enabled); }

function editorSite(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const site = rrmSiteForHost(u.hostname);
  if (!site || !EDITOR_PATH_RE.test(u.pathname)) return null;
  return { site, u };
}

function pickTool({ url, bodyClass, lastTool }) {
  const ed = editorSite(url);
  if (!ed) return null;
  const m = /(?:^|\s)post-type-([a-z_]+)/.exec(bodyClass || '');
  const postType = ed.u.searchParams.get('post_type') || (m && m[1]) || '';
  const cptTool = POST_TYPE_TOOL[postType];
  if (cptTool && isEnabled(cptTool) && rrmSiteMode(ed.site.id, cptTool) === 'new') return cptTool;
  return lastTool && isEnabled(lastTool) ? lastTool : null;
}

async function probeActiveTab() {
  let tab;
  try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); } catch { return null; }
  if (!tab || !tab.url) return null;
  let bodyClass = '';
  if (editorSite(tab.url)) {
    try {
      const [r] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => (document.body ? document.body.className : '')
      });
      bodyClass = (r && r.result) || '';
    } catch { /* page not ready / not scriptable — URL alone still works */ }
  }
  return { url: tab.url, bodyClass };
}

function renderTabs() {
  for (const t of TOOLS) {
    let b = tabbar.querySelector(`[data-tab="${t.id}"]`);
    if (!b) {
      b = document.createElement('button');
      b.className = 'tab';
      b.dataset.tab = t.id;
      b.addEventListener('click', () => showTool(t.id));
      tabbar.insertBefore(b, document.getElementById('ver'));
    }
    b.disabled = !t.enabled;
    b.textContent = t.label;
    b.title = t.enabled ? "" : "Coming soon";
    b.classList.toggle('active', t.id === currentTool);
  }
}

function frameFor(id) { return framesEl.querySelector(`iframe[data-tool="${id}"]`); }

function showTool(id) {
  const t = toolById(id);
  if (!t || !t.enabled) return;
  let f = frameFor(id);
  if (!f) {
    f = document.createElement('iframe');
    f.dataset.tool = id;
    f.setAttribute('allow', 'clipboard-read; clipboard-write');
    f.title = t.label;
    f.src = t.page;
    framesEl.appendChild(f);
    if (typeof onFrameCreated === 'function') onFrameCreated(id, f);
  }
  for (const other of framesEl.querySelectorAll('iframe')) other.hidden = other !== f;
  emptyMsg.hidden = true;
  currentTool = id;
  renderTabs();
  if (typeof onToolShown === 'function') onToolShown(id);
  if (currentSiteId) rememberTool(currentSiteId, id);
}

function rememberTool(siteId, id) { return rrmRememberTool(siteId, id); }

async function autoPick() {
  try {
    const p = await probeActiveTab();
    const ed = p && editorSite(p.url);
    currentSiteId = ed ? ed.site.id : null;
    if (!p) return null;
    let lastTool = null;
    if (currentSiteId) {
      try { lastTool = ((await chrome.storage.local.get('aio_lastTool')).aio_lastTool || {})[currentSiteId] || null; } catch {}
    }
    const t = pickTool({ url: p.url, bodyClass: p.bodyClass, lastTool });
    if (t && t !== currentTool) showTool(t);
    return t;
  } catch (e) {
    console.warn('[RRM All-in-One] autoPick failed:', e);
    return null;
  }
}

// ---- "This looks like a different tool's email" note ----
// Each tool's emails carry labels the others don't. Counted only at a line
// start (a leading <strong>/<b> from a rich Outlook paste is allowed).
const EMAIL_LABELS = {
  guide:    ['lead magnet title:', 'aws link:', 'subheading:'],
  training: ['short description:', 'date of ws', 'yt link:'],
  video:    ['destination link:', 'video link:', 'video title:']
};

function classifyEmail(text) {
  const lines = String(text || '').split(/\r?\n/)
    .map(l => l.replace(/^\s*(?:<(?:strong|b)\b[^>]*>\s*)*/i, '').toLowerCase());
  let best = null, bestHits = 0, tie = false;
  for (const [tool, labels] of Object.entries(EMAIL_LABELS)) {
    const hits = labels.filter(lab => lines.some(l => l.startsWith(lab))).length;
    if (hits > bestHits) { best = tool; bestHits = hits; tie = false; }
    else if (hits && hits === bestHits) tie = true;
  }
  return bestHits && !tie ? best : null;
}

const noteEl = document.getElementById('aioNote');
function hideNote() { noteEl.hidden = true; noteEl.textContent = ''; }

function putTextInTool(id, text) {
  const f = frameFor(id);
  if (!f) return;
  const put = () => {
    try {
      const b = f.contentDocument && f.contentDocument.getElementById('bulk');
      if (!b) return false;
      b.value = text;
      b.dispatchEvent(new f.contentWindow.Event('input', { bubbles: true }));
      return true;
    } catch { return false; }
  };
  if (!put()) f.addEventListener('load', put, { once: true });
}

function onExtract(toolId, doc) {
  hideNote();
  let text = '';
  try { text = doc.getElementById('bulk').value; } catch { return; }
  const other = classifyEmail(text);
  if (!other || other === toolId || !isEnabled(other)) return;
  const label = toolById(other).label;
  noteEl.textContent = `This looks like a ${label} email. `;
  const btn = document.createElement('button');
  btn.textContent = `Switch to ${label}`;
  btn.addEventListener('click', () => { showTool(other); putTextInTool(other, text); });
  noteEl.appendChild(btn);
  noteEl.hidden = false;
}

function hookExtract(toolId, iframe) {
  const attach = () => {
    try {
      const d = iframe.contentDocument;
      const btn = d && d.getElementById('extractBtn');
      if (!btn || btn.__aioHooked) return;
      btn.__aioHooked = true;
      btn.addEventListener('click', () => onExtract(toolId, d));
    } catch { /* not reachable — tool still works, just no note */ }
  };
  iframe.addEventListener('load', attach);
  attach();
}

function onFrameCreated(id, f) { hookExtract(id, f); }
function onToolShown() { hideNote(); }

// ---- "Open the Add New page" links from the tools ----
// A tool asks the shell to open an editor tab. Only same-extension senders and
// real WordPress editor URLs on the four sites are accepted. The tool is
// remembered for that site first, so autoPick keeps the panel on it.
window.addEventListener('message', async (e) => {
  if (e.origin !== location.origin) return;
  const d = e.data;
  if (!d || d.type !== 'aio-open-add-new' || !toolById(d.tool)) return;
  const ed = editorSite(d.url);
  if (!ed) return;
  await rememberTool(ed.site.id, d.tool);
  try { await chrome.tabs.create({ url: d.url, active: true }); } catch (err) {
    console.warn('[RRM All-in-One] Could not open tab:', err);
  }
});

try { document.getElementById('ver').textContent = 'v' + chrome.runtime.getManifest().version; } catch {}
renderTabs();

if (window.__aioTest) {
  window.__aio = { TOOLS, pickTool, showTool, autoPick, probeActiveTab, classifyEmail, hookExtract };
} else {
  autoPick();
  chrome.tabs.onActivated.addListener(() => autoPick());
  chrome.tabs.onUpdated.addListener((id, info) => { if (info.status === 'complete') autoPick(); });
}
