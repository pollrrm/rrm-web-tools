// Side panel for the RRM WP Helper extension. Multi-niche: switch between
// RRM@home (Home Improvement), SCMM (Home Care), RRM (Funeral), and
// Hospice Haven (Hospice) via the dropdown at the top.
// Filters parsed cards to the selected niche and only fills the active tab when
// it matches the niche's expected host + path.

const NICHES = {
  'rrm-at-home': {
    label: 'RRM@home (Home Improvement)',
    chip: 'RRM@home',
    industry: 'home improvement',
    host: 'rrmathome.com',
    hostRe: /(^|\.)rrmathome\.com$/i,
    pathRe: /\/wp-admin\/post(-new)?\.php/,
    newPostUrl: 'https://www.rrmathome.com/wp-admin/post-new.php',
    categories: ['Videos']
  },
  'scmm': {
    label: 'SCMM (Home Care)',
    chip: 'SCMM',
    industry: 'home care',
    host: 'seniorcaremarketingmax.com',
    hostRe: /(^|\.)seniorcaremarketingmax\.com$/i,
    pathRe: /\/wp-admin\/post(-new)?\.php/,
    // SCMM was rebuilt like RRM (2026-12-15): Videos Add New. "Videos" is not an
    // Industries term there, so content-wp.js ticks none (Poll 2026-12-16).
    newPostUrl: rrmAddNewUrl('scmm', 'video', 'post'),
    categories: ['Videos']
  },
  'hospice': {
    label: 'Hospice Haven (Hospice)',
    chip: 'Hospice',
    industry: 'hospice',
    host: 'hospicehavenmarketing.com',
    hostRe: /(^|\.)hospicehavenmarketing\.com$/i,
    pathRe: /\/wp-admin\/post(-new)?\.php/,
    newPostUrl: 'https://www.hospicehavenmarketing.com/wp-admin/post-new.php',
    categories: ['Videos']
  },
  'rrm': {
    label: 'RRM (Funeral Homes)',
    chip: 'RRM',
    industry: 'funeral homes',
    host: 'ringringmarketing.com',
    hostRe: /(^|\.)ringringmarketing\.com$/i,
    pathRe: /\/wp-admin\/post(-new)?\.php/,
    newPostUrl: rrmSiteMode('rrm', 'video') === 'new'
      ? 'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_video'
      : 'https://www.ringringmarketing.com/wp-admin/post-new.php',
    // RRM's site was rebuilt: Videos are now a custom post type whose niche is
    // the rrm_industry taxonomy term "Funeral" (not a Funeral → Videos category
    // path). content-wp.js detects the Videos editor and ticks rrm_industry.
    categories: rrmSiteMode('rrm', 'video') === 'new' ? ['Funeral'] : ['Funeral', 'Videos']
  }
};

let parsedSections = []; // sections from the last successful Extract — re-rendered on niche change
let selectedNicheKey = 'rrm-at-home';
let canFill = false;

// ---- Niche dropdown ----
const nicheSelect = document.getElementById('nicheSelect');
for (const [key, niche] of Object.entries(NICHES)) {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = niche.label;
  nicheSelect.appendChild(opt);
}
nicheSelect.value = selectedNicheKey;
nicheSelect.addEventListener('change', () => {
  selectedNicheKey = nicheSelect.value;
  refreshScope();
  refreshTabStatus();
  renderCards();
});

function getNiche() { return NICHES[selectedNicheKey]; }

function refreshScope() {
  document.getElementById('nicheScope').textContent = getNiche().chip;
}
refreshScope();

// ---- Active tab status ----
async function refreshTabStatus() {
  const statusEl = document.getElementById('tabStatus');
  const niche = getNiche();
  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch {
    statusEl.textContent = 'Could not read active tab.';
    statusEl.className = 'status-line warn';
    canFill = false;
    return refreshFillButtons();
  }

  // Auto-switch the niche dropdown if the active tab matches a different niche.
  if (tab && tab.url) {
    try {
      const url = new URL(tab.url);
      const match = Object.entries(NICHES).find(([, n]) =>
        n.hostRe.test(url.hostname) && n.pathRe.test(url.pathname)
      );
      if (match && match[0] !== selectedNicheKey) {
        selectedNicheKey = match[0];
        nicheSelect.value = selectedNicheKey;
        refreshScope();
        renderCards();
      }
    } catch {}
  }

  if (!tab || !tab.url) {
    statusEl.textContent = 'No active tab detected.';
    statusEl.className = 'status-line warn';
    canFill = false;
  } else {
    let url;
    try { url = new URL(tab.url); } catch { url = null; }
    if (url && niche.hostRe.test(url.hostname) && niche.pathRe.test(url.pathname)) {
      statusEl.textContent = `Ready: ${url.hostname}${url.pathname}`;
      statusEl.className = 'status-line ok';
      canFill = true;
    } else {
      statusEl.textContent = `Open a New Post page on ${niche.host} to enable Fill.`;
      statusEl.className = 'status-line warn';
      canFill = false;
    }
  }
  refreshFillButtons();
}

chrome.tabs.onActivated.addListener(refreshTabStatus);
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'complete' || info.url) refreshTabStatus();
});
refreshTabStatus();

function refreshFillButtons() {
  const niche = getNiche();
  document.querySelectorAll('.fill-btn').forEach((btn) => {
    if (btn.classList.contains('busy')) return; // don't override during fill
    btn.disabled = !canFill;
    btn.title = canFill ? '' : `Open a New Post page on ${niche.host} first`;
  });
}

// ---- Rich paste → lightweight Markdown ----------------------------------
// Outlook/Word/SharePoint put real HTML on the clipboard as "text/html". A
// plain <textarea> throws it away, so bullets, bold and links were
// lost before the parser ever saw them. We intercept the paste, walk the HTML,
// and emit a minimal Markdown subset:
//     **bold**  * bullet  1. ordered  [text](url)
// Italic is intentionally not emitted (see the EM/I case below).
// The label parser below still works because labels stay at line start and
// demark() strips the markers wherever a raw value is needed.

