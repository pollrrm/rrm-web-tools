// Runs on the RRM Web Support Tools site (pollrrm.github.io).
// Listens for "Send to WP" requests from the page via window.postMessage,
// stashes the payload in chrome.storage.local, and opens the target
// WordPress new-post page in a new tab.
//
// All-in-One: steps aside when the OLD Video helper (RRM WP Helper) is still
// installed — it marks the page with the same meta name but without
// data-rrm-aio. Then the old helper makes the one post and this script only
// shows a "please remove it" banner, so one click never makes two posts.

// Target ids are site ids; the editor follows the site's old/new way switch
// (shared/site-modes.js): Videos Add New on RRM + SCMM, New Post elsewhere.
const TARGET_SITES = ['rrmathome', 'scmm', 'rrm', 'hospice'];

// Announce extension presence so the page can light up its "Send to WP" buttons.
window.dispatchEvent(new CustomEvent('rrm-ext-ready'));
// Also set a marker on window for late-loading scripts.
const flag = document.createElement('meta');
flag.name = 'rrm-ext-installed';
flag.content = '1';
flag.dataset.rrmAio = '1';
document.head?.appendChild(flag);

// Checked at click time: the two extensions' scripts load in no fixed order.
function oldVideoHelperPresent() {
  return !!document.querySelector('meta[name="rrm-ext-installed"]:not([data-rrm-aio])');
}

function showOldHelperBanner() {
  if (document.getElementById('rrm-aio-old-helper-banner')) return;
  const bar = document.createElement('div');
  bar.id = 'rrm-aio-old-helper-banner';
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#2a1f0e;color:#ffb04d;' +
    'border-bottom:2px solid #c08a3e;font:600 13px/1.4 "Segoe UI",system-ui,sans-serif;padding:10px 44px 10px 14px;';
  bar.textContent = 'Old RRM WP Helper is still installed — please remove it at chrome://extensions. ' +
    '(It made this post; the All-in-One stepped aside to avoid a duplicate.)';
  const x = document.createElement('button');
  x.type = 'button';
  x.textContent = '×';
  x.setAttribute('aria-label', 'Dismiss');
  x.style.cssText = 'position:absolute;top:6px;right:10px;background:none;border:0;color:#ffb04d;font-size:20px;cursor:pointer;';
  x.addEventListener('click', () => bar.remove());
  bar.appendChild(x);
  document.body.appendChild(bar);
}

window.addEventListener('message', (e) => {
  if (e.source !== window) return;
  const data = e.data;
  if (!data || data.type !== 'RRM_SEND_TO_WP') return;
  if (!data.payload || !data.target) return;

  const url = TARGET_SITES.includes(data.target) ? rrmAddNewUrl(data.target, 'video', 'post') : null;
  if (!url) {
    console.warn('[RRM Helper] Unknown target site:', data.target);
    return;
  }

  if (oldVideoHelperPresent()) {
    showOldHelperBanner();
    return;
  }

  // Keep the side panel on Video for that site (target ids = site ids).
  rrmRememberTool(data.target, 'video');
  chrome.storage.local.set({
    rrm_pending: {
      target: data.target,
      payload: data.payload,
      ts: Date.now()
    }
  }, () => {
    window.open(url, '_blank');
  });
});
