// RRM Marketing Guide Helper — side panel.
// Paste the email → pick site/topic → Fill Post (content + categories + ACF PDF
// URL) and Fill Page (thank-you WPBakery template + slug).

// ============================================================================
// SITES → topics → category paths + primary. Category logic per the team spec:
//   RRM:        {Funeral|Cemetery} > Marketing Guides   (parent is Primary)
//   RRM@home:   {Topic} > Marketing Guides  +  general Marketing Guides (Primary)
//   SCMM:       (old way only) {Topic} > Marketing Guides  +  general Marketing Guides (Primary)
//   Hospice:    Marketing Guides (top-level only)
// Each topic carries `paths` (array of category paths to tick) + `primary`.
// ============================================================================
// RRM's site was rebuilt: Marketing Guides are the `rrm_guide` custom post
// type (`rrmGuide: true`). The topic is an Industries term (rrm_industry, flat
// Funeral / Cemetery), the PDF goes in the "Guide download → PDF address" box,
// and the download page + request form come from the template — so RRM has no
// popup button and no thank-you page to fill.
const SITES = [
  {
    id: 'rrm', name: 'RRM (ringringmarketing.com)',
    host: 'ringringmarketing.com', hostRe: /(^|\.)ringringmarketing\.com$/i,
    rrmGuide: rrmSiteMode('rrm', 'guide') === 'new',
    topics: [
      { id: 'funeral',  name: 'Funeral',  industry: 'Funeral',  aliases: ['funeral home', 'funeral homes', 'deathcare'] },
      { id: 'cemetery', name: 'Cemetery', industry: 'Cemetery', aliases: ['cemeteries'] }
    ]
  },
  {
    id: 'rrmathome', name: 'RRM@home',
    host: 'rrmathome.com', hostRe: /(^|\.)rrmathome\.com$/i,
    topics: [
      // Topic'd guides: check {Topic} (Primary) + the Marketing Guides nested
      // under it. No separate top-level Marketing Guides.
      { id: 'flooring',        name: 'Flooring',         paths: [['Flooring', 'Marketing Guides']],        primary: 'Flooring' },
      { id: 'hvac',            name: 'HVAC',             paths: [['HVAC', 'Marketing Guides']],            primary: 'HVAC' },
      { id: 'windowdoor',      name: 'Window Door',      paths: [['Window Door', 'Marketing Guides']],     primary: 'Window Door',
        aliases: ['window & door', 'window and door', 'windows & doors', 'windows and doors', 'window/door'] },
      { id: 'windowcovering',  name: 'Window Covering',  paths: [['Window Covering', 'Marketing Guides']], primary: 'Window Covering',
        aliases: ['window coverings'] },
      { id: 'general',         name: 'General (Marketing Guides only)', paths: [['Marketing Guides']],     primary: 'Marketing Guides' }
    ]
  },
  // SCMM was rebuilt like RRM (2026-12-15): `industry` is the Industries term
  // on the new editor ('' = tick none — General); paths/primary are the old way.
  {
    id: 'scmm', name: 'SCMM',
    host: 'seniorcaremarketingmax.com', hostRe: /(^|\.)seniorcaremarketingmax\.com$/i,
    rrmGuide: rrmSiteMode('scmm', 'guide') === 'new',
    topics: [
      { id: 'assistedliving', name: 'Assisted Living', industry: 'Assisted Living', paths: [['Assisted Living', 'Marketing Guides']], primary: 'Assisted Living' },
      { id: 'homecare',       name: 'Home Care',       industry: 'Home Care',       paths: [['Home Care', 'Marketing Guides']],       primary: 'Home Care' },
      { id: 'general',        name: 'General (Marketing Guides only)', industry: '', paths: [['Marketing Guides']],     primary: 'Marketing Guides' }
    ]
  },
  {
    id: 'hospice', name: 'Hospice Haven',
    host: 'hospicehavenmarketing.com', hostRe: /(^|\.)hospicehavenmarketing\.com$/i,
    topics: [
      { id: 'general', name: 'Marketing Guides', paths: [['Marketing Guides']], primary: null }
    ]
  }
];

// ============================================================================
// Topic auto-detect — the email usually starts with a niche line ("Cemetery",
// "Home Care", …). Detection is scoped to the selected site (which follows the
// active tab):
//   1. a standalone line equal to a topic name / alias (strongest signal)
//   2. else the title / subheading mentioning exactly one topic
//   3. else leave the dropdown alone and ask the user to check it.
// "General" topics are never auto-picked.
// ============================================================================
function topicTerms(t) {
  return [t.name, ...(t.aliases || [])].map(s => s.toLowerCase());
}

function detectTopic(site, g) {
  const candidates = site.topics.filter(t => t.id !== 'general');
  const norm = (s) => stripStrong(s).replace(/[:\-–—]+\s*$/, '').trim().toLowerCase();
  for (const line of g.lines || []) {
    const l = norm(line);
    if (!l) continue;
    const hit = candidates.find(t => topicTerms(t).includes(l));
    if (hit) return { topic: hit, how: 'email' };
  }
  const hay = `${g.title || ''} ${g.subheading || ''}`.toLowerCase();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hits = candidates.filter(t => topicTerms(t).some(term => new RegExp(`\\b${esc(term)}\\b`).test(hay)));
  if (hits.length === 1) return { topic: hits[0], how: 'title' };
  return null;
}

// Applies the detected topic to the dropdown and records a note for the card.
function applyDetectedTopic() {
  if (!parsed) return;
  const d = detectTopic(selectedSite, parsed);
  parsed.detected = d; // kept so a manual dropdown change can be checked against it
  if (d) {
    selectedTopic = d.topic;
    topicSelect.value = d.topic.id;
  }
  refreshTopicNote();
}

