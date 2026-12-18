# RRM Promo Helper (browser extension)

Side-panel Chrome extension for posting promos on RRM and SCMM through the **Promo Scheduler** WordPress plugin. Paste the promo request email → it parses the fields → builds the site's house **`wsp-solo` / `wsp-dual`** promo HTML → copy it, or auto-fill a new **Promo** post (Title, Content, Promo group, and the Schedule).

Independent of the RRM Training / Blog / Video helpers (distinct message type `RRM_PROMO_FILL`).

> **New process (Dec 2026).** The revamped RRM/SCMM homepage no longer uses WPBakery promo rows. Promos are their own posts in the Promo Scheduler plugin: the plugin handles start/end scheduling natively, and a page shows a group of promos via a shortcode such as `[rrm_promo group="home-workshop"]`. This extension builds the promo HTML and fills that post. (The old WPBakery-row flow and the one-time JS scheduler snippet are gone.)

## Install (unpacked)

1. `chrome://extensions` → enable **Developer mode**.
2. **Load unpacked** → select this `promo-extension/` folder.
3. Pin it, then click the icon (sky-blue **P**) on any tab to open the side panel.

## Posting a promo

1. On RRM/SCMM, go to **Promos → Add New** (or hover an existing promo → **Duplicate This** and edit the copy).
2. Open the side panel, paste the email, click **Parse**. It auto-picks **Solo** (one workshop) or **Dual** (two) — the tabs let you switch.
3. Review the fields:
   - **Staff label** → the post Title (not shown on the site). Blank = taken from the promo title.
   - **Promo group** (default *Home workshop*), **Schedule Starts / Ends** (Pacific; leave blank to start immediately / never auto-expire).
   - Solo: Title, Date line, **Event date/time** (the machine `<time datetime>` — best-effort parse, confirm it), Description, CTA, Link, **Image URL**, width/height, speaker name, eyebrow. The Image URL is prefilled with the active site's default speaker banner (RRM `.jpg` / SCMM `.webp`) and tracks the tab's site unless you type your own.
   - **Custom image (optional):** to use a different image, paste it (click the box, <kbd>Ctrl</kbd>+<kbd>V</kbd>) or drop a file into the paste box under the URL field. It's optimized (≤1600px / ≤900 KB JPEG) and **previewed first** — nothing goes to the Media Library until you click **Upload to Media Library** on that image (so a wrong paste just gets **Remove**d, never uploaded). On upload, its URL (and size) drop into the promo; no need to upload in WP first. Dual promos have a paste box + Upload button per side. Upload just needs a **Promo editor open in some tab** (RRM/SCMM `post.php`/`post-new.php`) — it doesn't have to be the focused tab. Needs the `scripting` permission (added v0.3.0).
   - The output stays locked (Copy / Fill disabled) until the required fields are present and any typed date is valid; the panel lists what's missing.
4. Either:
   - **Copy** the HTML and paste it into the Promo's content box in **Code** view, **or**
   - with the Promo editor tab active, click **Fill**. It sets the Title, pastes the HTML into `#content` (switching to Code view and back), ticks the Promo group, sets the Schedule, and sets **"When the promo is not running" → Show nothing** for both "Before it starts" and "After it ends" (the RRM/SCMM default). Anything it couldn't set (e.g. an unrecognized Schedule field) is reported in the panel as **"set by hand"** with the value to use.
5. Review everything, set anything flagged, **Publish**, then **Clear Cache** on the promo row (the site uses Breeze cache).

The group's shortcode already sits on the page, so a published promo appears automatically during its scheduled window — no page edit.

### Recognized labels (parser)

Keyword-based and prefix-tolerant — it reads the text before each `:` and classifies it by the keyword it contains, so `Solo Headline:`, `Dual Headline:`, and `Title:` all map to the same field.

| Field | Label contains any of |
|-------|-----------------------|
| Schedule | `posting schedule`, `schedule` — accepts `August 11-19`, `July 30 - August 12, 2026`, `8/11 - 8/19`, or a single day. No year + window ended 60+ days ago → assumed next year. |
| Title | `headline`, `title` |
| Date line | `date`, `time`, `details`, `when` |
| Description | `body`, `description`, `copy` |
| Link | `link`, `url` (a line starting with `Add…` is ignored as an instruction) |
| CTA button | `cta`, `button` |

Template is **Solo** unless the email says "Dual" (or carries two links). Everything parsed is editable before you build, so an odd label just means one quick manual fix. To teach a new keyword, edit `classifyLabel()` in `sidepanel.js`.

## How the output is built

- **House markup.** Solo = `<article class="wsp-solo">` (eyebrow, h3 title, `<time>` date line, text, `wsp-btn--solo` CTA, speaker figure). Dual = `<article class="wsp-dual">` with two `wsp-dual__item`s. The CTA and the (duplicate) image link open in a new tab (`target="_blank"` + `rel="noopener noreferrer"`); the theme adds the "(opens in a new tab)" screen-reader note itself, so the generated code doesn't include an `rrmw-sr` span. The image link is `aria-hidden`. Ampersands in URLs are written `&amp;`.
- **Event `<time datetime>`** (solo) is a best-effort parse of the date line (month/day/time + a zone guess — Eastern → `-05:00`) shown as an editable field; confirm it before publishing.

## Files

| File | Role |
|------|------|
| `manifest.json` | MV3 config — side panel, host permissions, content script on `post.php` + `post-new.php` |
| `background.js` | Opens the side panel on toolbar click |
| `sidepanel.html` / `sidepanel.js` | The UI: parse → editable fields → build `wsp-solo`/`wsp-dual` HTML → copy / fill |
| `content-wp.js` | On the Promo editor: fills Title, Content, Promo group, Schedule, and "When not running" → Show nothing |

Image upload reuses the Training helper's proven path: `preparePicture()` optimizes the image, then a MAIN-world `rrmPromoUpload()` posts it through WP's own media uploader (`_wpPluploadSettings`) on the active Promo tab and returns the attachment URL (no featured-image set). Uploads are cached per `host:filename:bytes` so re-pasting the same image doesn't duplicate it.

## Status / notes

- **Solo** markup is modelled on a verified live promo. **Dual** markup is modelled from the documented class names (`wsp-dual__text` / `__media` / `__item` / `__img` / `__cta`) but has **not** been diffed against a live dual promo yet — compare before publishing a dual.
- The **Schedule** Starts/Ends fields and the **Promo group** checklist are located by their on-screen labels (the plugin's exact field ids/format weren't confirmed against a live editor when this was built). If Fill misses them, it reports the values to set by hand; once confirmed on a live Promo, the selectors/format can be locked in (`fieldsNearLabel`, `tickGroup`, `formatForField` in `content-wp.js`).
- Auto-fill works on the classic-editor `#content` source (Code view). Tests: `../tests/current-helpers/promo-panel.test.js` (parser + builders) and `promo-content.test.js` (fill), jsdom — `node promo-panel.test.js ../../promo-extension`.
- To add a third site later: add it to `host_permissions` + `content_scripts.matches` in `manifest.json` and to the `SITES` array in `sidepanel.js`.