// Inline marker characters we generate. Escaped on plain text so literal
// asterisks/underscores in the email don't turn into accidental formatting.
function escapeMarkers(s) {
  return s.replace(/([*_`\[\]])/g, '\\$1');
}

// Removes the Markdown markers we generate, recovering the plain text.
// [label](url) collapses to the label; bare autolinks keep the URL.
function demark(s) {
  if (!s) return '';
  return String(s)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')   // images → alt text
    .replace(/\[([^\]]+)\]\(([^)]*)\)/g, '$1')  // links  → label
    .replace(/\*\*([^*]+)\*\*/g, '$1')          // bold
    .replace(/(^|[^\\])_([^_]+)_/g, '$1$2')     // italic
    .replace(/`([^`]+)`/g, '$1')                // code
    .replace(/\\([*_`\[\]])/g, '$1')            // unescape
    .replace(/^\s*[*-]\s+/gm, '')               // leading bullet markers
    .replace(/^\s*\d+\.\s+/gm, '');             // leading ordered markers
}

// Wraps an inline run in Markdown markers, hoisting any leading/trailing
// whitespace outside the markers. Empty runs collapse to nothing (Word emits
// plenty of empty <b>/<span> wrappers).
function wrapInline(raw, marker) {
  const inner = raw.trim();
  if (!inner) return /\s/.test(raw) ? ' ' : '';
  const lead  = /^\s/.test(raw) ? ' ' : '';
  const trail = /\s$/.test(raw) ? ' ' : '';
  return `${lead}${marker}${inner}${marker}${trail}`;
}

const BLOCK_TAGS = new Set([
  'P','DIV','SECTION','ARTICLE','HEADER','FOOTER','MAIN','ASIDE','BLOCKQUOTE',
  'H1','H2','H3','H4','H5','H6','TR','TABLE','TBODY','THEAD','UL','OL','PRE','FIGURE'
]);

// Converts a DOM subtree to our Markdown subset.
function htmlNodeToMarkdown(node, ctx = { listStack: [] }) {
  let out = '';

  for (const child of node.childNodes) {
    // --- text ---
    if (child.nodeType === Node.TEXT_NODE) {
      // Collapse whitespace the way HTML rendering does; keep single spaces.
      const t = child.textContent.replace(/\s+/g, ' ');
      if (t.trim() === '' && out.endsWith(' ')) continue;
      out += escapeMarkers(t);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const tag = child.tagName;

    // Skip anything invisible or non-content.
    if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'HEAD' || tag === 'META' || tag === 'LINK') continue;
    const styleAttr = (child.getAttribute && child.getAttribute('style')) || '';
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(styleAttr)) continue;

    switch (tag) {
      case 'BR':
        out += '\n';
        break;

      // Inline emphasis. Markers must hug the text ("**Label:** x", never
      // "** Label: **x"), but the surrounding spacing has to survive — Outlook
      // writes "<b>Destination Link: </b>" and dropping that trailing space
      // would glue the label to its value.
      case 'STRONG': case 'B':
        out += wrapInline(htmlNodeToMarkdown(child, ctx), '**');
        break;
      // Italic is deliberately DROPPED. The content in these emails arrives
      // fully italicized as a house style, so it carries no meaning — keeping
      // it would wrap the whole post body in <em>. Treated as plain inline text.
      case 'EM': case 'I':
        out += htmlNodeToMarkdown(child, ctx);
        break;
      case 'CODE': case 'TT':
        out += wrapInline(htmlNodeToMarkdown(child, ctx), '`');
        break;

      case 'A': {
        const label = htmlNodeToMarkdown(child, ctx).trim();
        let href = (child.getAttribute('href') || '').trim();
        // Outlook safelinks and mailto pass through unchanged.
        if (!label) break;
        if (!href || href.startsWith('#') || href.toLowerCase().startsWith('javascript:')) {
          out += label;
        } else if (demark(label) === href) {
          out += href; // bare autolink — keep it plain so the URL parser sees it
        } else {
          out += `[${label}](${href})`;
        }
        break;
      }

      case 'IMG': {
        // Emails are full of spacer/tracking images — drop them entirely.
        break;
      }

      case 'UL': case 'OL': {
        ctx.listStack.push({ ordered: tag === 'OL', n: 0 });
        const inner = htmlNodeToMarkdown(child, ctx);
        ctx.listStack.pop();
        out += '\n' + inner.replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '') + '\n';
        break;
      }

      case 'LI': {
        const frame = ctx.listStack[ctx.listStack.length - 1] || { ordered: false, n: 0 };
        frame.n += 1;
        const depth = Math.max(0, ctx.listStack.length - 1);
        const indent = '  '.repeat(depth);
        const marker = frame.ordered ? `${frame.n}.` : '*';
        // Nested lists inside this <li> come back with their own newlines;
        // keep the first line on the marker line and indent the rest.
        const inner = htmlNodeToMarkdown(child, ctx).trim();
        if (inner) {
          const [first, ...rest] = inner.split('\n');
          out += `\n${indent}${marker} ${first}`;
          for (const r of rest) out += `\n${indent}  ${r}`;
        }
        break;
      }

      case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6': {
        const inner = htmlNodeToMarkdown(child, ctx).trim();
        if (inner) out += `\n\n**${inner}**\n\n`; // headings → bold paragraph
        break;
      }

      default: {
        const inner = htmlNodeToMarkdown(child, ctx);
        if (BLOCK_TAGS.has(tag)) {
          const trimmed = inner.replace(/[ \t]+$/g, '');
          if (trimmed.trim()) out += '\n\n' + trimmed + '\n\n';
        } else {
          out += inner; // SPAN, FONT, etc. — inline passthrough
        }
      }
    }
  }

  return out;
}

// Entry point: clipboard HTML string → Markdown text for the paste box.
function htmlToMarkdown(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Word/Outlook conditional-comment cruft
  doc.querySelectorAll('style, script, o\\:p').forEach(el => el.remove());
  let md = htmlNodeToMarkdown(doc.body || doc.documentElement);
  return md
    .replace(/ /g, ' ')       // nbsp → space
    .replace(/[ \t]+\n/g, '\n')    // trailing spaces
    .replace(/\n{3,}/g, '\n\n')    // collapse blank runs
    .split('\n').map(l => l.replace(/\s+$/, '')).join('\n')
    .trim();
}

// ---- Markdown → WordPress HTML ------------------------------------------
// Produces the HTML written into the WP #content box: real <ul>/<ol> lists,
// <strong>, and <a href>. Everything else becomes a <p>. Italic is dropped.
function mdInlineToHtml(s) {
  // Escape HTML first so email text can't inject markup, then apply markers.
  let t = String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // Protect escaped markers (\* \_) before interpreting the real ones.
  t = t.replace(/\\([*_`\[\]])/g, (m, c) => `\u0000${c.charCodeAt(0)}\u0000`);
  t = t
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,
      (m, label, href) => `<a href="${href.replace(/"/g, '&quot;')}">${label}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  // No italic pass — see the EM/I note above; underscores stay literal.
  // Auto-link bare URLs that aren't already inside an href.
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g,
    (m, pre, url) => `${pre}<a href="${url.replace(/"/g, '&quot;')}">${url}</a>`);
  return t.replace(/\u0000(\d+)\u0000/g, (m, code) => String.fromCharCode(+code));
}

function markdownToHtml(md) {
  const lines = String(md || '').split(/\r?\n/);
  const out = [];
  let para = [];
  let list = null; // { tag: 'ul'|'ol', items: [] }

  const flushPara = () => {
    if (!para.length) return;
    const text = para.join(' ').trim();
    if (text) out.push(`<p>${mdInlineToHtml(text)}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map(li => `<li>${mdInlineToHtml(li)}</li>`).join('\n');
    out.push(`<${list.tag}>\n${items}\n</${list.tag}>`);
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trim();

    if (!line) { flushPara(); flushList(); continue; }

    const ul = line.match(/^[*-]\s+(.*)$/);
    const ol = line.match(/^\d+[.)]\s+(.*)$/);

    if (ul || ol) {
      flushPara();
      const tag = ul ? 'ul' : 'ol';
      if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push((ul ? ul[1] : ol[1]).trim());
      continue;
    }

    flushList();
    // Each non-list line is its own paragraph (matches the existing SOP where
    // every sentence/line in the email becomes a paragraph).
    para.push(line);
    flushPara();
  }
  flushPara();
  flushList();
  return out.join('\n');
}

// ---- Parsing helpers (mirrors yt-thumbnail-downloader.html) ----
function extractYouTubeId(url) {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
    /^([A-Za-z0-9_-]{11})$/
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

function safeFilename(title) {
  return title.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
}

function toMetaDescription(text) {
  // Park URLs while we normalize spacing, otherwise the sentence-spacing rule
  // below breaks them apart ("https://www. example. com").
  const urls = [];
  const parked = demark(text) // drop **/_/`/[text](url) markers first
    .replace(/https?:\/\/\S+/g, (m) => `\u0000${urls.push(m) - 1}\u0000`);

  return parked
    .replace(/\s+/g, ' ')
    // Space after sentence-ending punctuation. Requires a letter next so
    // decimals stay intact ("$2.2 Million", not "$2. 2 Million").
    .replace(/([.!?])(?=[A-Za-z])/g, '$1 ')
    .trim()
    .replace(/\u0000(\d+)\u0000/g, (m, i) => urls[+i]);
}

// Parses a "Date of Posting" string from the email into a structured object.
// Accepts "M/D", "MM/DD", "M/D/YY", "MM/DD/YYYY", "M-D", "M.D", etc.
// Always sets time to 4:00 AM per the SOP. Defaults to current year if omitted.
// Returns null if the string can't be parsed.
function parsePublishDate(dateStr) {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/);
  if (!m) return null;
  const month = parseInt(m[1], 10);
  const day   = parseInt(m[2], 10);
  let year    = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day, hour: 4, minute: 0 };
}

function stripHashtags(text) {
  const isListItem = (l) => /^\s*([*-]|\d+[.)])\s+/.test(l);

  const lines = text
    .split(/\r?\n/)
    .map(l => l.replace(/(^|\s)#[A-Za-z0-9_]+/g, '$1').replace(/\s+$/, ''));

  // Treat each sentence as its own paragraph: insert a blank line after
  // sentence-ending punctuation. List items are exempt — blank lines between
  // them would split one <ul> into several single-item lists.
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    out.push(line);
    const next = lines[i + 1];
    if (next === undefined || next.trim() === '') continue;
    if (isListItem(line) || isListItem(next)) continue; // keep lists contiguous
    if (/[.!?]$/.test(line.trim())) out.push('');
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Map a free-form header line (or destination URL) onto a canonical industry
// label that matches a niche's `industry`. Emails vary — some use the industry
// ("Home Care"), others the brand/site name ("Hospice Haven Marketing"). When
// nothing recognizable is found, keep the original header text.
function canonicalIndustry(raw, destinationUrl) {
  const s = ((raw || '') + ' ' + (destinationUrl || '')).toLowerCase();
  if (/hospice/.test(s)) return 'Hospice';
  if (/funeral/.test(s)) return 'Funeral Homes';
  if (/home ?care|senior ?care|home ?health|scmm/.test(s)) return 'Home Care';
  if (/home ?improvement|rrm ?@? ?home|rrmathome|hvac|window|flooring/.test(s)) return 'Home Improvement';
  return raw;
}

function detectIndustry(allLines, anchorIdx, destinationUrl) {
  for (let i = anchorIdx - 1; i >= 0; i--) {
    // Headers arrive bold from a rich paste (**Funeral Homes**) — strip markers.
    const ln = demark(allLines[i]).trim();
    if (!ln) continue;
    if (/^(content link|date of posting|video title|video link|content)\s*:/i.test(ln)) continue;
    const industryM = ln.match(/^industry\s*:\s*(.+)$/i);
    if (industryM) return canonicalIndustry(industryM[1].trim(), destinationUrl);
    const cleaned = ln.replace(/[:\-–—]+\s*$/, '').replace(/^[#*\s]+/, '').trim();
    if (cleaned.length > 0 && cleaned.length < 60) return canonicalIndustry(cleaned, destinationUrl);
  }
  if (destinationUrl) {
    const slugMap = [
      [/funeral/i, 'Funeral Homes'],
      [/rrmathome|home-improvement|hvac|window|flooring/i, 'Home Improvement'],
      [/seniorcare|senior-care|home-care/i, 'Home Care'],
      [/hospice/i, 'Hospice']
    ];
    for (const [re, name] of slugMap) if (re.test(destinationUrl)) return name;
  }
  return 'Ungrouped';
}

function splitIntoSections(text) {
  const lines = text.split(/\r?\n/);
  const anchors = [];
  lines.forEach((ln, i) => {
    if (/destination\s*link\s*:/i.test(demark(ln))) anchors.push(i);
  });
  if (!anchors.length) return [{ text, industry: 'Ungrouped', destinationUrl: null }];

  // Labels that legitimately end content collection. If the line right above
  // the next anchor matches one of these, it's actual content/metadata and
  // we leave the section boundary alone. Otherwise it's the next section's
  // industry header (either "Industry: X" or plain "X" on its own line) and
  // we trim it off so it doesn't bleed into this section's content.
  const contentLabelRe = /^(content link|date of posting|video title|video link|content)\s*:/i;

  const sections = [];
  for (let a = 0; a < anchors.length; a++) {
    const start = anchors[a];
    let end = a + 1 < anchors.length ? anchors[a + 1] : lines.length;

    if (a + 1 < anchors.length) {
      // Walk backward from the next anchor, skipping blank lines.
      let i = anchors[a + 1] - 1;
      while (i > start && !lines[i].trim()) i--;
      // If we landed on a non-content-label line, it's the next section's
      // industry header — exclude it (and the blanks above it) from this section.
      if (i > start && !contentLabelRe.test(demark(lines[i]).trim())) {
        end = i;
      }
    }

    const sectionText = lines.slice(start, end).join('\n');
    // The URL may arrive bare or as a [label](url) link from a rich paste.
    const destLine = lines[anchors[a]];
    const destMd = destLine.match(/destination\s*link\s*:\s*\[[^\]]*\]\(([^)]+)\)/i);
    const destMatch = destMd || demark(destLine).match(/destination\s*link\s*:\s*(\S+)/i);
    const destinationUrl = destMatch ? destMatch[1].trim() : null;
    const industry = detectIndustry(lines, anchors[a], destinationUrl);
    sections.push({ text: sectionText, industry, destinationUrl });
  }
  return sections;
}

function extractTriplets(sectionText) {
  const lines = sectionText.split(/\r?\n/);
  const items = [];
  let currentDate = null;
  let pendingTitle = null;
  let pendingLink = null;
  let collectingContent = false;
  let contentLines = [];
  const labelRe = /^(industry|destination link|content link|date of posting|video title|video link|content)\s*:/i;

  function commit() {
    if (pendingTitle && pendingLink) {
      items.push({
        date: currentDate,
        title: pendingTitle,
        link: pendingLink,
        content: stripHashtags(contentLines.join('\n'))
      });
    }
    pendingTitle = null;
    pendingLink = null;
    contentLines = [];
    collectingContent = false;
  }

  for (const raw of lines) {
    // Match labels against the demarked line so bold labels from a rich paste
    // (**Video Title:**) still register, but keep `raw` for content so its
    // formatting markers survive.
    const trimmed = raw.trim();
    const probe = demark(raw).trim();

    const dateM = probe.match(/^date of posting\s*:\s*(.+)$/i);
    if (dateM) { commit(); currentDate = dateM[1].trim(); continue; }
    const titleM = probe.match(/^video title\s*:\s*(.+)$/i);
    if (titleM) { commit(); pendingTitle = titleM[1].trim(); continue; }

    // The URL may be bare or wrapped as [label](url) after a rich paste. Read the
    // href from the RAW line, never the demarked one: demark()'s italic rule eats
    // paired underscores, so a YouTube id like i_E_lKsFKr8 becomes iElKsFKr8 and
    // silently breaks. Use `probe` only to DETECT that this is the video-link line.
    const linkMd = trimmed.match(/^\**\s*video link\s*:?\**\s*:?\s*\[[^\]]*\]\(([^)]+)\)/i);
    const isLinkLine = linkMd || /^video link\s*:/i.test(probe);
    if (isLinkLine) {
      // A markdown link's visible label can differ from its href; prefer
      // whichever side actually contains a usable YouTube ID.
      const bare = trimmed.replace(/^\**\s*video link\s*:?\**\s*:?\s*/i, '').trim();
      const href = linkMd ? linkMd[1].trim() : bare;
      pendingLink = extractYouTubeId(href) ? href : (trimmed.match(/(https?:\/\/\S+)/i)?.[1] || href);
      collectingContent = false;
      continue;
    }

    const contentM = probe.match(/^content\s*:\s*(.*)$/i);
    if (contentM) {
      collectingContent = true;
      // Re-derive any trailing text from the raw line so formatting is kept.
      const rawTail = trimmed.replace(/^\**\s*content\s*:?\**\s*:?\s*/i, '');
      if (rawTail) contentLines.push(rawTail);
      continue;
    }

    if (labelRe.test(probe)) { collectingContent = false; continue; }
    if (collectingContent) contentLines.push(raw);
  }
  commit();
  return items;
}

// Pull the first "Video Link:" href out of a section, reading from the RAW line
// so paired underscores in the YouTube id survive (same reason as extractTriplets).
function firstVideoLink(sectionText) {
  for (const raw of sectionText.split(/\r?\n/)) {
    const trimmed = raw.trim();
    const probe = demark(raw).trim();
    const linkMd = trimmed.match(/^\**\s*video link\s*:?\**\s*:?\s*\[[^\]]*\]\(([^)]+)\)/i);
    if (linkMd || /^video link\s*:/i.test(probe)) {
      const bare = trimmed.replace(/^\**\s*video link\s*:?\**\s*:?\s*/i, '').trim();
      const href = linkMd ? linkMd[1].trim() : bare;
      return extractYouTubeId(href) ? href : (trimmed.match(/(https?:\/\/\S+)/i)?.[1] || href);
    }
  }
  return null;
}

// Extract the single shared Date / Video Title / Content that a "general" block
// carries once at the bottom. Mirrors extractTriplets' content handling (keeps
// raw lines so bullets/bold survive; stops content at the next label). Returns
// null when there's no title to share.
function sharedMeta(text) {
  const lines = text.split(/\r?\n/);
  let date = null, title = null, collecting = false;
  const contentLines = [];
  const labelRe = /^(industry|destination link|content link|date of posting|video title|video link|content)\s*:/i;
  for (const raw of lines) {
    const trimmed = raw.trim();
    const probe = demark(raw).trim();
    const dateM = probe.match(/^date of posting\s*:\s*(.+)$/i);
    if (dateM) { if (date === null) date = dateM[1].trim(); collecting = false; continue; }
    const titleM = probe.match(/^video title\s*:\s*(.+)$/i);
    if (titleM) { if (title === null) title = titleM[1].trim(); collecting = false; continue; }
    const contentM = probe.match(/^content\s*:\s*(.*)$/i);
    if (contentM) {
      collecting = true;
      const rawTail = trimmed.replace(/^\**\s*content\s*:?\**\s*:?\s*/i, '');
      if (rawTail) contentLines.push(rawTail);
      continue;
    }
    if (labelRe.test(probe)) { collecting = false; continue; }
    if (collecting) contentLines.push(raw);
  }
  if (!title) return null;
  return { date, title, content: stripHashtags(contentLines.join('\n')) };
}

// A "general / all-niches" block lists several niche headers, each with just a
// Destination Link + Video Link (a DIFFERENT video per niche), then ONE shared
// Date / Video Title / Content at the bottom. Detect that shape and return one
// section (single triplet) per niche, all sharing the metadata but each keeping
// its own link. Returns null when the text isn't a stacked block so the normal
// per-niche path runs untouched.
function expandStackedGeneral(text, sections) {
  // Signature: 2+ niche sections carry a Video Link, but there's only one (or no)
  // Video Title in the whole paste. A normal multi-video email has one title per
  // video, so this never fires for it.
  const titleCount = (text.match(/^[ \t]*\**[ \t]*video title[ \t]*:/gim) || []).length;
  const links = sections.map(sec => firstVideoLink(sec.text));
  const linkCount = links.filter(Boolean).length;
  if (linkCount < 2 || titleCount > 1) return null;

  const shared = sharedMeta(text);
  if (!shared) return null;

  const out = [];
  sections.forEach((sec, i) => {
    if (!links[i]) return;
    out.push({
      industry: sec.industry,
      destinationUrl: sec.destinationUrl,
      triplets: [{ date: shared.date, title: shared.title, link: links[i], content: shared.content }]
    });
  });
  return out.length ? out : null;
}

// ---- UI rendering ----
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

function copyRow(label, value) {
  return `
    <div class="copy-row">
      <span class="label">${label}:</span>
      <span class="value" title="${escapeHtml(value)}">${escapeHtml(value)}</span>
      <button data-copy="${escapeHtml(value)}">Copy</button>
    </div>
  `;
}

function attachCopyHandlers(root) {
  root.querySelectorAll('button[data-copy]').forEach(btn => {
    btn.onclick = async () => {
      const text = btn.getAttribute('data-copy');
      try { await navigator.clipboard.writeText(text); }
      catch {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta);
        ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      }
      const original = btn.textContent;
      btn.textContent = 'Copied';
      btn.classList.add('copied');
      setTimeout(() => { btn.textContent = original; btn.classList.remove('copied'); }, 1200);
    };
  });
}