// Card note for the topic: green when the dropdown matches what the email
// says, amber when the user picked a different topic (non-blocking — they may
// know better), amber when nothing could be detected.
function refreshTopicNote() {
  if (!parsed) return;
  const d = parsed.detected;
  const source = d && (d.how === 'email' ? 'email' : 'title');
  if (!d) {
    parsed.topicNote = parsed.userPicked ? null
      : { ok: false, text: 'Couldn\'t tell the topic from the email — check the Topic dropdown.' };
  } else if (selectedTopic && selectedTopic.id === d.topic.id) {
    parsed.topicNote = { ok: true, text: `Topic set to ${d.topic.name} from the ${source}.` };
  } else {
    parsed.topicNote = { ok: false, text: `⚠ The ${source} says ${d.topic.name}, but Topic is set to ${selectedTopic ? selectedTopic.name : '—'}. Double-check before filling.` };
  }
}

// Warns when the email's "Site:" line names a different site than the one
// selected (the selected site follows the active tab).
function siteMismatchNote() {
  if (!parsed || !parsed.siteUrl) return '';
  let host = '';
  try { host = new URL(parsed.siteUrl).hostname; } catch { return ''; }
  if (selectedSite.hostRe.test(host)) return '';
  return `This email is for ${host.replace(/^www\./, '')}, but the selected site is ${selectedSite.host}.`;
}

// Post popup button — label comes from the email's "CTA Button:" line.
const DEFAULT_CTA = 'Download Guide Now';
function buildPostButton(cta) {
  return `<div class="cstm-btn-wrap"><a class="popmake-2273 cstm-btn-popup">${escapeHtmlForTag(cta || DEFAULT_CTA)}</a></div>`;
}

// Link label: "Link:", "AWS Link:", "PDF Link:", "Download Link:" etc.
const LINK_LABEL = '(?:[a-z0-9]+\\s+){0,3}link';
// Title label: "Title:", "Lead Magnet Title:", "Guide Title:", "Post Title:" etc.
// Up to 3 words may precede "title". A plain "Title:" is preferred when present.
const TITLE_LABEL = '(?:[a-z0-9]+\\s+){0,3}title';

// Thank-you PAGE template.
//   {TITLE}          = post title, placed inside the <h3>
//   {GUIDE_URL_RAW}  = the guide URL as-is, for the image's clickable link=
//   {GUIDE_URL_ENC}  = encodeURIComponent(url), for the vc_btn link=
//   {IMAGE_ID}       = book-cover Media Library ID from the side panel's
//                      Image ID field; blank → DEFAULT_IMAGE_ID placeholder.
// content_placement="middle"
// sets the inner row's Content Position to Middle. The </p> … <p> wrapping
// around the <h3> matches how WPBakery stores the text block.
const PAGE_TEMPLATE = `[vc_row el_id="bodyPaddingTop" css=".vc_custom_1668798838512{margin-top: -50px !important;padding-top: 100px !important;}"][vc_column css=".vc_custom_1668798718225{padding-top: 0px !important;}"][vc_custom_heading text="HERE'S YOUR REQUESTED GUIDE" font_container="tag:h1|text_align:center|color:%23004e92" google_fonts="font_family:Exo%3A100%2C100italic%2C200%2C200italic%2C300%2C300italic%2Cregular%2Citalic%2C500%2C500italic%2C600%2C600italic%2C700%2C700italic%2C800%2C800italic%2C900%2C900italic|font_style:900%20bold%20regular%3A900%3Anormal" css=".vc_custom_1644601659694{margin-bottom: 35px !important;}"][vc_row_inner content_placement="middle" el_class="cstm-flex-middle-align" el_id="rrmBullseyeMethodFlex"][vc_column_inner width="1/2"][vc_single_image image="{IMAGE_ID}" img_size="large" alignment="center" onclick="custom_link" img_link_target="_blank" css=".vc_custom_1783357865272{margin-bottom: 0px !important;}" el_class="bookshadow" link="{GUIDE_URL_RAW}"][/vc_column_inner][vc_column_inner width="1/2" css=".vc_custom_1668798801948{padding-top: 30px !important;}"][vc_column_text]</p>

<h3 style="color: #004e92;"><em><strong>{TITLE}</strong></em></h3>

<p>[/vc_column_text][vc_btn title="Download Now" link="url:{GUIDE_URL_ENC}|target:_blank" el_class="cstm-btn-gradient"][/vc_column_inner][/vc_row_inner][/vc_column][/vc_row]`;

const DEFAULT_IMAGE_ID = '14056';
function resolveImageId(v) {
  const id = String(v || '').replace(/\D/g, '');
  return id || DEFAULT_IMAGE_ID;
}

const MONTH_NAMES = {
  january:1, february:2, march:3, april:4, may:5, june:6, july:7, august:8,
  september:9, october:10, november:11, december:12,
  jan:1, feb:2, mar:3, apr:4, jun:6, jul:7, aug:8, sep:9, sept:9, oct:10, nov:11, dec:12
};

// ============================================================================
// State + DOM
// ============================================================================
let parsed = null;      // { title, subheading, blocks, pdfUrl, cta, dateStr }
let selectedSite = SITES[0];
let selectedTopic = SITES[0].topics[0];
let canFill = false;
let imageIdValue = '';  // thank-you page book-cover image ID (blank = default)

