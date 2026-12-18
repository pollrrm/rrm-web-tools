// RRM Promo Helper — runs on the RRM / SCMM post editor (wp-admin/post.php and
// post-new.php). Listens for RRM_PROMO_FILL from the side panel and fills a
// "Promo Scheduler" promo post:
//   • Title  → the staff label (#title)
//   • Content → the house wsp-solo / wsp-dual HTML, via the classic editor's
//     Code (Text) view (#content)
//   • Promo group → ticks the matching taxonomy term (best-effort, by name)
//   • Schedule → sets the Starts / Ends fields near those labels (best-effort)
//
// Title + Content are reliable (standard WP ids). Group + Schedule are located
// by their on-screen labels, so anything not found is reported back as "set by
// hand" rather than guessed. Distinct message type so it never collides with the
// Training / Blog / Video helpers.

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'RRM_PROMO_FILL' || !msg.payload) return;
  fillPromo(msg.payload)
    .then((status) => sendResponse(status))
    .catch((err) => { console.error('[RRM Promo Helper] fillPromo failed:', err); sendResponse({ ok: false, error: String(err) }); });
  return true; // async
});

function sleep(ms){ return new Promise(r => setTimeout(r, ms)); }

function setNativeValue(el, value){
  const proto = Object.getPrototypeOf(el);
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc && desc.set) desc.set.call(el, value); else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// ---- field locators ----------------------------------------------------

// The text inputs/textarea under a metabox whose heading or a label matches re.
function fieldsNearLabel(re){
  const out = [];
  // 1) <label for="…"> whose text matches.
  document.querySelectorAll('label').forEach(lab => {
    if (!re.test((lab.textContent || '').trim())) return;
    let el = lab.htmlFor && document.getElementById(lab.htmlFor);
    if (!el) el = lab.querySelector('input, textarea, select');
    if (el && !out.includes(el)) out.push(el);
  });
  if (out.length) return out;
  // 2) a postbox whose heading matches → its inputs.
  document.querySelectorAll('.postbox, .components-panel__body, .inside').forEach(box => {
    const head = box.querySelector('h2, h3, .postbox-header, .components-panel__body-title, button');
    const label = (head ? head.textContent : '') || '';
    if (!re.test(label.trim())) return;
    box.querySelectorAll('input[type="text"], input[type="date"], input[type="datetime-local"], input:not([type]), textarea')
      .forEach(el => { if (!out.includes(el)) out.push(el); });
  });
  return out;
}

// Convert "12/29/2026 00:00:00" → chosen format the Schedule field likely wants.
// We try the field's own type: date → YYYY-MM-DD, datetime-local → ...T00:00,
// otherwise leave the MM/DD/YYYY text as typed.
function formatForField(el, mdyText){
  const m = String(mdyText || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T]+(\d{1,2}):(\d{2}))?/);
  if (!m) return mdyText;
  const p2 = (n) => String(n).padStart(2, '0');
  const iso = `${m[3]}-${p2(m[1])}-${p2(m[2])}`;
  const hm = m[4] !== undefined ? `${p2(m[4])}:${p2(m[5])}` : '00:00';
  const type = (el.getAttribute('type') || '').toLowerCase();
  if (type === 'date') return iso;
  if (type === 'datetime-local') return `${iso}T${hm}`;
  return mdyText;
}

function tickGroup(name){
  if (!name) return false;
  const want = name.trim().toLowerCase();
  const labels = document.querySelectorAll('[id$="checklist"] label, .categorychecklist label, .components-checkbox-control__label');
  for (const lab of labels) {
    if ((lab.textContent || '').trim().toLowerCase() !== want) continue;
    let cb = lab.querySelector('input[type="checkbox"]');
    if (!cb && lab.htmlFor) cb = document.getElementById(lab.htmlFor);
    if (!cb) { const prev = lab.previousElementSibling; if (prev && prev.type === 'checkbox') cb = prev; }
    if (cb) { if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); cb.dispatchEvent(new Event('click', { bubbles: true })); } return true; }
  }
  return false;
}

// ---- main ---------------------------------------------------------------

async function fillPromo(p){
  const notes = [];

  // Content — the classic editor holds the HTML in #content. If it isn't there
  // this isn't a classic Promo editor, so bail before touching anything.
  const ta = document.getElementById('content');
  if (!ta) return { ok: false, error: 'no-content' };

  // Title (standard WP post title input).
  const titleEl = document.getElementById('title');
  if (p.label && titleEl) setNativeValue(titleEl, p.label);
  else if (p.label) notes.push('Title (paste the label manually)');

  const wrap = document.getElementById('wp-content-wrap');
  const wasVisual = wrap && wrap.classList.contains('tmce-active');
  const canSwitch = !!(window.switchEditors && window.switchEditors.go);
  if (wasVisual && canSwitch) { try { window.switchEditors.go('content', 'html'); } catch {} await sleep(250); }
  setNativeValue(ta, p.html);
  if (wasVisual && canSwitch) { await sleep(150); try { window.switchEditors.go('content', 'tmce'); } catch {} }
  else if (window.tinymce && window.tinymce.get && window.tinymce.get('content')) { try { window.tinymce.get('content').load(); } catch {} }

  // Promo group (taxonomy term).
  if (p.group && !tickGroup(p.group)) notes.push(`Promo group "${p.group}"`);

  // Schedule Starts / Ends (best-effort by label).
  const startEls = fieldsNearLabel(/^\s*start/i);
  const endEls = fieldsNearLabel(/^\s*end/i);
  if (p.start) { if (startEls[0]) setNativeValue(startEls[0], formatForField(startEls[0], p.start)); else notes.push(`Schedule Starts: ${p.start}`); }
  if (p.end)   { if (endEls[0])   setNativeValue(endEls[0],   formatForField(endEls[0], p.end));     else notes.push(`Schedule Ends: ${p.end}`); }

  toast('Promo filled. Review the fields, then Publish.' + (notes.length ? ' Some need setting by hand — see the panel.' : ''));
  return { ok: true, notes };
}

// Small confirmation toast on the WP page.
function toast(text){
  const id = 'rrm-promo-toast';
  const old = document.getElementById(id); if (old) old.remove();
  const el = document.createElement('div');
  el.id = id;
  el.textContent = text;
  el.style.cssText = [
    'position:fixed','top:60px','right:20px','z-index:100000',
    'background:#181b22','color:#e6e6e6','border:1px solid #2d7a3e','border-radius:8px',
    'padding:10px 14px','font:600 13px -apple-system,"Segoe UI",system-ui,sans-serif',
    'box-shadow:0 8px 24px rgba(0,0,0,.4)','max-width:360px'
  ].join(';');
  document.body.appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .4s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 400); }, 5000);
}
