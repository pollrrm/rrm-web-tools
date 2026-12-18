// RRM Promo Helper — side panel (WP "Promo Scheduler" plugin flow)
// Paste the promo email → Parse → review the fields → get the house wsp-solo /
// wsp-dual HTML to copy, or auto-fill a new Promo post (Title + Content, plus a
// best-effort Promo group + Schedule).
//
// The RRM/SCMM homepage no longer uses WPBakery promo rows. Promos are now their
// own posts in the "Promo Scheduler" plugin: Title = staff label, Content box =
// the promo HTML (Code view), a "Promo groups" term (e.g. Home workshop), and a
// native Schedule (Starts / Ends). This panel builds that HTML and fills it in.

// ============================================================================
// House markup — the hand-built promo structure on the revamped site.
//   solo = one workshop  → <article class="wsp-solo">
//   dual = two workshops → <article class="wsp-dual">
// CTA and the (duplicate) image link open in a new tab with a screen-reader
// "(opens in a new tab)" note; the image link is aria-hidden so it isn't a second
// tab stop. Ampersands in URLs are written &amp;.
// ============================================================================

// Convenience default: the speaker banner reused on recent RRM workshop promos.
// Visible and editable — change it per promo (or clear it) before building.
const DEFAULT_IMG = 'https://www.ringringmarketing.com/wp-content/uploads/2026/12/website-banner-speaker-Image.jpg'; // Media item 9501336

const DEFAULT_IMG_W = '500';
const DEFAULT_IMG_H = '514';
const DEFAULT_EYEBROW = 'Next Workshop · Free Event';
const DEFAULT_GROUP = 'Home workshop';

// The two sites the promos run on. Fill works on the Promo editor (post.php /
// post-new.php) of either.
const SITES = [
  { key: 'rrm',  chip: 'RRM',  hostRe: /(^|\.)ringringmarketing\.com$/i,      pathRe: /\/wp-admin\/post(-new)?\.php/ },
  { key: 'scmm', chip: 'SCMM', hostRe: /(^|\.)seniorcaremarketingmax\.com$/i, pathRe: /\/wp-admin\/post(-new)?\.php/ }
];

const MONTHS = {
  january:1,february:2,march:3,april:4,may:5,june:6,july:7,august:8,september:9,october:10,november:11,december:12,
  jan:1,feb:2,mar:3,apr:4,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12
};