const scopeEl    = document.getElementById('scope');
const siteSelect = document.getElementById('siteSelect');
const topicSelect= document.getElementById('topicSelect');
const tabStatus  = document.getElementById('tabStatus');
const bulk       = document.getElementById('bulk');
const extractBtn = document.getElementById('extractBtn');
const errMsg     = document.getElementById('errMsg');
const results    = document.getElementById('results');

// ---- Dropdowns ----
for (const s of SITES) {
  const opt = document.createElement('option');
  opt.value = s.id; opt.textContent = s.name;
  siteSelect.appendChild(opt);
}
siteSelect.value = selectedSite.id;
populateTopics();

function populateTopics() {
  topicSelect.innerHTML = '';
  for (const t of selectedSite.topics) {
    const opt = document.createElement('option');
    opt.value = t.id; opt.textContent = t.name;
    topicSelect.appendChild(opt);
  }
  selectedTopic = selectedSite.topics[0] || null;
  topicSelect.value = selectedTopic ? selectedTopic.id : '';
  scopeEl.textContent = selectedSite.name.replace(/\s*\(.*\)$/, '');
}
siteSelect.addEventListener('change', () => {
  selectedSite = SITES.find(s => s.id === siteSelect.value) || SITES[0];
  populateTopics();
  applyDetectedTopic();
  refreshTabStatus();
  renderCard();
});
topicSelect.addEventListener('change', () => {
  selectedTopic = selectedSite.topics.find(t => t.id === topicSelect.value) || null;
  if (parsed) parsed.userPicked = true;
  refreshTopicNote(); // warns if the pick differs from what the email says
  renderCard();
});

// ---- Active tab status ----
async function refreshTabStatus() {
  let tab;
  try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); }
  catch { tabStatus.textContent = 'Could not read active tab.'; tabStatus.className = 'status-line warn'; canFill = false; return refreshFillButtons(); }

  // Auto-switch site to match the active tab.
  if (tab && tab.url) {
    try {
      const url = new URL(tab.url);
      const match = SITES.find(s => s.hostRe.test(url.hostname));
      if (match && match.id !== selectedSite.id) {
        selectedSite = match; siteSelect.value = match.id; populateTopics(); applyDetectedTopic(); renderCard();
      }
    } catch {}
  }

  if (!tab || !tab.url) {
    tabStatus.textContent = 'No active tab.'; tabStatus.className = 'status-line warn'; canFill = false;
  } else {
    let url; try { url = new URL(tab.url); } catch { url = null; }
    const pathOk = url && /\/wp-admin\/post(-new)?\.php/.test(url.pathname);
    const hostOk = url && selectedSite.hostRe.test(url.hostname);
    if (hostOk && pathOk) {
      tabStatus.textContent = `Ready: ${url.hostname}${url.pathname}`;
      tabStatus.className = 'status-line ok'; canFill = true;
    } else {
      tabStatus.textContent = selectedSite.rrmGuide
        ? `Open Marketing Guides → Add Marketing Guide on ${selectedSite.host} to enable Fill.`
        : `Open a New Post / New Page on ${selectedSite.host} to enable Fill.`;
      tabStatus.className = 'status-line warn'; canFill = false;
    }
  }
  refreshFillButtons();
}
chrome.tabs.onActivated.addListener(refreshTabStatus);
chrome.tabs.onUpdated.addListener((id, info) => { if (info.status === 'complete' || info.url) refreshTabStatus(); });
refreshTabStatus();

function refreshFillButtons() {
  results.querySelectorAll('.fill-btn').forEach(btn => {
    if (btn.classList.contains('busy')) return;
    // The cover button also needs a PDF link in the extracted email.
    const needsPdf = btn.id === 'coverBtn';
    const enabled = canFill && (!needsPdf || (parsed && parsed.pdfUrl));
    btn.disabled = !enabled;
    btn.title = enabled ? '' :
      (needsPdf && !(parsed && parsed.pdfUrl) ? 'No PDF link found in the email'
        : `Open a New Post / Page on ${selectedSite.host} first`);
  });
}

// ============================================================================
// HTML paste cleanup (Outlook rich-text) — mirrors the Training helper.
// ============================================================================
function stripStrong(s) { return String(s).replace(/<\/?(strong|b)\b[^>]*>/gi, ''); }
function looksLikeHtml(t) { return /<(div|p|b|strong|li|ul|ol|br|span|a)\b[^>]*>/i.test(t); }

function normalizeHtmlToText(html) {
  let text = html;
  text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `• ${inner.replace(/<[^>]+>/g, '').trim()}\n`);
  text = text.replace(/<\/?(ul|ol)[^>]*>/gi, '\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(div|p|h[1-6])\s*>/gi, '\n\n');
  text = text.replace(/<\s*b\b[^>]*>/gi, '<strong>').replace(/<\s*\/\s*b\s*>/gi, '</strong>');
  // Anchors: keep the VISIBLE text only, drop the href. The download link is
  // pasted with the URL as its visible text, so it survives. But when the
  // Title / Subheading / Body text is itself hyperlinked to the download URL
  // (as Outlook often does), we must NOT append the href — otherwise the URL
  // bleeds into every field. Fall back to href only when there's no text.
  text = text.replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
    const t = inner.replace(/<[^>]+>/g, '').trim();
    return t ? t : href;
  });
  text = text.replace(/<(?!\/?strong\b)[^>]*>/gi, '');
  text = text
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&hellip;/g, '…');
  text = text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/^[ \t]+|[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
  // Strip <strong> from known label lines so /^label:/ matches.
  text = text.split('\n').map(line => {
    const s = stripStrong(line);
    if (/^((?:[a-z0-9]+\s+){0,3}(?:link|title)|subheading|sub heading|short description|body|cta button)\s*:/i.test(s.trim())) return s;
    return line;
  }).join('\n');
  return text.trim();
}