async function downloadEntry(entry) {
  try {
    const res = await fetch(entry.thumbUrl);
    if (!res.ok) throw new Error('fetch failed');
    const blob = await res.blob();
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url; a.download = entry.filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch {
    window.open(entry.thumbUrl, '_blank');
  }
}

// Build the fill payload for a parsed video card. Shared by both the
// "Fill This Post" (active tab) and "Open & Fill" (new tab) flows.
function buildFillPayload(entry, niche = getNiche()) {
  return {
    // Send rendered HTML so WP gets real <ul>/<strong>/<a> markup.
    // content-wp.js passes through anything that already contains tags.
    title: demark(entry.title),
    content: entry.content ? markdownToHtml(entry.content) : '',
    metaDesc: entry.content ? toMetaDescription(entry.content) : '',
    ytId: entry.id,
    author: 'Welton Hong',
    thumbUrl: entry.thumbUrl,
    filename: entry.filename,
    categories: niche.categories || ['Videos'],
    publishDate: parsePublishDate(entry.date),
    featuredImage: true // side panel uploads the thumbnail after the fill
  };
}

// chrome.tabs.sendMessage, retried a few times. A page that just finished
// loading may not have its content script listener registered yet (relevant for
// the Open & Fill flow, where we message the tab the instant it reports ready).
async function sendMessageWithRetry(tabId, msg, tries = 10, delayMs = 300) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await chrome.tabs.sendMessage(tabId, msg); }
    catch (e) { lastErr = e; await new Promise(r => setTimeout(r, delayMs)); }
  }
  throw lastErr;
}