// ============================================================================
// Encoders
// ============================================================================
// Text node content (title, description, CTA label, name, dateline).
function esc(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
// Attribute value, incl. URLs: ampersands → &amp;, quotes → &quot;. Leaves the
// rest of the URL intact (no percent-encoding — the house markup uses raw URLs).
function attrUrl(u){ return String(u == null ? '' : u).trim().replace(/&/g,'&amp;').replace(/"/g,'&quot;'); }

// ============================================================================
// House-markup builders
// ============================================================================
function buildSolo(v){
  const link = attrUrl(v.link);
  const dateInner = v.datetime
    ? `<time datetime="${attrUrl(v.datetime)}">${esc(v.dateline)}</time>`
    : `<time>${esc(v.dateline)}</time>`;
  const wh = (v.imgW && v.imgH) ? `width="${esc(v.imgW)}" height="${esc(v.imgH)}" ` : '';
  const eyebrow = v.eyebrow ? `<p class="wsp-eyebrow">${esc(v.eyebrow)}</p>\n` : '';
  const figcap = v.name ? `\n<figcaption class="wsp-name">${esc(v.name)}</figcaption>` : '';
  return `<article class="wsp-solo">
<div class="wsp-solo__body">
${eyebrow}<h3 class="wsp-solo__title">${esc(v.title)}</h3>
<p class="wsp-date">${dateInner}</p>
<p class="wsp-solo__text">${esc(v.desc)}</p>
<p class="wsp-solo__cta"><a class="wsp-btn wsp-btn--solo" href="${link}" target="_blank" rel="noopener noreferrer">${esc(v.cta)}<span class="rrmw-sr"> (opens in a new tab)</span></a></p>
</div>
<figure class="wsp-solo__photo">
<p class="wsp-pic"><a href="${link}" target="_blank" rel="noopener noreferrer" aria-hidden="true" tabindex="-1"><img src="${attrUrl(v.img)}" alt="" ${wh}/></a></p>${figcap}
</figure>
</article>`;
}

// NOTE: dual markup is modelled on the documented class names (wsp-dual__text /
// __media / __item / __img / __cta) but hasn't been diffed against a live dual
// promo yet — compare with a known-good one before publishing a dual.
function buildDual(v){
  const eyebrow = v.eyebrow ? `<p class="wsp-eyebrow">${esc(v.eyebrow)}</p>\n` : '';
  const item = (link, img, cta) => {
    const l = attrUrl(link);
    return `<div class="wsp-dual__item">
<p class="wsp-dual__img"><a href="${l}" target="_blank" rel="noopener noreferrer" aria-hidden="true" tabindex="-1"><img src="${attrUrl(img)}" alt="" /></a></p>
<p class="wsp-dual__cta"><a class="wsp-btn wsp-btn--dual" href="${l}" target="_blank" rel="noopener noreferrer">${esc(cta)}<span class="rrmw-sr"> (opens in a new tab)</span></a></p>
</div>`;
  };
  return `<article class="wsp-dual">
<div class="wsp-dual__text">
${eyebrow}<h3 class="wsp-dual__title">${esc(v.headline)}</h3>
<p class="wsp-dual__body">${esc(v.body)}</p>
</div>
<div class="wsp-dual__media">
${item(v.link1, v.img1, v.cta1)}
${item(v.link2, v.img2, v.cta2)}
</div>
</article>`;
}

// ============================================================================
// Date helpers
// ============================================================================
// Parse "MM/DD/YYYY hh:mm:ss" (Pacific) → YYYYMMDDHHMMSS; date-only → YYYYMMDD.
// Returns '' if it can't be parsed. Used only to validate the Schedule fields.
function dtDigits(v){
  v = String(v || '').trim();
  if (!v) return '';
  var m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?$/);
  if (!m) return '';
  var mo = +m[1], d = +m[2], y = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  var p2 = function(n){ return String(n).padStart(2, '0'); };
  if (m[4] === undefined) return '' + y + p2(mo) + p2(d);
  var hh = +m[4], mi = +m[5], ss = m[6] !== undefined ? +m[6] : 0, ap = m[7];
  if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && hh < 12) hh += 12; if (ap === 'am' && hh === 12) hh = 0; }
  if (hh > 23 || mi > 59 || ss > 59) return '';
  return '' + y + p2(mo) + p2(d) + p2(hh) + p2(mi) + p2(ss);
}
// "2026-08-19" → "08/19/2026"
function isoToMDY(iso){ var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[2] + '/' + m[3] + '/' + m[1] : ''; }