// ============================================================================
// Parser — one guide per email; niche comes from the dropdown.
// ============================================================================
function parseGuide(text) {
  if (looksLikeHtml(text)) text = normalizeHtmlToText(text);
  const lines = text.split(/\r?\n/);
  const clean = (l) => stripStrong(l).trim();
  const idxOf = (re) => lines.findIndex(l => re.test(clean(l)));

  const linkIdx  = idxOf(new RegExp(`^${LINK_LABEL}\\s*:`, 'i'));
  // Prefer a plain "Title:" line; otherwise accept "Lead Magnet Title:" etc.
  let titleIdx = idxOf(/^title\s*:/i);
  if (titleIdx < 0) titleIdx = idxOf(new RegExp(`^${TITLE_LABEL}\\s*:`, 'i'));
  const subIdx   = idxOf(/^(subheading|sub heading|short description)\s*:/i);
  const bodyIdx  = idxOf(/^body\s*:/i);
  const ctaIdx   = idxOf(/^cta button\s*:/i);

  const getInline = (idx, re) => {
    if (idx < 0) return '';
    const m = clean(lines[idx]).match(re);
    return m && m[1] ? m[1].trim() : '';
  };

  let pdfUrl = getInline(linkIdx, new RegExp(`^${LINK_LABEL}\\s*:\\s*(.+)$`, 'i'));
  // If the URL wasn't on the label line, grab the next non-blank line.
  if (linkIdx >= 0 && !pdfUrl) {
    for (let i = linkIdx + 1; i < lines.length; i++) { if (lines[i].trim()) { pdfUrl = clean(lines[i]); break; } }
  }
  // Extract just the URL token if there's extra text around it.
  const urlMatch = pdfUrl.match(/https?:\/\/\S+/);
  if (urlMatch) pdfUrl = urlMatch[0];
  // "Site: https://www.ringringmarketing.com/" — which site the email is for.
  const siteIdx = idxOf(/^site\s*:/i);
  const siteMatch = siteIdx >= 0 ? clean(lines[siteIdx]).match(/https?:\/\/\S+/) : null;
  const siteUrl = siteMatch ? siteMatch[0] : '';

  // No link label at all — fall back to the first URL anywhere in the email
  // (skipping the "Site:" line's homepage URL).
  if (linkIdx < 0) {
    const anyUrl = lines.filter((_, i) => i !== siteIdx).join('\n').match(/https?:\/\/\S+/);
    if (anyUrl) pdfUrl = anyUrl[0];
  }

  const title = getInline(titleIdx, new RegExp(`^${TITLE_LABEL}\\s*:\\s*(.+)$`, 'i'));
  let subheading = getInline(subIdx, /^(?:subheading|sub heading|short description)\s*:\s*(.+)$/i);
  if (subIdx >= 0 && !subheading) {
    for (let i = subIdx + 1; i < lines.length; i++) { if (lines[i].trim()) { subheading = clean(lines[i]); break; } }
  }
  const cta = getInline(ctaIdx, /^cta button\s*:\s*(.+)$/i);

  if (!title) return null;

  // Body: from the Body label (inline part + following lines) up to CTA / end.
  let bodyLines = [];
  if (bodyIdx >= 0) {
    const inline = clean(lines[bodyIdx]).match(/^body\s*:\s*(.+)$/i);
    if (inline && inline[1].trim()) bodyLines.push(inline[1].trim());
    const stop = ctaIdx > bodyIdx ? ctaIdx : lines.length;
    for (let i = bodyIdx + 1; i < stop; i++) bodyLines.push(lines[i]);
  }
  const blocks = parseBodyBlocks(bodyLines);

  // Header lines (everything before Body:) — where the niche line lives.
  const headerLines = bodyIdx >= 0 ? lines.slice(0, bodyIdx) : lines;

  return { title, subheading, blocks, pdfUrl, cta, siteUrl, lines: headerLines, dateStr: '' };
}

function parseBodyBlocks(lines) {
  const blocks = [];
  let current = null;
  const isBullet = (s) => /^[•·●*\-]\s+/.test(s) || /^\d+\.\s+/.test(s);
  const stripBullet = (s) => s.replace(/^[•·●*\-]\s+/, '').replace(/^\d+\.\s+/, '').trim();
  const cleanText = (s) => s.replace(/<\/?strong[^>]*>/gi, '').trim();
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) { if (current) { blocks.push(current); current = null; } continue; }
    if (isBullet(trimmed)) {
      const item = cleanText(stripBullet(trimmed));
      if (current && current.type === 'ul') current.items.push(item);
      else { if (current) blocks.push(current); current = { type: 'ul', items: [item] }; }
    } else {
      const t = cleanText(trimmed);
      if (!t) continue;
      if (current && current.type === 'p') current.items.push(t);
      else { if (current) blocks.push(current); current = { type: 'p', items: [t] }; }
    }
  }
  if (current) blocks.push(current);
  return blocks;
}

