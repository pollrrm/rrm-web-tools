# RRM All-in-One Helper Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Chrome side-panel extension, `all-in-one-extension\`, that holds the Training, Marketing Guide and Video helpers as tabs, auto-picks the right tab for the open editor, and behaves exactly like the three current helpers.

**Architecture:** A small **shell** panel (tab bar + tool picker + email-mismatch note) hosts each tool's *existing* side panel page unchanged inside its own `<iframe>` (same extension origin, so `chrome.*` APIs keep working). Iframes give per-tool isolation for free: separate globals, and one tool throwing can't stop the others. Each tool's existing `content-wp.js` is moved in wrapped in an IIFE, so the three scripts can share the extension's single isolated world without name collisions. Messages already use distinct type names, so no router is needed. A shared `site-modes.js` table holds the per-site "old way / new way" switch.

**Tech Stack:** Chrome MV3, plain JS, no build step. Tests use Node + jsdom (`jsdom@^24.1.3`), the same as `tests\current-helpers\`.

**Spec:** `docs/superpowers/specs/2026-12-03-rrm-all-in-one-design.md`

## Global Constraints

- Extension folder: `rrm-web-tools\all-in-one-extension\`. Name: `RRM All-in-One Helper`. Start at `"version": "0.1.0"`, and bump the patch number on every change Poll tests. It becomes `1.0.0` when all three tools are in and the old helpers are retired.
- Tool behavior is the spec. Copy tool files **as-is**. Only the specific edits each task names are allowed.
- Sources to copy, at their current versions: Video `extension\` v0.8.2, Marketing Guide `marketing-guide-extension\` v0.3.0, Training `training-extension\` v0.2.0. Never edit those source folders.
- Permissions are the union of the three manifests: `["storage","sidePanel","tabs","scripting"]`. Host permissions and content-script matches cover the four sites (www and bare) plus `https://pollrrm.github.io/*` and `file:///*` for the Video tool's web-tool bridge. Include the extension-page CSP `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`, which PDF.js needs.
- **No git commits or pushes unless Poll says so.** The tasks below end in a test run, not a commit. Never copy `all-in-one-extension\tests\` or `AGENTS.md` to `rrm-extensions`.
- Poll is non-technical. Any checkpoint asking Poll to test gives click-by-click steps in plain language.
- Never switch tools silently. An email that looks like another tool's only produces an amber note with a button.
- The Web Support Tools page (`yt-thumbnail-downloader.html`) is not changed.

## Review Focus

1. **Existing post opened for editing** (`post.php?post=123&action=edit` has no `post_type` in the URL). The tool must still be picked from the body class (`post-type-rrm_guide` etc.). Covered by Task 2 test `pickTool: edit page uses body class`.
2. **Side panel open on a non-WordPress tab** (chrome://, a Gmail tab, a closed tab). The page probe fails. The shell must show the tabs with nothing auto-picked and must not throw. Covered by Task 2 test `probe failure → no pick, no throw`.
3. **Switching tabs while a fill is running.** The hidden tool must keep running. Iframes are hidden, never removed or reloaded. Covered by Task 2 test `switching keeps the same iframe element`.
4. **An ambiguous email** that has labels from two tools (e.g. a Guide email that mentions "Video Link"). No switch suggestion on a tie. Covered by Task 3 test `classifyEmail: tie → null`.
5. **Old Video helper still installed, and the Blog helper also installed.** The Blog helper marks the page with `rrm-blog-ext-installed`, which must **not** count as the old Video helper. Covered by Task 6 test `blog helper marker is not the old Video helper`.

---

### Task 1: Extension skeleton, site-modes table, test harness

**Files:**
- Create: `all-in-one-extension/manifest.json`, `all-in-one-extension/background.js`, `all-in-one-extension/icons/` (copy `training-extension/icons/*`)
- Create: `all-in-one-extension/shared/site-modes.js`
- Create: `all-in-one-extension/tests/package.json` (jsdom only), `all-in-one-extension/tests/run-all.js`, `all-in-one-extension/tests/site-modes.test.js`

**Interfaces:**
- Produces, in `shared/site-modes.js` (plain script, no modules; defines globals):
  - `const RRM_SITES`, an array of `{ id, host, label }`. Ids: `rrm` (`ringringmarketing.com`), `rrmathome` (`rrmathome.com`), `scmm` (`seniorcaremarketingmax.com`), `hospice` (`hospicehavenmarketing.com`).
  - `const RRM_SITE_MODES = { rrm: {video:'new', guide:'new', training:'new'}, rrmathome: {…all 'old'}, scmm: {…'old'}, hospice: {…'old'} }`
  - `function rrmSiteForHost(hostname) -> site object | null`. This strips the leading `www.` and matches the exact host or a subdomain.
  - `function rrmSiteMode(siteId, tool) -> 'new' | 'old'`, where tool ∈ `'video'|'guide'|'training'`. Unknown site or tool → `'old'`.
- Produces `tests/run-all.js`. It runs every `*.test.js` in `tests/`, passing the extension root as `process.argv[2]`. It prints each file's `N passed, M failed` line and exits 1 if any file fails.
- `manifest.json`: `side_panel.default_path = "shell.html"`, `background.service_worker = "background.js"`. No content scripts yet; the tasks that move each tool in add them. `background.js` is the same as `training-extension/background.js` (open the panel on toolbar click).

- [ ] **Step 1: Write `tests/site-modes.test.js`.** It loads `shared/site-modes.js` into a jsdom window via `eval` and asserts:
  - `rrmSiteForHost('www.ringringmarketing.com').id === 'rrm'`
  - `rrmSiteForHost('rrmathome.com').id === 'rrmathome'`
  - `rrmSiteForHost('evil-ringringmarketing.com.example') === null`
  - `rrmSiteMode('rrm','guide') === 'new'`
  - `rrmSiteMode('scmm','training') === 'old'`
  - `rrmSiteMode('nope','video') === 'old'`
- [ ] **Step 2:** Run `cd all-in-one-extension/tests && npm install && node run-all.js ..`. Expected: FAIL (file not found / not defined).
- [ ] **Step 3:** Implement `shared/site-modes.js`, `manifest.json`, `background.js`, icons and `run-all.js`.
- [ ] **Step 4:** Run `node run-all.js ..`. Expected: `site-modes.test.js: 6 passed, 0 failed`, exit 0.

### Task 2: Shell panel: tabs, iframes, tool picker

**Files:**
- Create: `all-in-one-extension/shell.html`, `all-in-one-extension/shell.js`, `all-in-one-extension/tools/placeholder.html`
- Test: `all-in-one-extension/tests/shell.test.js`

**Interfaces:**
- Consumes: `rrmSiteForHost`, `rrmSiteMode` (Task 1).
- Produces, in `shell.js`:
  - `const TOOLS`, an array of `{ id: 'video'|'guide'|'training', label, page, enabled }`. Pages: `tools/video/sidepanel.html`, `tools/guide/sidepanel.html`, `tools/training/sidepanel.html`. All `enabled:false` until each tool's task flips them. Disabled tools show a greyed tab labelled "coming soon" and never load an iframe.
  - `const POST_TYPE_TOOL = { rrm_video:'video', rrm_guide:'guide', rrm_training:'training' }`
  - `function pickTool({ url, bodyClass, lastTool }) -> toolId | null`, a pure function:
    1. Parse `url`. If its site (`rrmSiteForHost`) is unknown, or the path isn't `/wp-admin/post.php` or `/wp-admin/post-new.php`, return `null`.
    2. Take the post type from the URL `post_type=` param, or else from `bodyClass` matching `post-type-([a-z_]+)`. If `POST_TYPE_TOOL` has it and `rrmSiteMode(site, tool) === 'new'`, return that tool.
    3. Otherwise return `lastTool` if it is an enabled tool, else `null`.
    - Disabled tools are never returned.
  - `async function probeActiveTab() -> { url, bodyClass } | null`. It uses `chrome.tabs.query({active:true,currentWindow:true})`, then `chrome.scripting.executeScript` returning `document.body.className`. Any error returns `{ url, bodyClass:'' }` if the URL is known, else `null`. It never throws.
  - `function showTool(toolId)`. It creates the tool's iframe on first show: `allow="clipboard-read; clipboard-write"`, full panel height, no border. On later calls it only toggles `hidden` on the existing iframes and never re-creates or reloads one. It marks the active tab and saves `lastTool` per site to `chrome.storage.local` key `aio_lastTool` (`{ [siteId]: toolId }`).
  - `async function autoPick()` runs on panel open, on `chrome.tabs.onActivated`, and on `onUpdated` with `status==='complete'`. It probes, calls `pickTool`, and calls `showTool` when the result differs from the current tool. When the result is `null` it leaves the current tab alone.
- Look: a dark tab bar matching the current helpers' palette (`#0f1115` background, `#8b5cf6` active underline), tabs "Video · Marketing Guide · Training", with the `version` from `chrome.runtime.getManifest()` shown small at the right.
- `tools/placeholder.html`, used only until Task 4, shows the result of `chrome.tabs.query({active:true,currentWindow:true})` (the active tab's URL). It proves an iframe inside the side panel can use `chrome.tabs`.

- [ ] **Step 1: Write `tests/shell.test.js`.** It loads `shared/site-modes.js` then `shell.js` into jsdom with a mocked `chrome`, with TOOLS forced enabled through a test hook (`window.__aioTest = true` → `shell.js` exposes `{ pickTool, showTool, TOOLS }` on `window.__aio` and doesn't auto-run). Tests:
  - `pickTool: new-post url` → `pickTool({url:'https://www.ringringmarketing.com/wp-admin/post-new.php?post_type=rrm_guide', bodyClass:'', lastTool:null}) === 'guide'`
  - `pickTool: edit page uses body class` → `url:'https://ringringmarketing.com/wp-admin/post.php?post=9&action=edit', bodyClass:'wp-admin post-type-rrm_training'` → `'training'`
  - `pickTool: old site uses lastTool` → rrmathome post-new, `lastTool:'video'` → `'video'`
  - `pickTool: old site, no lastTool` → `null`
  - `pickTool: non-WP url` → `url:'https://mail.google.com/'` → `null`
  - `pickTool: RRM Blog post (post_type=post) uses lastTool, not a CPT` → with `lastTool:'guide'` → `'guide'`
  - `probe failure → no pick, no throw`: `chrome.tabs.query` rejects, and `autoPick()` resolves with no tool shown and no exception
  - `switching keeps the same iframe element`: `showTool('guide'); const f = iframe; showTool('video'); showTool('guide')`. The guide iframe `=== f`, and the video iframe is `hidden`.
  - `lastTool saved per site`: after `showTool('training')` on a mocked rrmathome tab, `chrome.storage.local.set` received `{aio_lastTool:{rrmathome:'training'}}`
- [ ] **Step 2:** Run `node run-all.js ..`. Expected: shell tests FAIL.
- [ ] **Step 3:** Implement `shell.html`, `shell.js` and `tools/placeholder.html`. Temporarily point the Training tab at the placeholder page with `enabled:true`.
- [ ] **Step 4:** Run `node run-all.js ..`. Expected: all pass.
- [ ] **Step 5: Poll smoke check (2 minutes).** Load `all-in-one-extension` unpacked in Chrome (`chrome://extensions` → Developer mode → Load unpacked). Open any RRM wp-admin tab and click the extension icon. Expected: the tab bar shows, and the Training tab shows that page's address. **If the address does not show, stop.** The iframe approach doesn't work in the side panel, and the plan must be revised before going further.

### Task 3: "This looks like a different tool's email" note

**Files:**
- Modify: `all-in-one-extension/shell.js`, `all-in-one-extension/shell.html`
- Test: `all-in-one-extension/tests/classify.test.js`

**Interfaces:**
- Produces:
  - `function classifyEmail(text) -> 'video'|'guide'|'training'|null`. It counts the distinct label hits per tool, case-insensitive, at a line start (allowing a leading `<strong>`/`<b>` from rich paste):
    - guide: `lead magnet title:`, `aws link:`, `subheading:`
    - training: `short description:`, `date of ws`, `yt link:`
    - video: `destination link:`, `video link:`, `video title:`
    - It returns the single tool with the most hits. A tie or zero hits returns `null`.
  - `function hookExtract(toolId, iframe)`. After the iframe loads, it attaches a click listener to `iframe.contentDocument.getElementById('extractBtn')`, wrapped in try/catch so it does nothing if the element is missing. On click it reads `#bulk.value`. If `classifyEmail` returns a different **enabled** tool, it shows an amber note above the iframe: "This looks like a {Label} email. [Switch to {Label}]". The button calls `showTool(other)`, waits for that iframe to load, sets its `#bulk.value` to the same text, and dispatches an `input` event. It does **not** click Extract. The note clears on the next Extract or tab switch.
  - Note styles: copy `.note`/`.note-warn` from `marketing-guide-extension/sidepanel.html`.

- [ ] **Step 1: Write `tests/classify.test.js`:**
  - `classifyEmail(<the Cemetery guide email from tests/current-helpers/topic.test.js>) === 'guide'`
  - `classifyEmail('Title: X\nShort Description: Y\nYT Link: https://youtu.be/abc') === 'training'`
  - `classifyEmail('Destination Link: https://x\nVideo Link: https://youtu.be/a\nVideo Title: T') === 'video'`
  - `classifyEmail: tie → null`: `'Lead Magnet Title: A\nVideo Link: https://youtu.be/a'` → `null`
  - `classifyEmail('hello') === null`
  - `classifyEmail('<strong>AWS Link:</strong> https://x\nSubheading: s') === 'guide'`
  - A DOM test using a fake same-origin iframe document with `#bulk` and `#extractBtn`. A training email extracted in the guide tool, with training enabled, shows exactly one `.note-warn` containing `Training`. Clicking its button calls `showTool('training')`.
  - Same setup but the other tool is disabled → no note.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `node run-all.js ..`. Expected: all pass.

### Task 4: Move Training in → Poll checkpoint 1

**Files:**
- Create: `all-in-one-extension/tools/training/` containing copies of `training-extension/sidepanel.html`, `sidepanel.js` and `content-wp.js`
- Modify: the copied `tools/training/content-wp.js` (IIFE wrap only), the copied `tools/training/sidepanel.html` and `sidepanel.js` (site-modes hook only), `manifest.json`, `shell.js` (enable Training, drop the placeholder)
- Delete: `all-in-one-extension/tools/placeholder.html`
- Test: `all-in-one-extension/tests/training-panel.test.js`, `training-paste.test.js`, `training-content.test.js`. These are ported from `tests/current-helpers/panel.test.js`, `paste.test.js` and `content.test.js`.

**Interfaces:**
- Consumes: `rrmSiteMode` (Task 1), `TOOLS` (Task 2).
- Allowed edits to copied files:
  - `content-wp.js`: add the first line `(() => {` and the last line `})();`. Nothing else.
  - `sidepanel.html`: add `<script src="../../shared/site-modes.js"></script>` before `sidepanel.js`.
  - `sidepanel.js`: in `NICHES`, each RRM entry's `rrmTraining: true` becomes `rrmTraining: rrmSiteMode('rrm','training') === 'new'`.
- `manifest.json`: add a content-script entry with the same `matches` as `training-extension/manifest.json`, `js: ["tools/training/content-wp.js"]` and the same `run_at`.
- Ported tests change only:
  - the file paths (`EXT + '/tools/training/…'`);
  - evaluating `shared/site-modes.js` before `sidepanel.js`;
  - script-strip regexes, which must strip all `<script src=…>` tags.
  - All original assertions are kept unchanged.

- [ ] **Step 1:** Port the three tests. Run them. Expected: FAIL (files missing).
- [ ] **Step 2:** Copy the files, make the allowed edits, update the manifest and enable Training.
- [ ] **Step 3:** Run `node run-all.js ..`. Expected: all pass. The ported Training checks total 59, the same as against the original helper. Confirm by running `node ../../tests/current-helpers/panel.test.js ../../training-extension` etc. and comparing the counts.
- [ ] **Step 4:** Bump the version to `0.1.1`.
- [ ] **Step 5: CHECKPOINT 1 (Poll tests; don't continue until Poll says OK).** Give Poll these steps:
  1. Reload the all-in-one at `chrome://extensions`.
  2. On RRM, open **Trainings → Add New** and the side panel. The Training tab is picked automatically.
  3. Paste a training email, Extract, paste a picture and click Fill This Post. Check the title, Industries, recording link, body, date and picture.
  4. Repeat on one old-style site's New Post page (pick the Training tab by hand) and check the post + page + button as before.
  5. Do **not** publish test posts. Delete the drafts afterwards.
  - The old Training helper can stay installed during this test.

### Task 5: Move Marketing Guide in → Poll checkpoint 2

**Files:**
- Create: `all-in-one-extension/tools/guide/` containing copies of `marketing-guide-extension/sidepanel.html`, `sidepanel.js`, `content-wp.js`, `pdf.min.js`, `pdf.worker.min.js` and `version-badge.js`
- Modify: the copied `content-wp.js` (IIFE wrap only), the copied `sidepanel.html` and `sidepanel.js` (allowed edits below), `manifest.json`, `shell.js` (enable Guide)
- Test: `tests/guide-topic.test.js`, `guide-cover.test.js`, `guide-fillcover.test.js`, `guide-guide.test.js`. These are ported from `tests/current-helpers/topic`, `cover`, `fillcover` and `guide`.

**Interfaces:**
- Allowed edits to copied files:
  - `content-wp.js`: IIFE wrap as in Task 4.
  - `sidepanel.html`: add `<script src="../../shared/site-modes.js"></script>` before `sidepanel.js`.
  - `sidepanel.js` line ~770: `chrome.runtime.getURL('pdf.worker.min.js')` → `chrome.runtime.getURL('tools/guide/pdf.worker.min.js')`.
  - `sidepanel.js` `SITES`: the rrm entry's `rrmGuide: true` → `rrmGuide: rrmSiteMode('rrm','guide') === 'new'`.
- `manifest.json`: add a content-script entry with the same `matches` and `run_at` as `marketing-guide-extension/manifest.json`, `js: ["tools/guide/content-wp.js"]`. The CSP is already in place (Task 1).
- Ported tests follow the same rules as Task 4. The counts must match the originals: topic 20, fillcover 11, cover 3, guide 26.

- [ ] **Step 1:** Port the tests. Run them. Expected: FAIL.
- [ ] **Step 2:** Copy the files, make the allowed edits, update the manifest and enable Guide.
- [ ] **Step 3:** Run `node run-all.js ..`. Expected: all pass, with counts matching the originals.
- [ ] **Step 4:** Add a `tests/isolation.test.js`. It evaluates **both** `tools/training/content-wp.js` and `tools/guide/content-wp.js` into the same jsdom window, with a mocked `chrome.runtime.onMessage` that collects listeners. It asserts that evaluation doesn't throw (no duplicate top-level names), that `RRM_TRAINING_FILL_POST` gets an async response only from the training listener, and that `RRM_GUIDE_FILL_POST` gets one only from the guide listener. Run it. Expected: pass. (Before the IIFE wrap it would throw `Identifier 'pendingPicture' has already been declared`. Check this once by temporarily evaluating the unwrapped originals.)
- [ ] **Step 5:** Bump the version to `0.1.2`.
- [ ] **Step 6: CHECKPOINT 2 (Poll tests).** Same pattern as checkpoint 1:
  1. RRM **Marketing Guides → Add New**: the Guide tab is picked automatically.
  2. Paste the email. The topic is auto-detected.
  3. Click Fill This Post. Check the fields and the PDF cover as the featured image.
  4. Try a training email pasted into the Guide tab. An amber "looks like a Training email" note appears, and Switch moves the text over.
  5. Check one old-style site's guide post + thank-you page.
  - Then ask Poll whether the all-in-one should go on the team portal now (Task 7 Step 1) or after Video.

### Task 6: Move Video in, with step-aside protection → Poll checkpoint 3

**Files:**
- Create: `all-in-one-extension/tools/video/` containing copies of `extension/sidepanel.html`, `sidepanel.js`, `content-wp.js` and `content-tool.js`. Copy `vendor/` only if `grep -n "vendor/" extension/*.html extension/*.js` shows it's referenced. Today it isn't.
- Modify: the copied `content-wp.js` (IIFE wrap), the copied `content-tool.js` (step-aside, below), the copied `sidepanel.html` and `sidepanel.js` (site-modes hook), `manifest.json`, `shell.js` (enable Video)
- Test: `tests/video-tool-bridge.test.js`, `tests/isolation.test.js` (extend)

**Interfaces:**
- Allowed edits to copied files:
  - `content-wp.js`: IIFE wrap. Its top-level `rrm_pending` reader stays. It now reads the all-in-one's own storage, which is separate from the old helper's.
  - `sidepanel.html`: add the `site-modes.js` script tag.
  - `sidepanel.js` `NICHES.rrm`:
    - `newPostUrl` is `…/post-new.php?post_type=rrm_video` when `rrmSiteMode('rrm','video') === 'new'`, else `…/post-new.php`;
    - `categories` is `['Funeral']` when new, else `['Funeral','Videos']`.
  - `content-tool.js`:
    - The page marker meta gets the extra attribute `data-rrm-aio="1"`. The name stays `rrm-ext-installed`, so the Web Support Tools page still lights up its buttons when only the all-in-one is installed. The `rrm-ext-ready` event still fires.
    - New function `oldVideoHelperPresent() -> boolean`: `!!document.querySelector('meta[name="rrm-ext-installed"]:not([data-rrm-aio])')`. It is checked **at click time**, since the scripts' load order is not guaranteed.
    - In the `RRM_SEND_TO_WP` handler, if `oldVideoHelperPresent()`, it does not write `rrm_pending`, does not `window.open`, and calls `showOldHelperBanner()`. Otherwise it behaves exactly as before.
    - New function `showOldHelperBanner()` inserts one fixed banner at the top of the page (id `rrm-aio-old-helper-banner`, amber, dismissible ×) with the exact text: "Old RRM WP Helper is still installed — please remove it at chrome://extensions. (It made this post; the All-in-One stepped aside to avoid a duplicate.)" Repeated clicks reuse the same banner.
- `manifest.json`:
  - add the Video content-script entries with the same `matches`/`run_at` as `extension/manifest.json`;
  - `js` paths are `tools/video/content-tool.js` and `tools/video/content-wp.js`.

- [ ] **Step 1: Write `tests/video-tool-bridge.test.js`.** It runs jsdom on an empty page and evaluates the copied `content-tool.js` with mocked `chrome.storage.local.set` (calls the callback) and `window.open` spies.
  - `alone: posts once` — `window.postMessage({type:'RRM_SEND_TO_WP', target:'rrm', payload:{a:1}}, '*')`. Then `set` is called once with `rrm_pending.target==='rrm'`, `open` is called once with the rrm_video URL, and there is no banner.
  - `old helper present: steps aside` — add `<meta name="rrm-ext-installed" content="1">` (no data attribute) and post. Then `set` and `open` are not called, and exactly one `#rrm-aio-old-helper-banner` exists, containing `Old RRM WP Helper is still installed`.
  - `repeated clicks: one banner` — post twice → one banner.
  - `blog helper marker is not the old Video helper` — add only `<meta name="rrm-blog-ext-installed">` and post → it posts normally (`set` and `open` called once).
  - `own marker present` — after load, `meta[name="rrm-ext-installed"][data-rrm-aio="1"]` exists.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Copy the files, make the allowed edits, update the manifest and enable Video. Extend `isolation.test.js` to evaluate all three `content-wp.js` files together. It passes if nothing throws, and `RRM_FILL_POST` is answered only by the video listener.
- [ ] **Step 4:** Run `node run-all.js ..`. Expected: all pass.
- [ ] **Step 5:** Bump the version to `0.2.0`.
- [ ] **Step 6: CHECKPOINT 3 (Poll tests).**
  1. With the **old Video helper still installed**, click Send to WP on the Web Support Tools page. Exactly one tab opens and one post is filled, by the old helper. The amber banner shows.
  2. Remove the old Video helper and click Send to WP again. One tab and one post, filled by the all-in-one, with the thumbnail as the featured image.
  3. Side panel Fill This Post on RRM **Videos → Add New**: the Video tab is picked automatically.
  4. Try one stacked all-niches email (one card per niche).
  5. Check one old-style site's video post.

### Task 7: Portal, teammate notes, docs (each part only when Poll says)

**Files:**
- Create: `all-in-one-extension/README.md`. This is for teammates, in plain words: what it does, how to install it, which old helpers to remove and when, and that the panel picks the tab for you.
- Modify: `../rrm-extensions/build.mjs` (`ORDER`, `HIDE_FROM_PORTAL`), `rrm-web-tools/AGENTS.md`, `C:\Users\sunne\.claude\projects\C--Users-sunne\memory\rrm-all-in-one-helper.md`

- [ ] **Step 1 (when Poll says "put it on the portal"):**
  1. Copy `all-in-one-extension\`, minus `tests\`, to `rrm-extensions\all-in-one-extension\`.
  2. Add `'all-in-one-extension'` to the top of `ORDER` in `build.mjs`.
  3. Run `node build.mjs` in `rrm-extensions`. Expected: it completes, and the output lists the all-in-one.
  4. Commit only these paths, and only if Poll said to. Push only if Poll said to.
- [ ] **Step 2 (when Poll confirms all three tools on real posts and says to retire the old ones):**
  1. Add `'extension'`, `'marketing-guide-extension'` and `'training-extension'` to `HIDE_FROM_PORTAL`. The folders stay in git.
  2. Bump the version to `1.0.0` and re-sync.
  3. Run `node build.mjs`. Expected: the old three are absent from the output.
- [ ] **Step 3: DOX pass.**
  1. Update `rrm-web-tools/AGENTS.md`: add `all-in-one-extension\` to Ownership and a Local Contracts line, covering the iframe-per-tool and IIFE rules, "copy tools as-is", step-aside, site-modes, and `tests\run-all.js` under Verification.
  2. Remove the "not built yet" note.
  3. Update the memory file.
- [ ] **Step 4:** Run `node run-all.js ..` one final time. Expected: all pass.
