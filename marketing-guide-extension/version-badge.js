// Shows the extension's own version (from manifest) as a small muted badge in
// the corner of the popup / side panel. Read live, so it never needs updating
// by hand — bumping manifest.json "version" is enough. CSP-safe (external file,
// no inline script). Drop this file into an extension and add, before </body>:
//   <script src="version-badge.js"></script>
(function () {
  function mount() {
    try {
      var v = chrome.runtime.getManifest().version;
      var el = document.getElementById('ext-version-badge');
      if (!el) {
        el = document.createElement('div');
        el.id = 'ext-version-badge';
        el.style.cssText =
          'position:fixed;bottom:4px;right:6px;z-index:2147483647;' +
          'font:10px/1 -apple-system,"Segoe UI",system-ui,sans-serif;' +
          'color:#8a93a3;opacity:.65;pointer-events:none;user-select:none;';
        document.body.appendChild(el);
      }
      el.textContent = 'v' + v;
    } catch (e) { /* no-op */ }
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