// ============================================================================
// Render post content — <strong>subheading</strong> + body + fixed button
// ============================================================================
function escapeHtmlForTag(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function renderPostContent(g) {
  const parts = [];
  if (g.subheading) parts.push(`<strong>${escapeHtmlForTag(g.subheading)}</strong>`);
  for (const b of g.blocks) {
    if (b.type === 'p') parts.push(b.items.join('\n'));
    else if (b.type === 'ul') parts.push(`<ul>\n${b.items.map(it => `\t<li>${escapeHtmlForTag(it)}</li>`).join('\n')}\n</ul>`);
  }
  parts.push(buildPostButton(g.cta));
  return parts.join('\n\n');
}

// RRM Marketing Guides body (rrm_guide post type). Matches the published RRM
// guides: explicit <p> per line (bold subheading in its own <p>), bullets as
// <ul>, and NO button — the post template shows the request form.
function renderPostContentRrm(g) {
  const parts = [];
  if (g.subheading) parts.push(`<p><strong>${escapeHtmlForTag(g.subheading)}</strong></p>`);
  for (const b of g.blocks) {
    if (b.type === 'p') {
      for (const line of b.items) parts.push(`<p>${escapeHtmlForTag(line)}</p>`);
    } else if (b.type === 'ul') {
      parts.push(`<ul>\n${b.items.map(it => `\t<li>${escapeHtmlForTag(it)}</li>`).join('\n')}\n</ul>`);
    }
  }
  return parts.join('\n');
}

function postContentFor(g) {
  return selectedSite.rrmGuide ? renderPostContentRrm(g) : renderPostContent(g);
}

// ============================================================================
// Page content — thank-you template with title + encoded guide URL
// ============================================================================
function buildPageContent(title, pdfUrl, imageId) {
  const raw = pdfUrl || '';
  const enc = pdfUrl ? encodeURIComponent(pdfUrl) : '';
  return PAGE_TEMPLATE
    .replace('{TITLE}', escapeHtmlForTag(title || ''))
    .replace('{GUIDE_URL_RAW}', raw)
    .replace('{GUIDE_URL_ENC}', enc)
    .replace('{IMAGE_ID}', resolveImageId(imageId));
}

// Thank-you page title = post title + " - Thank You".
function pageTitleFor(title) { return `${title} - Thank You`; }

// WP-style slug from the title (matches sanitize_title closely enough).
function sanitizeTitleToSlug(title) {
  return String(title).toLowerCase()
    .replace(/[’'"]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

// ============================================================================
// Card rendering
// ============================================================================
function copyBtn(v) { return `<button class="copy-btn" data-copy="${escapeHtml(v)}">Copy</button>`; }
function fieldRow(label, value, copyValue) {
  return `<div class="field"><div class="head"><span class="label">${escapeHtml(label)}</span>${copyValue !== undefined ? copyBtn(copyValue) : ''}</div><div class="value">${value}</div></div>`;
}
function contentPreview(label, html) {
  return `<div class="content-block"><div class="head"><span>${escapeHtml(label)}</span>${copyBtn(html)}</div><pre>${escapeHtml(html)}</pre></div>`;
}
function attachCopyHandlers(root) {
  root.querySelectorAll('button[data-copy]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const text = btn.getAttribute('data-copy');
      try { await navigator.clipboard.writeText(text); }
      catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); }
      const o = btn.textContent; btn.textContent = 'Copied ✓'; btn.classList.add('copied');
      setTimeout(() => { btn.textContent = o; btn.classList.remove('copied'); }, 1200);
    });
  });
}