// Sends the fill message to an already-loaded WP tab, then uploads + sets the
// featured thumbnail. Returns { ok }. Button/UI messaging is the caller's job;
// onBeforeFeatured (optional) lets the caller show an interim "Featured image…".
async function sendFillToTab(tab, entry, onBeforeFeatured, niche) {
  const payload = buildFillPayload(entry, niche || getNiche());
  const res = await sendMessageWithRetry(tab.id, { type: 'RRM_FILL_POST', payload });
  if (!(res && res.ok && !(res.status && res.status.error))) {
    console.warn('[RRM Helper] Fill response:', res);
    return { ok: false };
  }
  if (typeof onBeforeFeatured === 'function') onBeforeFeatured();
  const feat = await setFeaturedThumbnail(tab, entry);
  try {
    await chrome.tabs.sendMessage(tab.id,
      { type: 'RRM_FEATURED_STATUS', status: feat.status, detail: feat.detail });
  } catch {/* tab navigated away — nothing to report to */}
  return { ok: true };
}

// "Fill This Post" — fills the New Post page already open in the active tab.
async function fillCurrentTab(entry, btn) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  const originalText = btn.textContent;
  btn.classList.add('busy');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Filling…';
  let ok = false;
  try {
    const r = await sendFillToTab(tab, entry,
      () => { btn.innerHTML = '<span class="spinner"></span>Featured image…'; });
    ok = r.ok;
    btn.textContent = ok ? 'Filled ✓' : 'Failed — see WP tab';
  } catch (e) {
    btn.classList.remove('busy');
    btn.textContent = originalText;
    refreshFillButtons();
    alert('Could not reach the WordPress page. Make sure the active tab is the New Post page on the selected niche, then try again.');
    return;
  }
  setTimeout(() => {
    btn.textContent = originalText;
    btn.classList.remove('busy');
    refreshFillButtons();
  }, ok ? 2200 : 3500);
}