// Best-effort "event date line" → machine datetime for <time datetime="…">.
// "Tuesday, Jan. 12, at 2 p.m. Eastern" + year 2027 → "2027-01-12T14:00-05:00".
// Returns '' if it can't find a month+day+time. Zone is a guess (Eastern→-05:00
// standard time) — the panel shows it as an editable field so it can be fixed.
function datelineToIso(text, year){
  const s = String(text || '');
  const mm = s.match(/([A-Za-z]+)\.?\s+(\d{1,2})/);
  if (!mm || !MONTHS[mm[1].toLowerCase()]) return '';
  const mo = MONTHS[mm[1].toLowerCase()], day = parseInt(mm[2], 10);
  const tm = s.match(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?/i);
  if (!tm) return '';
  let hh = parseInt(tm[1], 10); const mi = tm[2] ? parseInt(tm[2], 10) : 0;
  const ap = tm[3].toLowerCase();
  if (ap === 'p' && hh < 12) hh += 12; if (ap === 'a' && hh === 12) hh = 0;
  let zone = '';
  if (/eastern|\bet\b|\best\b|\bedt\b/i.test(s)) zone = '-05:00';
  else if (/central|\bct\b|\bcst\b|\bcdt\b/i.test(s)) zone = '-06:00';
  else if (/mountain|\bmt\b|\bmst\b|\bmdt\b/i.test(s)) zone = '-07:00';
  else if (/pacific|\bpt\b|\bpst\b|\bpdt\b/i.test(s)) zone = '-08:00';
  const y = year || parseInt(laParts(new Date()).year, 10);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${y}-${p2(mo)}-${p2(day)}T${p2(hh)}:${p2(mi)}${zone}`;
}

// ============================================================================
// Email parsing (labelled). Fields are editable after parsing, so the parse
// only needs to get close — the inputs are the source of truth.
// ============================================================================
function looksLikeHtml(t){ return /<(div|p|b|strong|li|ul|ol|br|span)\b[^>]*>/i.test(t); }
function htmlToText(html){
  let t = html
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_,i)=>i.replace(/<[^>]+>/g,'').trim()+'\n')
    .replace(/<\/?(ul|ol)[^>]*>/gi,'\n')
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/(div|p|h[1-6])\s*>/gi,'\n')
    .replace(/<[^>]+>/g,'')
    .replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/&quot;/g,'"').replace(/&#39;|&rsquo;|&lsquo;/g,"'").replace(/&rdquo;|&ldquo;/g,'"')
    .replace(/&mdash;/g,'—').replace(/&ndash;/g,'–').replace(/&hellip;/g,'…');
  return t.replace(/\r\n?/g,'\n').replace(/[ \t]+/g,' ').replace(/^[ \t]+|[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').trim();
}

// Map a label (text before the first ":") to a field type, or null. Keyword +
// prefix tolerant: "Solo Headline:", "Dual Headline:", "Title:" → title, etc.
// Order matters: more specific keywords first.
function classifyLabel(label){
  const l = String(label).toLowerCase().trim();
  if (!l || l.length > 60) return null;
  if (/^\s*(?:\*|-|•|·)?\s*add\b/.test(l)) return null; // "Add Link…" is an instruction
  if (l.includes('posting schedule') || l.includes('schedule')) return 'schedule';
  if (l.includes('headline') || l.includes('title')) return 'title';
  if (l.includes('description') || l.includes('body') || l.includes('copy')) return 'desc';
  if (l.includes('date') || l.includes('time') || l.includes('details') || l.includes('when')) return 'dateline';
  if (l.includes('link') || l.includes('url')) return 'link';
  if (l.includes('cta') || l.includes('button')) return 'cta';
  return null;
}

function extractFields(text){
  const lines = text.split(/\n/);
  const labeled = [];
  for (let i = 0; i < lines.length; i++) {
    const ci = lines[i].indexOf(':');
    if (ci < 0) continue;
    const type = classifyLabel(lines[i].slice(0, ci));
    if (!type) continue;
    labeled.push({ type, value: lines[i].slice(ci + 1).trim(), idx: i });
  }
  return { lines, labeled };
}

const firstOf = (f, type) => f.labeled.find(e => e.type === type) || null;
const valuesOf = (f, type) => f.labeled.filter(e => e.type === type).map(e => e.value).filter(Boolean);
const urlOf = (v) => { const m = String(v || '').match(/https?:\/\/\S+/); return m ? m[0] : ''; };

function blockValue(f, entry){
  if (!entry) return '';
  const parts = [];
  if (entry.value) parts.push(entry.value);
  let nextIdx = f.lines.length;
  for (const e of f.labeled) if (e.idx > entry.idx && e.idx < nextIdx) nextIdx = e.idx;
  for (let i = entry.idx + 1; i < nextIdx; i++) { const t = f.lines[i].trim(); if (t) parts.push(t); }
  return parts.join(' ').trim();
}

// "August 11-19 (11:59PM)" / "July 30 - August 12, 2026" / "8/11 - 8/19" /
// "August 11" → { start, end } ISO.
function parseDateRange(value){
  let s = String(value || '').replace(/\([^)]*\)/g, '').trim();
  if (!s) return { start:'', end:'' };
  const yearM = s.match(/\b(20\d{2})\b/);
  let year = yearM ? parseInt(yearM[1], 10) : parseInt(laParts(new Date()).year, 10);
  const parts = s.split(/\s*(?:-|–|—|\bto\b|\bthrough\b|\bthru\b)\s*/i);
  const md = (str, fallbackMonth) => {
    str = str.replace(/,?\s*\/?20\d{2}\b/, '').trim();
    let mm = str.match(/([A-Za-z]+)\.?\s+(\d{1,2})/);
    if (mm && MONTHS[mm[1].toLowerCase()]) return { month: MONTHS[mm[1].toLowerCase()], day: parseInt(mm[2],10) };
    let nm = str.match(/\b(\d{1,2})\/(\d{1,2})\b/);
    if (nm && +nm[1] >= 1 && +nm[1] <= 12) return { month: +nm[1], day: +nm[2] };
    let dd = str.match(/(\d{1,2})/);
    if (dd && fallbackMonth) return { month: fallbackMonth, day: parseInt(dd[1],10) };
    return null;
  };
  const L = md(parts[0], null);
  const R = L && (parts.length >= 2 ? md(parts[1], L.month) : L);
  if (!L || !R) return { start:'', end:'' };
  let endY = year; if (R.month < L.month) endY = year + 1;
  const iso = (y,mo,d) => `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  if (!yearM) {
    const t = laParts(new Date());
    const daysAgo = (Date.parse(`${t.year}-${t.month}-${t.day}`) - Date.parse(iso(endY, R.month, R.day))) / 86400000;
    if (daysAgo > 60) { year++; endY++; }
  }
  return { start: iso(year, L.month, L.day), end: iso(endY, R.month, R.day) };
}