function renderCard() {
  results.innerHTML = '';
  if (!parsed) { results.innerHTML = '<div class="empty">Paste an email and click Extract.</div>'; return; }
  const rrm = !!selectedSite.rrmGuide;
  const postHtml = postContentFor(parsed);
  const slug = sanitizeTitleToSlug(parsed.title) + '-thank-you';
  const pageHtml = buildPageContent(parsed.title, parsed.pdfUrl, imageIdValue);
  const catLabel = rrm ? '' :
    (selectedTopic ? selectedTopic.paths.map(p => p.join(' → ')).join('  +  ') : 'Marketing Guides') +
    (selectedTopic && selectedTopic.primary ? `  ·  Primary: ${selectedTopic.primary}` : '');

  // RRM: Industries term + PDF address box; the download page is automatic, so
  // no button / thank-you page / page image ID.
  const siteRows = rrm
    ? fieldRow('Industry', escapeHtml(selectedTopic ? (selectedTopic.industry || '— (left blank)') : '—'))
    : `${fieldRow('Button', escapeHtml(parsed.cta || `${DEFAULT_CTA} (default)`), parsed.cta || DEFAULT_CTA)}
       ${fieldRow('Category', escapeHtml(catLabel))}
       ${fieldRow('Page title', escapeHtml(pageTitleFor(parsed.title)), pageTitleFor(parsed.title))}
       ${fieldRow('Page slug', escapeHtml(slug), slug)}`;

  const div = document.createElement('div');
  div.className = 'card';
  div.innerHTML = `
    <div class="title">${escapeHtml(parsed.title)}</div>
    <div class="meta">${escapeHtml(selectedSite.name)} · ${escapeHtml(selectedTopic ? selectedTopic.name : '')}</div>
    ${parsed.topicNote ? `<div class="note ${parsed.topicNote.ok ? 'note-ok' : 'note-warn'}">${escapeHtml(parsed.topicNote.text)}</div>` : ''}
    ${siteMismatchNote() ? `<div class="note note-warn">⚠ ${escapeHtml(siteMismatchNote())}</div>` : ''}

    ${fieldRow('Title', escapeHtml(parsed.title), parsed.title)}
    ${fieldRow('Subheading', escapeHtml(parsed.subheading || '—'), parsed.subheading || '')}
    ${fieldRow(rrm ? 'PDF Link (Guide download)' : 'PDF Link', escapeHtml(parsed.pdfUrl || '—'), parsed.pdfUrl || '')}
    ${siteRows}

    ${contentPreview('Post Content (HTML)', postHtml)}
    ${rrm ? '' : `<div id="pagePreview">${contentPreview('Page Content (WPBakery)', pageHtml)}</div>`}

    ${parsed.topicNote && !parsed.topicNote.ok && parsed.detected ? `<div class="note note-warn">${escapeHtml(parsed.topicNote.text)}</div>` : ''}
    ${rrmAddNewLinksHtml(selectedSite.id, 'guide')}
    <button class="fill-btn fill-post-btn" data-mode="post" ${canFill ? '' : `disabled title="Open ${rrm ? 'Marketing Guides → Add Marketing Guide' : 'a New Post'} on ${selectedSite.host} first"`}>Fill This Post</button>
    <button class="fill-btn cover-btn" id="coverBtn" ${(canFill && parsed.pdfUrl) ? '' : `disabled title="${parsed.pdfUrl ? `Open the ${rrm ? 'Add Marketing Guide' : 'New Post / Page'} editor on ${selectedSite.host} first` : 'No PDF link found in the email'}"`}>Get Cover → Upload + Set Featured</button>
    <div class="cover-preview" id="coverPreview"></div>
    ${rrm ? '' : `
    <div class="image-id-row">
      <label for="imageIdInput">Page image ID</label>
      <input id="imageIdInput" type="text" inputmode="numeric" placeholder="${DEFAULT_IMAGE_ID} (default)" value="${escapeHtml(imageIdValue)}">
    </div>
    <div class="hint" id="imageIdHint"></div>
    <button class="fill-btn fill-page-btn" data-mode="page" ${canFill ? '' : `disabled title="Open a New Page on ${selectedSite.host} first"`}>Fill This Page</button>`}
  `;
  div.querySelectorAll('.fill-btn').forEach(btn => btn.addEventListener('click', (e) => fillActiveTab(e.target)));
  attachCopyHandlers(div);
  rrmAttachAddNewLinks(div, 'guide');
  results.appendChild(div);

  // Image ID edits refresh just the page preview so the input keeps focus.
  const imgInput = div.querySelector('#imageIdInput');
  const imgHint = div.querySelector('#imageIdHint');
  const preview = div.querySelector('#pagePreview');
  const updateImageHint = () => {
    if (!imgHint) return;
    const typed = imageIdValue.replace(/\D/g, '');
    imgHint.textContent = typed
      ? `Using image ID ${typed}` + (typed !== imageIdValue.trim() ? ' (non-digits ignored)' : '')
      : `Blank — uses default ${DEFAULT_IMAGE_ID}; swap the image in WPBakery after filling.`;
  };
  updateImageHint();
  const refreshPagePreview = () => {
    if (!preview) return;
    preview.innerHTML = contentPreview('Page Content (WPBakery)', buildPageContent(parsed.title, parsed.pdfUrl, imageIdValue));
    attachCopyHandlers(preview);
  };
  if (imgInput) imgInput.addEventListener('input', () => {
    imageIdValue = imgInput.value;
    updateImageHint();
    refreshPagePreview();
  });

  // ---- Get Cover Image button ----
  const coverBtn = div.querySelector('#coverBtn');
  const coverPreview = div.querySelector('#coverPreview');
  coverHooks = {
    previewEl: coverPreview,
    onUploaded: (att) => {
      imageIdValue = String(att.id);
      if (imgInput) imgInput.value = imageIdValue;
      updateImageHint();
      refreshPagePreview();
    }
  };
  if (coverBtn) {
    coverBtn.addEventListener('click', () => getCoverImage({ btn: coverBtn, ...coverHooks }));
  }
}

// ============================================================================
// Fill dispatch
// ============================================================================
async function fillActiveTab(btn) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || !parsed) return;
  const mode = btn.dataset.mode;
  const slug = sanitizeTitleToSlug(parsed.title) + '-thank-you';

  let type, payload;
  if (mode === 'page') {
    type = 'RRM_GUIDE_FILL_PAGE';
    payload = {
      title: pageTitleFor(parsed.title),
      content: buildPageContent(parsed.title, parsed.pdfUrl, imageIdValue),
      author: 'Welton Hong',
      publishDate: null,      // pages don't need the scheduled date
      slug
    };
  } else if (selectedSite.rrmGuide) {
    // RRM Marketing Guides post type: Industries term + Guide download PDF.
    type = 'RRM_GUIDE_FILL_POST';
    payload = {
      rrmGuide: true,
      title: parsed.title,
      content: renderPostContentRrm(parsed),
      pdfUrl: parsed.pdfUrl,
      author: 'Welton Hong',
      industry: selectedTopic ? selectedTopic.industry : '',
      publishDate: null
    };
  } else {
    type = 'RRM_GUIDE_FILL_POST';
    payload = {
      title: parsed.title,
      content: renderPostContent(parsed),
      pdfUrl: parsed.pdfUrl,
      author: 'Welton Hong',
      categoryPaths: selectedTopic ? selectedTopic.paths : [['Marketing Guides']],
      primaryCategory: selectedTopic ? selectedTopic.primary : null,
      publishDate: null       // guides publish immediately unless you set a date
    };
  }
  // Fill This Post also sets the PDF cover as the Picture (after the fields).
  if (mode !== 'page') payload.hasPicture = !!parsed.pdfUrl;

  const o = btn.textContent;
  btn.classList.add('busy'); btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Filling…';
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type, payload });
    const filled = res && res.ok && !(res.status && res.status.error);
    if (filled && payload.hasPicture) {
      const setLabel = (t) => { btn.innerHTML = `<span class="spinner"></span>${escapeHtml(t)}`; };
      const pr = await runCover(tab, { ...coverHooks, setLabel, skipIfSet: true });
      try { await chrome.tabs.sendMessage(tab.id, { type: 'RRM_GUIDE_PICTURE_RESULT', payload: pr }); } catch {}
    }
    if (filled) {
      btn.textContent = 'Filled ✓';
      setTimeout(() => { btn.textContent = o; btn.classList.remove('busy'); refreshFillButtons(); }, 2200);
    } else {
      btn.textContent = 'Failed — see WP tab';
      console.warn('[RRM Guide Helper] Fill response:', res);
      setTimeout(() => { btn.textContent = o; btn.classList.remove('busy'); refreshFillButtons(); }, 3500);
    }
  } catch (e) {
    btn.classList.remove('busy'); btn.textContent = o; refreshFillButtons();
    alert(`Could not reach the WordPress ${mode}. Make sure the active tab is the ${mode === 'page' ? 'New Page' : selectedSite.rrmGuide ? 'Marketing Guides → Add Marketing Guide' : 'New Post'} screen on ${selectedSite.host} (reload that tab if the helper was just updated).`);
  }
}