// "Open & Fill" — opens the New Post page for the selected niche in a new tab
// (works from any tab), then fills it once it loads. If WordPress bounces you to
// its login screen first, it shows "Waiting for login…" and resumes the fill
// automatically after you log in (WP returns you to the New Post page). Keep the
// side panel open until "Filled ✓" so the featured-image upload can finish.
async function openAndFill(entry, btn) {
  const niche = getNiche();
  const url = niche.newPostUrl;
  if (!url) { alert('No New Post URL configured for this niche.'); return; }

  const originalText = btn.textContent;
  const reset = () => {
    btn.classList.remove('busy');
    btn.disabled = false;
    btn.textContent = originalText;
  };
  btn.classList.add('busy');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Opening…';

  let tab;
  try {
    // All-in-One: keep the side panel on Video for the site being opened.
    const site = rrmSiteForHost(niche.host);
    if (site) await rrmRememberTool(site.id, 'video');
    tab = await chrome.tabs.create({ url, active: true });
  } catch (e) {
    reset();
    alert('Could not open a new tab.');
    return;
  }
  const tabId = tab.id;

  const matchesPostPage = (u) => {
    try { const x = new URL(u); return niche.hostRe.test(x.hostname) && niche.pathRe.test(x.pathname); }
    catch { return false; }
  };
  const isLogin = (u) => /\/wp-login\.php/i.test(u || '');

  let done = false;
  let timer = null;
  const cleanup = () => {
    chrome.tabs.onUpdated.removeListener(listener);
    if (timer) clearTimeout(timer);
  };

  const fill = async (loadedTab) => {
    if (done) return;
    done = true;
    cleanup();
    btn.innerHTML = '<span class="spinner"></span>Filling…';
    try {
      const r = await sendFillToTab(loadedTab, entry,
        () => { btn.innerHTML = '<span class="spinner"></span>Featured image…'; }, niche);
      btn.textContent = r.ok ? 'Filled ✓' : 'Failed — see WP tab';
    } catch (e) {
      btn.textContent = 'Failed — see WP tab';
    }
    setTimeout(reset, 2600);
  };

  function listener(updatedTabId, info, updatedTab) {
    if (updatedTabId !== tabId || done) return;
    const u = (updatedTab && updatedTab.url) || '';
    if (isLogin(u)) { btn.innerHTML = '<span class="spinner"></span>Waiting for login…'; return; }
    if (info.status === 'complete' && matchesPostPage(u)) fill(updatedTab);
  }
  chrome.tabs.onUpdated.addListener(listener);

  // Stop waiting after 10 minutes so we don't hold a listener forever.
  timer = setTimeout(() => { if (!done) { done = true; cleanup(); reset(); } }, 10 * 60 * 1000);

  // The tab may already be fully loaded before the listener attached (fast or
  // cached). Check its current state once to cover that race.
  try {
    const cur = await chrome.tabs.get(tabId);
    if (!done && cur && cur.status === 'complete' && matchesPostPage(cur.url)) fill(cur);
  } catch {/* tab closed already */}
}

