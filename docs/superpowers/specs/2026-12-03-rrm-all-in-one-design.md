# RRM All-in-One Helper — design

Date: 2026-12-03 · Owner: Poll (non-technical; Claude writes the code) · Status: draft for approval

## Intent and why

Teammates use the RRM posting helpers only when Poll is away and they're covering. Today that means three
separate Chrome extensions (Video Posting Helper, Marketing Guide Helper, Training Helper), each with its own
side panel, version and download. Occasional users forget which helper does what and drift onto old versions.

One extension, **RRM All-in-One Helper**, replaces those three. It opens to the right tool for the editor page
you're on, so a covering teammate never has to think about which helper to use. It also gives one place to
change when SCMM and rrmathome get their own revamp (planned, no timeline).

## Goals

- One extension with three tools: **Video**, **Marketing Guide**, **Training**.
- Works on all four sites the current helpers support, in their current state:
  - `ringringmarketing.com` (RRM): revamped custom post types `rrm_video`, `rrm_guide`, `rrm_training`.
  - `rrmathome.com`, `seniorcaremarketingmax.com` (SCMM), `hospicehavenmarketing.com` (Hospice): standard
    posts + categories + WPBakery companion pages + popmake buttons.
- **Each tool behaves exactly as its current helper does.** Same email paste, same Extract/Fill buttons, same
  automatic pictures (YouTube thumbnail, pasted training picture, PDF cover), same on-page checklist, same
  warnings and guards. Teammates who used the old helpers relearn nothing.
- **Picks the tool automatically** where it can (see Tool selection), with tool tabs always visible as a
  manual override.
- **Per-site "old way / new way" switch** per content type, kept in one config table, so a future SCMM or
  rrmathome revamp is mainly flipping that site's switch plus mapping its new fields.
- Shared mechanisms written once (featured-image upload, Industries ticking, progress checklist, page guards,
  version badge) instead of copied per helper.

## Non-goals

- Newsletter → WordPress, Blog Helper, Blog batch: Poll's own scheduled work; they stay separate extensions.
  May join later as a separate decision.
- Promo Helper: stays separate.
- No new posting features. Behavior changes during the move only where the old helpers' behavior can't
  coexist (noted below).
- No support yet for the future SCMM/rrmathome revamp itself — only the switch that makes it easy.

## Anti-goals (a failure even if it technically works)

- **Duplicate posts or double fills**, e.g. two extensions both reacting to one "Send to WP" click.
- A bug in one tool stopping the other tools from working.
- A big-bang switch where the old helpers are retired before the new one has been used on real posts.
- Teammates having to learn a different workflow.

## Constraints