// ============================================================================
// Cover image — fetch PDF → render page 1 to JPEG → upload to Media Library →
// set it as the post featured image (and feed the page book-cover image ID).
// ============================================================================
const COVER_WIDTH = 1200;      // rendered cover width in px
const COVER_QUALITY = 0.85;    // JPEG quality

// Card hooks for the cover (preview box + page image ID update), set by
// renderCard so Fill This Post can run the cover step too.
let coverHooks = { previewEl: null, onUploaded: null };

// Core cover step. skipIfSet: leave an existing featured image alone (used by
// Fill This Post on every site, and by the Get Cover button on RRM, where the
// cover is only the post's Picture). Returns { status: 'done'|'skipped'|'failed', detail }.
async function runCover(tab, { previewEl, onUploaded, setLabel = () => {}, skipIfSet }) {
  try {
    if (skipIfSet) {
      const [probe] = await chrome.scripting.executeScript({
        target: { tabId: tab.id }, world: 'MAIN',
        func: () => {
          const tid = document.getElementById('_thumbnail_id');
          const v = tid ? parseInt(tid.value, 10) : NaN;
          return Number.isFinite(v) && v > 0 ? v : 0;
        }
      });
      const existing = probe && probe.result;
      if (existing) {
        if (previewEl) {
          previewEl.innerHTML = `<div class="cap">This guide already has a Picture (image ID <strong>${existing}</strong>) — left as is. Remove it in WordPress first to replace it.</div>`;
          previewEl.classList.add('show');
        }
        return { status: 'skipped', detail: 'post already has a picture — left as is' };
      }
    }

    setLabel('Downloading PDF…');
    const bytes = await fetchPdfBytes(parsed.pdfUrl);

    setLabel('Rendering cover…');
    const jpegDataUrl = await renderFirstPageJpeg(bytes, COVER_WIDTH, COVER_QUALITY);

    // Show the cover preview so they can eyeball it.
    if (previewEl) {
      previewEl.innerHTML = `<img src="${jpegDataUrl}" alt="PDF cover preview"><div class="cap">Uploading…</div>`;
      previewEl.classList.add('show');
    }

    setLabel('Uploading cover…');
    const filename = sanitizeTitleToSlug(parsed.title) + '-cover.jpg';
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: rrmUploadCoverAndSetFeatured,
      args: [jpegDataUrl, filename, true]
    });
    const r = frame && frame.result;
    if (!r || !r.ok) throw new Error((r && r.error) || 'Upload failed (no response from the WP tab).');

    if (onUploaded) onUploaded({ id: r.id, url: r.url });
    if (previewEl) {
      const feat = r.featuredSet ? 'featured image set' : 'uploaded (set featured manually)';
      previewEl.querySelector('.cap').innerHTML =
        `Image ID <strong>${r.id}</strong> — ${feat}.${r.url ? ` <a href="${escapeHtml(r.url)}" target="_blank" style="color:#38bdf8">view</a>` : ''}`;
    }
    return r.featuredSet
      ? { status: 'done', detail: `cover uploaded #${r.id}` }
      : { status: 'failed', detail: `uploaded #${r.id} — set it as the Picture by hand` };
  } catch (e) {
    console.error('[RRM Guide Helper] Cover image failed:', e);
    if (previewEl && previewEl.querySelector('.cap')) previewEl.querySelector('.cap').textContent = `Cover failed: ${e.message}`;
    return { status: 'failed', detail: e.message };
  }
}

// "Get Cover → Upload + Set Featured" button — manual run / retry.
async function getCoverImage({ btn, previewEl, onUploaded }) {
  if (!parsed || !parsed.pdfUrl) { alert('No PDF link found in the email. Extract an email with a Link first.'); return; }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || !canFill) {
    alert(`Open the New Post (or New Page) editor on ${selectedSite.host} first — the cover uploads to that site and sets its featured image.`);
    return;
  }

  const orig = btn.textContent;
  const setLabel = (t) => { btn.textContent = t; };
  btn.disabled = true; btn.classList.add('busy');
  try {
    const r = await runCover(tab, { previewEl, onUploaded, setLabel, skipIfSet: !!selectedSite.rrmGuide });
    if (r.status === 'failed') {
      alert(`Cover image failed:\n${r.detail}\n\nTip: make sure you're logged into ${selectedSite.host} and on the New Post / Page editor.`);
      setLabel(orig);
      return;
    }
    const done = r.status === 'skipped' ? 'Already has a picture' : 'Cover set ✓';
    setLabel(done);
    setTimeout(() => { if (btn.textContent === done) setLabel(orig); }, 3500);
  } finally {
    btn.disabled = false; btn.classList.remove('busy');
  }
}