// ---- Featured image: YouTube thumbnail → Media Library → featured image ----
// Same mechanism as the Marketing Guide Helper's cover upload: a script runs in
// the WP tab's MAIN world, reads WordPress's own upload nonce, and posts to
// async-upload.php with the logged-in session (no passwords).
//
// Safeguards against duplicates:
//   1. If the post already has a featured image, leave it alone (covers a
//      second Fill on the same post, or a featured image set by hand).
//   2. Remember the attachment ID per site + video. Filling the same video
//      again reuses that upload — after confirming it still exists in WP —
//      instead of adding another copy to the Media Library.
// Returns { status: 'done'|'skipped'|'failed', detail } for the progress panel.
async function setFeaturedThumbnail(tab, entry) {
  const run = async (func, args) => {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, world: 'MAIN', func, args
    });
    return frame && frame.result;
  };

  try {
    const host = new URL(tab.url).hostname.replace(/^www\./, '');
    const key = `rrm_thumb:${host}:${entry.id}`;
    const stored = (await chrome.storage.local.get(key))[key];
    const reuseId = stored && stored.id ? stored.id : null;

    const probe = await run(rrmFeaturedProbe, [reuseId]);
    if (!probe || !probe.ok) {
      return { status: 'failed', detail: (probe && probe.error) || 'could not read the editor' };
    }
    if (probe.alreadySet) {
      return { status: 'skipped', detail: 'post already has one — left as is' };
    }

    if (reuseId && probe.reuseValid) {
      const r = await run(rrmSetFeatured, [reuseId]);
      if (r && r.ok) return { status: 'done', detail: `reused existing upload #${reuseId}` };
    }

    const dataUrl = await fetchThumbDataUrl(entry.thumbUrl);
    const up = await run(rrmUploadAndSetFeatured, [dataUrl, entry.filename]);
    if (!up || !up.ok) {
      return { status: 'failed', detail: (up && up.error) || 'upload failed' };
    }
    await chrome.storage.local.set({ [key]: { id: up.id, ts: Date.now() } });
    return up.featuredSet
      ? { status: 'done', detail: `uploaded #${up.id}` }
      : { status: 'failed', detail: `uploaded #${up.id} — set it as featured by hand` };
  } catch (e) {
    console.warn('[RRM Helper] Featured image failed:', e);
    return { status: 'failed', detail: 'error — use Download Thumbnail' };
  }
}

