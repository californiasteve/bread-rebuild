# Bread rebuild: Loaf meeting list generator

A from-scratch rebuild of the [Bread](https://github.com/bmlt-enabled/bread) WordPress plugin, which makes printable PDF meeting lists from a BMLT root server.

* **No mPDF.** The PDF is laid out and written in the visitor's browser (jsPDF + DejaVu fonts). The browser does the page layout, and the engine copies every word, line, box and image into a vector PDF, so text stays sharp and selectable.
* **Download or generate.** The meeting list link either serves a published PDF file or builds a fresh one, set per meeting list.
* **Bread compatible.** Same settings storage, same links (`?current-meeting-list=N`, `?export-meeting-list=N`), same `[bread_button]` shortcode, same JSON import/export format, same templates and shortcodes.
* **Standalone app.** The same engine runs as a static web app for Wix, Google Sites and any low-cost host, with an editor for the settings.

## What's in the repository

| Folder | What it is |
| --- | --- |
| `engine/` | The shared engine (source of truth): settings, BMLT access, content, layout and PDF writer, and the viewer page. |
| `wordpress/loaf-meeting-list/` | The WordPress plugin. |
| `standalone/` | The static app: `index.html` (meeting list page), `editor.html` (settings editor). |
| `test/` | Browser test harness with made-up BMLT data. |
| `build.sh` | Copies `engine/` into the plugin and the app and builds `dist/*.zip`. |

`wordpress/loaf-meeting-list/assets/engine/` and `standalone/engine/` are copies made by `build.sh`. They are committed so each folder works as downloaded. Edit `engine/` and run `./build.sh`.

## WordPress plugin

1. Run `./build.sh` (or use a release zip) and upload `dist/loaf-meeting-list.zip` under Plugins > Add New > Upload Plugin.
2. Deactivate Bread if it is installed. Loaf uses Bread's own settings (`bmlt_meeting_list_settings`, `bmlt_meeting_list_options`, `bmlt_meeting_list_options_N`), so nothing has to be moved and you can switch back.
3. Open **Loaf Meeting Schedule** in the admin menu.

Links and shortcodes:

* `/?current-meeting-list=1` opens meeting list 1. `&download=1` downloads straight away, `&nocache=1` skips the published file, `&custom_query=…`, `&service_bodies=1,2` and `&querystring_custom_N=…` work as in Bread.
* `/?export-meeting-list=1` downloads the settings JSON (blocked for password-protected lists, like Bread).
* `[bread_button current_meeting_list="1" label="Meeting list"]`, `[loaf_button …]`, `[loaf_link current_meeting_list="1" download="1"]`.

Download or generate: under **Link and PDF**, choose "build fresh every time" or "serve the published PDF file". An editor publishes a file by opening the link and clicking **Save as the published PDF**; it is stored in `wp-content/uploads/loaf/`. The Bread "cache time" (hours) decides when a published file is treated as out of date.

REST endpoints (`/wp-json/loaf/v1/…`): `bmlt/{id}` is a fallback BMLT proxy limited to the configured server and to read-only switchers; `image/{id}` fetches images the configuration itself uses (for logos on other sites without CORS); `pdf/{id}` stores a published PDF (editors only); `server` is an admin helper for testing a server and picking service bodies.

## Standalone app (Wix, Google Sites, static hosting)

1. Open `standalone/editor.html` from any web server (or from the hosted copy), import your Bread or Loaf JSON, adjust it, and click **Export JSON**.
2. Save the file as `standalone/config.json` and upload the `standalone` folder to a static host: GitHub Pages, Netlify, Cloudflare Pages or shared hosting.
3. Link to `…/standalone/index.html` from your site. On Wix, add a Button with a web address link that opens in a new window; on Google Sites, use Insert > Button. Add `?download=1` to download straight away, or `?config=other.json` to use another settings file.

No host at all? In the editor, **Publish / embed > Download single-file page** makes one HTML file with everything inside (fonts load from jsDelivr).

The app talks to the BMLT server with JSONP, which every BMLT root server supports, so it works from any domain. Images in the settings must be on a site that allows cross-origin reads (or be uploaded next to the app).

## How the engine maps Bread

| Bread (mPDF) | Loaf |
| --- | --- |
| `SetColumns`, `<columnbreak>`, `<pagebreak>` | Own column/page flow measured in the browser; `[new_column]`, `[page_break]`, `[page_break no_page_number]`, `[start_page_numbers]` |
| Half-fold booklet imposition, flyer (3-up), pocket (2-up), full-page booklet padding | Same page orders (`get_booklet_pages` logic) drawn onto the printed sheets |
| Meeting templates (`time`, `group`, `[field]`, legacy synonyms), `wpautop`, clean-up regexes | Ported one-for-one |
| Headings by weekday, city, county, borough, state, service body, user-defined; `(cont)` headings | Ported |
| Format legends, `[service_body_N_*]`, `[month_lower_xx]`, `[date]`, `[meeting_count]`, `[QRCode]`, `[additional_meetinglist]` | Ported |
| Page header, footers with `{PAGENO}`, watermark, column lines, PDF protection | Supported |
| DejaVu and core PDF fonts | DejaVu Sans/Serif Condensed and Sans Mono embedded (subset); Helvetica/Times/Courier for small Latin-only files |

Not carried over: mPDF logging options (`logging`, `packTabledata`, `simpleTables`, `colorspace`) are kept in the settings for compatibility but have no effect; `time_zone` conversion is not implemented; right-to-left (Farsi) text is drawn without Arabic shaping.

## Tests

```
npm i puppeteer-core            # once
python3 -m http.server 8765     # from the repository root
node test/run-engine.js test/sample-config.json /tmp/out.pdf '{"page_fold":"half"}'
python3 test/pdf-to-png.py /tmp/out.pdf /tmp/out    # needs pypdfium2
```

`test/mockdata.js` provides made-up meetings, formats and service bodies, so no BMLT server is needed.

## License

GPL-2.0-or-later. Bundled: jsPDF (MIT), qrcode-generator (MIT), DejaVu fonts (free license, see `engine/fonts/LICENSE-DejaVu.txt`).
