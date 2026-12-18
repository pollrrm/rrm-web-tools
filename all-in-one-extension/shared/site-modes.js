// Shared site table for the RRM All-in-One Helper.
// RRM_SITE_MODES is the per-site "old way / new way" switch, per content type:
//   'new' = the revamped site's custom post types (Industries box, own fields)
//   'old' = standard posts + categories + WPBakery companion page + popmake button
// promo: only RRM and SCMM have the Promo Scheduler plugin (Promos editor);
// the other sites have no promo entry, so it reads as 'old' and never auto-picks.
// RRM (2026-11) and SCMM (2026-12-15) are revamped. When rrmathome gets its
// revamp, flip its entries here (and map the new fields in the tool code).

const RRM_SITES = [
  { id: 'rrm',       host: 'ringringmarketing.com',      label: 'RRM (Funeral / Cemetery)' },
  { id: 'rrmathome', host: 'rrmathome.com',              label: 'RRM@home (Home Improvement)' },
  { id: 'scmm',      host: 'seniorcaremarketingmax.com', label: 'SCMM (Home Care)' },
  { id: 'hospice',   host: 'hospicehavenmarketing.com',  label: 'Hospice Haven (Hospice)' }
];

const RRM_SITE_MODES = {
  rrm:       { video: 'new', guide: 'new', training: 'new', promo: 'new' },
  rrmathome: { video: 'old', guide: 'old', training: 'old' },
  scmm:      { video: 'new', guide: 'new', training: 'new', promo: 'new' },
  hospice:   { video: 'old', guide: 'old', training: 'old' }
};

function rrmSiteForHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^www\./, '');
  return RRM_SITES.find(s => h === s.host || h.endsWith('.' + s.host)) || null;
}

function rrmSiteMode(siteId, tool) {
  return (RRM_SITE_MODES[siteId] && RRM_SITE_MODES[siteId][tool]) === 'new' ? 'new' : 'old';
}

// ---- "Open the Add New page" links (Training + Marketing Guide cards) ----
// kind: 'post' (the post itself) or 'page' (old-way companion / thank-you page).
// New-way sites have no companion page, so 'page' returns null there.
const RRM_ADD_NEW_LABEL = { training: 'Trainings', guide: 'Marketing Guides', video: 'Videos' };

function rrmAddNewUrl(siteId, tool, kind) {
  const site = RRM_SITES.find(s => s.id === siteId);
  if (!site) return null;
  const base = `https://www.${site.host}/wp-admin/post-new.php`;
  const isNew = rrmSiteMode(siteId, tool) === 'new';
  if (kind === 'page') return isNew ? null : base + '?post_type=page';
  return isNew ? `${base}?post_type=rrm_${tool}` : base;
}

function rrmAddNewLinksHtml(siteId, tool) {
  const site = RRM_SITES.find(s => s.id === siteId);
  const post = rrmAddNewUrl(siteId, tool, 'post');
  if (!site || !post) return '';
  const page = rrmAddNewUrl(siteId, tool, 'page');
  const short = site.label.split(' (')[0];
  const a = (url, text) => `<a href="#" data-aio-open="${url}" style="color:#38bdf8;text-decoration:none">${text} ↗</a>`;
  const links = rrmSiteMode(siteId, tool) === 'new'
    ? [a(post, `Open ${RRM_ADD_NEW_LABEL[tool]} → Add New on ${short}`)]
    : [a(post, `Open New Post on ${short}`), a(page, 'New Page')];
  return `<div class="aio-addnew" style="font-size:11px;margin:8px 0 2px;color:#8a93a3">${links.join(' · ')}</div>`;
}

// Opens the link's page in a new tab. Inside the All-in-One shell the shell
// does it (and remembers this tool for that site, so the panel stays on it);
// standalone, the tool opens the tab itself. Nothing is filled.
function rrmAttachAddNewLinks(root, tool) {
  root.querySelectorAll('[data-aio-open]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const url = link.dataset.aioOpen;
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'aio-open-add-new', tool, url }, location.origin);
      } else {
        chrome.tabs.create({ url, active: true });
      }
    });
  });
}

// Remembers the tool last used on a site (storage key aio_lastTool, read by
// the shell's auto-pick). Shared by the shell, the Video tool's Open & Fill and
// the Web Support Tools bridge. Never throws.
async function rrmRememberTool(siteId, tool) {
  if (!siteId || !tool) return;
  try {
    const { aio_lastTool = {} } = (await chrome.storage.local.get('aio_lastTool')) || {};
    if (aio_lastTool[siteId] === tool) return;
    await chrome.storage.local.set({ aio_lastTool: { ...aio_lastTool, [siteId]: tool } });
  } catch { /* storage unavailable — not fatal */ }
}