async function fetchThumbDataUrl(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`thumbnail download failed (HTTP ${res.status})`);
  const blob = await res.blob();
  return await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

// The three functions below run in the WP tab's MAIN world. They are
// serialized by chrome.scripting, so each must be fully self-contained.

// Reports whether the post already has a featured image, and whether a
// previously uploaded attachment (reuseId) still exists in the Media Library.
async function rrmFeaturedProbe(reuseId) {
  try {
    const tid = document.getElementById('_thumbnail_id');
    const current = tid ? parseInt(tid.value, 10) : NaN;
    const alreadySet = Number.isFinite(current) && current > 0;

    let reuseValid = false;
    if (reuseId && !alreadySet && window.wp && wp.media && wp.media.attachment) {
      reuseValid = await new Promise((resolve) => {
        const t = setTimeout(() => resolve(false), 6000);
        try {
          wp.media.attachment(reuseId).fetch()
            .done(() => { clearTimeout(t); resolve(true); })
            .fail(() => { clearTimeout(t); resolve(false); });
        } catch (e) { clearTimeout(t); resolve(false); }
      });
    }
    return { ok: true, alreadySet, reuseValid };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function rrmSetFeatured(id) {
  try {
    if (window.wp && wp.media && wp.media.featuredImage &&
        typeof wp.media.featuredImage.set === 'function') {
      wp.media.featuredImage.set(id);
      return { ok: true };
    }
    const tid = document.getElementById('_thumbnail_id');
    if (tid) { tid.value = String(id); return { ok: true }; }
    return { ok: false };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function rrmUploadAndSetFeatured(dataUrl, filename) {
  try {
    const s = window._wpPluploadSettings;
    if (!s || !s.defaults || !s.defaults.multipart_params) {
      return { ok: false, error: 'WP media uploader not ready on this page' };
    }
    const uploadUrl = s.defaults.url || window.ajaxurl;
    const params = Object.assign({}, s.defaults.multipart_params);
    if (!params.action) params.action = 'upload-attachment';

    const blob = await (await fetch(dataUrl)).blob();
    const doUpload = () => {
      const fd = new FormData();
      for (const k in params) fd.append(k, params[k]);
      fd.append('name', filename);
      fd.append('async-upload', blob, filename);
      return fetch(uploadUrl, { method: 'POST', body: fd, credentials: 'same-origin' });
    };

    // Retry on rate-limit / temporary-unavailable (Wordfence, host WAF, or just
    // too many uploads in a row). Honor Retry-After when present, else back off.
    let resp;
    const maxAttempts = 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      resp = await doUpload();
      if (resp.status !== 429 && resp.status !== 503) break;
      if (attempt === maxAttempts) break;
      let waitMs = 3000 * attempt; // 3s, 6s, 9s between tries
      const ra = resp.headers.get('retry-after');
      if (ra) {
        const raSec = parseInt(ra, 10);
        if (Number.isFinite(raSec)) waitMs = Math.min(Math.max(raSec, 1) * 1000, 20000);
      }
      await new Promise(r => setTimeout(r, waitMs));
    }

    const text = await resp.text();
    let json;
    try { json = JSON.parse(text); }
    catch (e) {
      if (resp.status === 429 || resp.status === 503) {
        return { ok: false, error: `server rate-limited the upload (HTTP ${resp.status}) — wait a minute, then re-fill or use Download Thumbnail` };
      }
      return { ok: false, error: `upload returned HTTP ${resp.status} — still logged in?` };
    }
    if (!json || !json.success || !json.data || !json.data.id) {
      const d = json && json.data;
      return { ok: false, error: `upload rejected: ${(d && (d.message || JSON.stringify(d))) || 'unknown error'}` };
    }
    const id = json.data.id;

    let featuredSet = false;
    if (window.wp && wp.media && wp.media.featuredImage &&
        typeof wp.media.featuredImage.set === 'function') {
      try { wp.media.featuredImage.set(id); featuredSet = true; } catch (e) {}
    }
    if (!featuredSet) {
      const tid = document.getElementById('_thumbnail_id');
      if (tid) { tid.value = String(id); featuredSet = true; }
    }
    return { ok: true, id, featuredSet };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

function renderItem(entry) {
  const grid = document.getElementById('results');
  const div = document.createElement('div');
  div.className = 'card';
  // Preview the content the way WordPress will render it, so formatting can be
  // eyeballed before filling. The raw HTML is available via the Copy button.
  const contentHtml = entry.content ? markdownToHtml(entry.content) : '';
  const contentBlock = entry.content ? `
    <div class="content-block">
      <div class="head">
        <span>Content <span class="fmt-note">(formatted preview)</span></span>
        <button data-copy="${escapeHtml(contentHtml)}">Copy HTML</button>
      </div>
      <div class="rendered">${contentHtml}</div>
    </div>
  ` : '';
  const metaDesc = entry.content ? toMetaDescription(entry.content) : '';
  const metaBlock = metaDesc ? `
    <div class="content-block">
      <div class="head">
        <span>SEO Meta Description</span>
        <button data-copy="${escapeHtml(metaDesc)}">Copy</button>
      </div>
      <pre>${escapeHtml(metaDesc)}</pre>
    </div>
  ` : '';
  div.innerHTML = `
    <img src="${entry.thumbUrl}" alt="thumbnail">
    <div class="title">${escapeHtml(entry.title)}</div>
    <div class="meta">ID: ${escapeHtml(entry.id)}${entry.date ? ' · Posting: ' + escapeHtml(entry.date) : ''}</div>
    ${copyRow('Title', entry.title)}
    ${contentBlock}
    ${metaBlock}
    ${copyRow('YT ID', entry.id)}
    <div class="filename">${escapeHtml(entry.filename)}</div>
    <button class="fill-btn" ${canFill ? '' : `disabled title="Open a New Post page on ${getNiche().host} first"`}>Fill This Post</button>
    <button class="openfill-btn" title="Opens the correct New Post page in a new tab and fills it — works from any tab. If WordPress asks you to log in, do it and the fill continues.">Open &amp; Fill</button>
    <button class="download-btn">Download Thumbnail</button>
  `;
  const fillBtn = div.querySelector('.fill-btn');
  fillBtn.onclick = () => fillCurrentTab(entry, fillBtn);
  const openBtn = div.querySelector('.openfill-btn');
  openBtn.onclick = () => openAndFill(entry, openBtn);
  div.querySelector('.download-btn').onclick = () => downloadEntry(entry);
  attachCopyHandlers(div);
  grid.appendChild(div);
}

function clearResults() {
  document.getElementById('results').innerHTML = '';
}

function buildEntry(triplet) {
  const id = extractYouTubeId(triplet.link);
  if (!id) return null;
  const title = demark(triplet.title); // titles are plain text everywhere
  return {
    id,
    title,
    date: triplet.date,
    content: triplet.content,
    thumbUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
    filename: `${safeFilename(title)}-thumb.jpg`
  };
}

function renderCards() {
  clearResults();
  const errEl = document.getElementById('bulkErr');
  errEl.textContent = '';
  if (!parsedSections.length) return;

  const niche = getNiche();
  const targetIndustry = niche.industry;
  let total = 0;
  let totalAcrossAll = 0;
  for (const sec of parsedSections) {
    const triplets = sec.triplets || [];
    totalAcrossAll += triplets.length;
    if (sec.industry.trim().toLowerCase() !== targetIndustry) continue;
    for (const t of triplets) {
      const entry = buildEntry(t);
      if (!entry) continue;
      renderItem(entry);
      total++;
    }
  }

  if (!total) {
    if (totalAcrossAll > 0) {
      errEl.textContent = `Found ${totalAcrossAll} videos in the email but none under "${niche.label.split('(')[1]?.replace(')', '') || niche.industry}". Switch niche or paste a different email.`;
    } else {
      errEl.textContent = 'No "Video Title:" / "Video Link:" pairs found.';
    }
  }
}

// ---- Rich paste capture ----
// Outlook puts real HTML on the clipboard. Convert it to our Markdown subset
// so bullets / bold / italic / links survive into the WordPress post.
const bulkEl = document.getElementById('bulk');
bulkEl.addEventListener('paste', (e) => {
  const html = e.clipboardData && e.clipboardData.getData('text/html');
  if (!html) return; // plain-text paste — let the browser handle it normally

  let md;
  try {
    md = htmlToMarkdown(html);
  } catch (err) {
    console.warn('[RRM Helper] Rich paste conversion failed, using plain text.', err);
    return;
  }
  if (!md.trim()) return;

  e.preventDefault();
  // Replace the current selection so repeated pastes behave like a textarea.
  const start = bulkEl.selectionStart ?? bulkEl.value.length;
  const end   = bulkEl.selectionEnd   ?? bulkEl.value.length;
  bulkEl.value = bulkEl.value.slice(0, start) + md + bulkEl.value.slice(end);
  const caret = start + md.length;
  bulkEl.setSelectionRange(caret, caret);

  const errEl = document.getElementById('bulkErr');
  errEl.textContent = '';
  const fmtEl = document.getElementById('pasteInfo');
  if (fmtEl) {
    fmtEl.textContent = 'Formatting captured (bullets, bold, italic, links preserved).';
    fmtEl.style.display = 'block';
  }
});

// ---- Extract action ----
document.getElementById('extractBtn').addEventListener('click', () => {
  const errEl = document.getElementById('bulkErr');
  errEl.textContent = '';
  const text = document.getElementById('bulk').value;
  if (!text.trim()) {
    errEl.textContent = 'Paste the email body first.';
    return;
  }
  const sections = splitIntoSections(text);
  // "General / all-niches" emails stack several niche links under one shared
  // title/content block; expand those into one card per niche. Everything else
  // goes through the normal per-section path.
  parsedSections = expandStackedGeneral(text, sections)
    || sections.map(s => ({ ...s, triplets: extractTriplets(s.text) }));
  renderCards();
});