function parseEmail(text){
  if (looksLikeHtml(text)) text = htmlToText(text);
  const f = extractFields(text);
  const links = valuesOf(f, 'link').map(urlOf).filter(Boolean);
  const ctas  = valuesOf(f, 'cta');
  const sched = parseDateRange((firstOf(f, 'schedule') || {}).value);

  const dualWord = /\bdual\b/i.test(text);
  const soloWord = /\bsolo\b/i.test(text);
  const isDual = dualWord || (!soloWord && links.length >= 2);

  if (isDual) {
    return {
      template: 'dual',
      start: sched.start, end: sched.end,
      headline: (firstOf(f, 'title') || {}).value || '',
      body: blockValue(f, firstOf(f, 'desc')),
      cta1: ctas[0] || '', link1: links[0] || '',
      cta2: ctas[1] || '', link2: links[1] || ''
    };
  }
  return {
    template: 'single',
    start: sched.start, end: sched.end,
    title: (firstOf(f, 'title') || {}).value || '',
    dateline: (firstOf(f, 'dateline') || {}).value || '',
    desc: blockValue(f, firstOf(f, 'desc')),
    cta: ctas[0] || '',
    link: links[0] || ''
  };
}

// ---- Pacific-time helpers ----
function laParts(date){
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date);
  const o = {}; p.forEach(x => { o[x.type] = x.value; }); return o;
}
function laDateMDY(date){ const o = laParts(date); return `${o.month}/${o.day}/${o.year}`; }

// Expose the pure pieces for the jsdom tests (harmless in the extension).
if (typeof window !== 'undefined') {
  window.__rrmPromo = { parseEmail, buildSolo, buildDual, datelineToIso, parseDateRange, dtDigits, esc, attrUrl };
}