- Chrome MV3 side-panel extension, plain JS, no build step (same as the current helpers).
- Live copy edited in `Documents\GitHub\rrm-web-tools\all-in-one-extension\` (this repo); distributed through
  `Documents\GitHub\rrm-extensions` (team portal https://rrm-extensions.pages.dev, auto-rebuilds on push) under
  the same folder name, without `AGENTS.md`/`tests\`. Commit only this extension's files; push only when Poll
  says so; bump `manifest.json` version on every shipped change. (See `rrm-web-tools\AGENTS.md`.)
- Field mapping for the RRM revamp: `Documents\Claude\rrm-site-revamp-post-types.md`.
- Source behavior to preserve lives in the current helpers (all in this repo):
  - Video: `extension\` (v0.8.2, incl. underscore-id fix and stacked all-niches email parsing) — `sidepanel.js`, `content-wp.js`, `content-tool.js`, `background.js`.
  - Marketing Guide: `marketing-guide-extension\` (v0.3.0) — plus `pdf.min.js`, `pdf.worker.min.js`,
    `version-badge.js`; needs the `'wasm-unsafe-eval'` extension-page CSP.
  - Training: `training-extension\` (v0.2.0).
  - Per-tool behavior summaries: `rrm-web-tools\AGENTS.md` Local Contracts.
- All content scripts of one extension share **one isolated world** per page. The three current
  `content-wp.js` files declare overlapping top-level names (`pendingPicture`, `tickIndustry`,
  `awaitPictureStep`, …) and would collide if loaded together. Each tool's page code must be namespaced, and
  messages routed by their existing type names.

## Decided

### Tool selection (in this order)

1. **RRM editor page** → tool from the post type (`post_type=` in the URL or `post-type-rrm_*` body class):
   `rrm_video` → Video, `rrm_guide` → Marketing Guide, `rrm_training` → Training.
2. **Old-style sites** (all use a plain New Post page, so the page can't tell) → open to the last tool used on
   that site; tabs let the user switch.
3. **Pasted email** that clearly belongs to another tool (e.g. "Lead Magnet Title:/AWS Link:" = Marketing
   Guide while the Training tab is open) → non-blocking amber note offering to switch. Never switches silently.
4. Not a WordPress editor page → tabs shown, nothing auto-picked.

Tool tabs are always visible at the top of the panel.

### Video tool and the Web Support Tools page

The Video helper also listens on the RRM Web Support Tools page (`pollrrm.github.io`, `content-tool.js`) for
"Send to WP" clicks and opens + fills the right New Post page. **If the old Video helper and the all-in-one
both have that listener installed, one click opens two tabs and fills two posts.** Therefore:

- The all-in-one ships **without** the Web Support Tools listener until the Video tool moves in.
- The Video tool moves in last, and the old Video helper is retired (removed from the portal; teammates told
  to remove it from Chrome) at the same time the Video-enabled all-in-one is installed. The release notes and
  portal entry must say this plainly.
- **Decided by Poll (2026-12-03): the all-in-one steps aside when the old Video helper is still installed.**
  Teammates may miss the removal step, so instructions alone aren't enough. The all-in-one marks its own
  presence on the Web Support Tools page distinctly from the old helper's `rrm-ext-installed` marker. When a
  "Send to WP" click arrives and the old helper's marker is present, the all-in-one does nothing with that
  click (the old helper makes the one post) and shows a clear on-page banner: "Old RRM WP Helper is still
  installed — please remove it." Never two posts, never blocked, and the banner nags until it's removed.
  The Web Support Tools page itself (`yt-thumbnail-downloader.html`) is **not** changed.
- Same principle for safety in steps 2–3: Training and Marketing Guide never auto-fill on their own, so the
  old and new helpers can sit side by side without double fills.

### Build order and rollout (each step reversible)

1. Shell: panel with tabs, tool selection, site config table with the old-way/new-way switch, shared
   mechanisms, version badge. No tools yet beyond a placeholder.
2. Training tool moved in. Poll tests on real RRM + one old-style site. Old Training helper stays installed
   meanwhile (no shared listeners, so both can coexist).
3. Marketing Guide tool moved in. Same testing. Old helper stays meanwhile.
4. Video tool moved in, including the Web Support Tools listener; old Video helper retired the same day.
5. After Poll confirms all three on real posts: Training and Marketing Guide helpers removed from the portal
   (folders stay in git history; restoring = re-adding them).

The all-in-one goes on the portal only when Poll says so (likely after step 3 or 4).

### Isolation

- Each tool's panel code loads and runs on its own; if one throws during load, its tab shows an error and the
  other tabs keep working.
- Each tool's page-side code runs inside its own namespace; a shared router hands messages to the owning tool
  by message type.

## Left to the builder

- File layout inside `all-in-one-extension\`, how shared modules are factored, naming of internal functions.
- Exact wording/visual design of the tabs and notes, following the current helpers' dark side-panel style.
- The email-recognition rules for step 3 of tool selection.
- Whether "last tool used" is per site or global (my call: per site).
- Versioning: start at 0.1.0; 1.0.0 when all three tools are in and the old helpers are retired (my call).
- Automated tests: jsdom tests per tool in `rrm-web-tools\all-in-one-extension\tests\` (not synced to the
  portal), porting the checks used for the current helpers (Training 59, Marketing Guide topic/cover/fill),
  saved in `rrm-web-tools\tests\current-helpers\` (jsdom; each takes the extension folder as its argument).
  Existing behavior is the spec; tests should prove each tool fills the same fields the old helper did.
- Permissions/host list: the union of the three current manifests.