// Fetch the PDF. The S3 bucket sends no CORS headers, but the extension's
// host_permissions for the bucket let this fetch through from the panel.
async function fetchPdfBytes(url) {
  let resp;
  try { resp = await fetch(url); }
  catch (e) { throw new Error(`Could not reach the PDF. The bucket host may be outside the extension's permissions (${new URL(url).host}).`); }
  if (!resp.ok) throw new Error(`PDF download failed (HTTP ${resp.status}).`);
  const buf = await resp.arrayBuffer();
  if (!buf || buf.byteLength < 5) throw new Error('Downloaded file was empty.');
  // Sanity: must start with %PDF
  const head = new Uint8Array(buf.slice(0, 5));
  if (!(head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46)) {
    throw new Error('That link is not a PDF (no %PDF header).');
  }
  return buf;
}

// Render page 1 to a JPEG data URL using the bundled PDF.js.
async function renderFirstPageJpeg(arrayBuffer, targetWidth, quality) {
  if (typeof pdfjsLib === 'undefined') throw new Error('PDF library (pdf.min.js) did not load.');
  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('tools/guide/pdf.worker.min.js');
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  try {
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(targetWidth / base.width, 3);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    // White background so transparent PDFs don't render black under JPEG.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    try { pdf.destroy(); } catch {}
  }
}

// Runs in the WordPress tab's MAIN world (page context): reads WP's own media
// upload nonce, uploads the JPEG to the Media Library via async-upload.php
// (same login cookie, no credentials needed), then sets it as featured image.
// Must be fully self-contained — no outer references — because it is serialized.
async function rrmUploadCoverAndSetFeatured(jpegDataUrl, filename, alsoSetFeatured) {
  try {
    const s = window._wpPluploadSettings;
    if (!s || !s.defaults || !s.defaults.multipart_params) {
      return { ok: false, error: 'WP media uploader not initialized on this page (open a New Post / Page editor).' };
    }
    const uploadUrl = s.defaults.url || window.ajaxurl;
    const params = Object.assign({}, s.defaults.multipart_params);
    if (!params.action) params.action = 'upload-attachment';

    const blob = await (await fetch(jpegDataUrl)).blob();
    const doUpload = () => {
      const fd = new FormData();
      for (const k in params) fd.append(k, params[k]);
      fd.append('name', filename);
      fd.append('async-upload', blob, filename);
      return fetch(uploadUrl, { method: 'POST', body: fd, credentials: 'same-origin' });
    };

    // Retry on rate-limit / temporary-unavailable (Wordfence, host WAF) —
    // same as the Video helper. Honor Retry-After, else back off 3s, 6s, 9s.
    let resp;
    for (let attempt = 1; attempt <= 4; attempt++) {
      resp = await doUpload();
      if (resp.status !== 429 && resp.status !== 503) break;
      if (attempt === 4) break;
      let waitMs = 3000 * attempt;
      const ra = parseInt(resp.headers.get('retry-after'), 10);
      if (Number.isFinite(ra)) waitMs = Math.min(Math.max(ra, 1) * 1000, 20000);
      await new Promise(r => setTimeout(r, waitMs));
    }
    const text = await resp.text();
    let json;
    try { json = JSON.parse(text); }
    catch (e) {
      if (resp.status === 429 || resp.status === 503) {
        return { ok: false, error: `The site is rate-limiting uploads (HTTP ${resp.status}) — wait a minute, then click Get Cover again.` };
      }
      return { ok: false, error: `Upload returned non-JSON (HTTP ${resp.status}) — are you still logged in?` };
    }
    if (!json || !json.success || !json.data || !json.data.id) {
      const msg = json && json.data && (json.data.message || json.data) ? (json.data.message || JSON.stringify(json.data)) : 'unknown error';
      return { ok: false, error: `Media upload rejected: ${msg}` };
    }
    const id = json.data.id;
    const url = json.data.url || (json.data.attachment && json.data.attachment.url) || '';

    let featuredSet = false;
    if (alsoSetFeatured) {
      // Preferred: WP's own helper sets the hidden input AND refreshes the box.
      if (window.wp && wp.media && wp.media.featuredImage && typeof wp.media.featuredImage.set === 'function') {
        try { wp.media.featuredImage.set(id); featuredSet = true; } catch (e) {}
      }
      if (!featuredSet) {
        const tid = document.getElementById('_thumbnail_id');
        if (tid) { tid.value = String(id); featuredSet = true; }
      }
    }
    return { ok: true, id, url, featuredSet };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

// ============================================================================
// Rich-text paste + Extract
// ============================================================================
bulk.addEventListener('paste', (e) => {
  const cd = e.clipboardData; if (!cd) return;
  const html = cd.getData('text/html');
  if (!html || !html.trim()) return;
  e.preventDefault();
  const normalized = normalizeHtmlToText(html);
  const start = bulk.selectionStart, end = bulk.selectionEnd;
  bulk.value = bulk.value.slice(0, start) + normalized + bulk.value.slice(end);
  const cur = start + normalized.length;
  bulk.selectionStart = bulk.selectionEnd = cur;
});

extractBtn.addEventListener('click', () => {
  errMsg.textContent = '';
  const text = bulk.value;
  if (!text.trim()) { errMsg.textContent = 'Paste the marketing guide email first.'; return; }
  const g = parseGuide(text);
  if (!g) { errMsg.textContent = 'Could not find a Title in the email. Make sure "Title:" is present.'; parsed = null; }
  else { parsed = g; imageIdValue = ''; applyDetectedTopic(); }  // new guide → new image, start blank
  renderCard();
});

renderCard();