// ============================================================================
// Panel UI (only runs when the side-panel DOM is present)
// ============================================================================
function initPanel(){
  const $ = (id) => document.getElementById(id);
  const scopeEl = $('scope'), tabStatus = $('tabStatus'), errMsg = $('errMsg'), fillMsg = $('fillMsg');

  let kind = 'single';      // 'single' | 'dual'
  let canFill = false;
  let rowReady = false;

  // ---- current field values → builder input ----
  function soloVals(){
    return {
      title: $('s_title').value, dateline: $('s_dateline').value, datetime: $('s_datetime').value.trim(),
      desc: $('s_desc').value, cta: $('s_cta').value, link: $('s_link').value,
      img: $('s_img').value, imgW: $('s_imgw').value.trim(), imgH: $('s_imgh').value.trim(),
      name: $('s_name').value.trim(), eyebrow: $('s_eyebrow').value.trim()
    };
  }
  function dualVals(){
    return {
      headline: $('d_headline').value, body: $('d_body').value, eyebrow: $('d_eyebrow').value.trim(),
      cta1: $('d1_cta').value, link1: $('d1_link').value, img1: $('d1_img').value,
      cta2: $('d2_cta').value, link2: $('d2_link').value, img2: $('d2_img').value
    };
  }
  function buildHtml(){ return kind === 'single' ? buildSolo(soloVals()) : buildDual(dualVals()); }

  function labelValue(){
    const v = $('p_label').value.trim();
    if (v) return v;
    const t = (kind === 'single' ? $('s_title').value : $('d_headline').value).trim();
    return t.length > 70 ? t.slice(0, 67).trim() + '…' : t;
  }

  // ---- validation ----
  function rowProblems(){
    const probs = [];
    const need = (id, what) => { if (!String($(id).value || '').trim()) probs.push(`${what} is missing`); };
    const needUrl = (id, what) => {
      const v = String($(id).value || '').trim();
      if (!v) probs.push(`${what} is missing`);
      else if (!/^https?:\/\/\S+$/i.test(v)) probs.push(`${what} must start with https://`);
    };
    const checkDate = (id, name) => {
      const v = $(id).value.trim();
      if (v && !dtDigits(v)) probs.push(`${name} isn't in MM/DD/YYYY hh:mm:ss format`);
    };
    checkDate('f_start', 'Starts'); checkDate('f_end', 'Ends');
    if (kind === 'single') {
      need('s_title', 'Title'); need('s_desc', 'Description'); need('s_cta', 'CTA text');
      needUrl('s_link', 'Link'); needUrl('s_img', 'Image URL');
    } else {
      need('d_headline', 'Headline'); need('d_body', 'Body');
      need('d1_cta', 'Left CTA'); needUrl('d1_link', 'Left link'); needUrl('d1_img', 'Left image URL');
      need('d2_cta', 'Right CTA'); needUrl('d2_link', 'Right link'); needUrl('d2_img', 'Right image URL');
    }
    return probs;
  }

  function refreshOutput(){
    const probs = rowProblems();
    rowReady = probs.length === 0;
    $('htmlOut').textContent = rowReady ? buildHtml() : 'Not ready yet — fix:\n• ' + probs.join('\n• ');
    $('htmlOut').classList.toggle('not-ready', !rowReady);
    $('copyHtml').disabled = !rowReady;
    $('fillBtn').disabled = !canFill || !rowReady;
    ['f_start', 'f_end'].forEach(id => {
      const el = $(id); if (!el) return;
      const v = el.value.trim();
      el.style.borderColor = (!v || dtDigits(v)) ? '' : '#ff7676';
    });
  }

  // ---- active tab detection ----
  function setCanFill(v){ canFill = v; $('fillBtn').disabled = !v || !rowReady; }
  async function refreshTabStatus(){
    let tab;
    try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); }
    catch { tabStatus.textContent = 'Could not read active tab.'; tabStatus.className = 'status-line warn'; return setCanFill(false); }
    let matched = null;
    if (tab && tab.url) {
      try {
        const url = new URL(tab.url);
        for (const s of SITES) { if (s.hostRe.test(url.hostname) && s.pathRe.test(url.pathname)) { matched = { s, url }; break; } }
      } catch {}
    }
    if (matched) {
      tabStatus.textContent = `Ready: ${matched.url.hostname} (Promo editor)`;
      tabStatus.className = 'status-line ok';
      scopeEl.textContent = matched.s.chip;
      setCanFill(true);
    } else {
      tabStatus.textContent = 'Open a Promo in the editor (Add New or Edit) on RRM or SCMM to enable Fill.';
      tabStatus.className = 'status-line warn';
      scopeEl.textContent = '—';
      setCanFill(false);
    }
  }
  if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.onActivated) {
    chrome.tabs.onActivated.addListener(refreshTabStatus);
    chrome.tabs.onUpdated.addListener((id, info) => { if (info.status === 'complete' || info.url) refreshTabStatus(); });
  }

  // ---- wiring ----
  function switchKind(k){
    if (k !== 'single' && k !== 'dual') return;
    kind = k;
    document.querySelectorAll('.tmpl-tab').forEach(tab => tab.classList.toggle('active', tab.dataset.kind === k));
    $('singleFields').classList.toggle('hidden', k !== 'single');
    $('dualFields').classList.toggle('hidden', k !== 'dual');
    $('dualWarn').classList.toggle('hidden', k !== 'dual');
    refreshOutput();
  }

  document.addEventListener('click', (e) => {
    const tab = e.target.closest && e.target.closest('.tmpl-tab');
    if (tab) switchKind(tab.dataset.kind);
  });
  document.addEventListener('input', (e) => { if (e.target.matches('input, textarea')) refreshOutput(); });

  $('parseBtn').addEventListener('click', () => {
    errMsg.textContent = '';
    const text = $('email').value;
    if (!text.trim()) { errMsg.textContent = 'Paste the promo email first.'; return; }
    const p = parseEmail(text);
    switchKind(p.template === 'dual' ? 'dual' : 'single');

    if (p.start) $('f_start').value = isoToMDY(p.start) + ' 00:00:00';
    if (p.end) $('f_end').value = isoToMDY(p.end) + ' 23:59:59';
    const eventYear = p.end ? parseInt(String(p.end).slice(0, 4), 10) : null;

    if (p.template === 'single') {
      $('s_title').value = p.title || '';
      $('s_dateline').value = p.dateline || '';
      $('s_datetime').value = datelineToIso(p.dateline, eventYear) || '';
      $('s_desc').value = p.desc || '';
      $('s_cta').value = p.cta || '';
      $('s_link').value = p.link || '';
    } else {
      $('d_headline').value = p.headline || '';
      $('d_body').value = p.body || '';
      $('d1_cta').value = p.cta1 || ''; $('d1_link').value = p.link1 || '';
      $('d2_cta').value = p.cta2 || ''; $('d2_link').value = p.link2 || '';
    }
    refreshOutput();
    const extra = kind === 'single'
      ? 'confirm the image URL and the &lt;time&gt; value, then Fill.'
      : 'add both image URLs (dual markup is approximate — verify it), then Fill.';
    errMsg.innerHTML = `Parsed — ${extra}`;
  });

  // ---- copy ----
  function wireCopy(btnId, getText){
    const btn = $(btnId); if (!btn) return;
    btn.addEventListener('click', async () => {
      const text = getText();
      try { await navigator.clipboard.writeText(text); }
      catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
      const orig = btn.textContent; btn.textContent = 'Copied ✓'; btn.classList.add('copied');
      setTimeout(() => { btn.textContent = orig; btn.classList.remove('copied'); }, 1200);
    });
  }
  wireCopy('copyHtml', () => buildHtml());

  // ---- fill the Promo post ----
  $('fillBtn').addEventListener('click', async () => {
    if (!canFill || !rowReady) return;
    fillMsg.textContent = '';
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;
    const btn = $('fillBtn'), orig = btn.textContent;
    btn.classList.add('busy'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>Filling…';
    try {
      const res = await chrome.tabs.sendMessage(tab.id, {
        type: 'RRM_PROMO_FILL',
        payload: {
          label: labelValue(),
          html: buildHtml(),
          group: $('p_group').value.trim(),
          start: $('f_start').value.trim(),
          end: $('f_end').value.trim()
        }
      });
      if (res && res.ok) {
        btn.textContent = 'Filled ✓ — review & Publish';
        const notes = (res.notes || []).filter(Boolean);
        fillMsg.innerHTML = notes.length
          ? '<span style="color:#ffb04d">Set by hand:</span> ' + notes.map(esc).join('; ')
          : '';
        fillMsg.style.color = '';
      } else if (res && res.error === 'no-content') {
        btn.textContent = orig; fillMsg.textContent = 'Promo editor not found. Open a Promo (Add New / Edit) in Classic/Code view and retry.';
      } else {
        btn.textContent = orig; fillMsg.textContent = 'Fill failed — see the WP tab console.';
        console.warn('[RRM Promo Helper] Fill response:', res);
      }
    } catch (e) {
      btn.textContent = orig;
      fillMsg.textContent = 'Could not reach the page. Make sure the Promo editor tab is active.';
    } finally {
      setTimeout(() => { btn.classList.remove('busy'); btn.disabled = !canFill || !rowReady; btn.textContent = orig; }, 2600);
    }
  });

  // ---- LA clock ----
  function updateEtClock(){
    const el = $('etNowLabel'); if (!el) return;
    el.textContent = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles',
      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date());
  }

  // ---- init ----
  $('p_group').value = DEFAULT_GROUP;
  $('s_eyebrow').value = DEFAULT_EYEBROW;
  $('d_eyebrow').value = DEFAULT_EYEBROW;
  $('s_img').value = DEFAULT_IMG;
  $('s_imgw').value = DEFAULT_IMG_W;
  $('s_imgh').value = DEFAULT_IMG_H;
  (function(){
    const d = laDateMDY(new Date());
    if (!$('f_start').value) $('f_start').value = `${d} 00:00:00`;
    if (!$('f_end').value)   $('f_end').value   = `${d} 23:59:59`;
  })();
  updateEtClock(); setInterval(updateEtClock, 1000);
  refreshTabStatus();
  refreshOutput();
}

if (typeof document !== 'undefined' && document.getElementById && document.getElementById('parseBtn')) {
  initPanel();
}
