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
| `standalone/` | The static app: `index.html` (meeting list page), `setup.html` (step-by-step setup helper), `editor.html` (full settings editor). |
| `test/` | Browser test harness with made-up BMLT data. |
| `build.sh` | Copies `engine/` into the plugin and the app and builds `dist/*.zip`. |

`wordpress/loaf-meeting-list/assets/engine/` and `standalone/engine/` are copies made by `build.sh`. They are committed so each folder works as downloaded. Edit `engine/` and run `./build.sh`.

## Installation

### Get the files

Every [release](https://github.com/californiasteve/bread-rebuild/releases/latest) has two ready-made zips:

* **`loaf-meeting-list.zip`**, the WordPress plugin ([direct download](https://github.com/californiasteve/bread-rebuild/releases/latest/download/loaf-meeting-list.zip))
* **`loaf-standalone.zip`**, the standalone app for Wix, Google Sites and static hosting ([direct download](https://github.com/californiasteve/bread-rebuild/releases/latest/download/loaf-standalone.zip))

If a release has no zips yet, use **Code > Download ZIP** on the repository page and unzip it. The plugin is the folder `wordpress/loaf-meeting-list` and the standalone app is the folder `standalone`. Developers can also run `./build.sh`, which writes both zips to `dist/`.

### Install the WordPress plugin

1. In WordPress, go to **Plugins > Add New Plugin > Upload Plugin**, choose `loaf-meeting-list.zip` and click **Install Now**, then **Activate**.
   *Or* upload the `loaf-meeting-list` folder to `wp-content/plugins/` by FTP or your host's file manager, then activate it under **Plugins**.
2. If Bread is installed, deactivate it (don't delete it). Loaf reads Bread's own saved settings, so your meeting lists, links and `[bread_button]` shortcodes keep working, and you can switch back at any time.
3. Open **Loaf Meeting Schedule** in the admin menu.
   * **BMLT server** tab: type your area or region in **Find your service body**, or enter your root server URL and click **Choose from server**.
   * **Configurations and backup** tab: import Bread or Loaf `.json` files (several at once if you like). Each meeting list has a number.
4. Put the link on your site: `https://your-site/?current-meeting-list=1` (change the number for other lists), or use the shortcode `[bread_button current_meeting_list="1" label="Meeting list"]`.
5. Optional: under **Link and PDF**, choose whether the link builds a fresh PDF each time or serves a saved PDF file.

To update, upload the new zip the same way and choose **Replace current with uploaded**. Your settings are kept.

Needs WordPress 6.0 or newer and PHP 7.4 or newer. The PDF is made in the visitor's browser, so the server needs no PDF library.

### Install the standalone app (Wix, Google Sites, GitHub Pages, any static host)

The app is a few static files: `index.html` makes the meeting list, `setup.html` and `editor.html` make the settings, and `config.json` holds the settings.

1. **Make your settings.** Unzip `loaf-standalone.zip`. If you don't write code, open `setup.html`: five short steps (find your area, pick the fold, type the cover text, choose the extra page, download `config.json`). For every setting, open `editor.html` instead. In the editor, click **Import JSON** to load an export from Bread or Loaf, or fill in the tabs (start with the BMLT server tab). Click **Preview PDF** to check it, then **Export JSON**.
2. **Save the settings** as `config.json`, replacing the example file in the `standalone` folder.
3. **Put it online.** Upload the whole `standalone` folder to any host that serves plain files, such as:
   * **GitHub Pages:** add the folder to a repository and turn on Pages under **Settings > Pages**.
   * **Netlify Drop:** drag the folder onto app.netlify.com/drop.
   * **Cloudflare Pages** or your own shared hosting (FTP).
   Your meeting list is then at `https://…/standalone/index.html`.
4. **Link to it from your site.**
   * **Wix:** add a **Button**, choose **Link > Web address**, paste the `index.html` address and choose **Open in a new window**.
   * **Google Sites:** **Insert > Button**, paste the address.
   * Anything else: a normal link. Add `?download=1` to download the PDF straight away.

**No host at all?** In the editor, open **Publish / embed** and click **Download single-file page**. You get one `.html` file with the engine and settings inside (fonts load from jsDelivr), which you can upload anywhere or paste into an HTML embed block. On Wix and Google Sites, embed blocks may block downloads, so a button that links to the page is the most reliable.

**Several lists:** use `index.html?config=north.json` for another settings file. Or save **Export all meeting lists** from WordPress as `config.json` and pick a list with `index.html?current-meeting-list=2`.

The app reads the BMLT server with JSONP, which every BMLT root server supports, so it works from any domain. Images in the settings must be on a site that allows cross-origin reads, or be uploaded next to the app.

## WordPress plugin reference

Links and shortcodes:

* `/?current-meeting-list=1` opens meeting list 1. `&download=1` downloads straight away, `&nocache=1` skips the published file, `&custom_query=…`, `&service_bodies=1,2` and `&querystring_custom_N=…` work as in Bread.
* `/?export-meeting-list=1` downloads the settings JSON (blocked for password-protected lists, like Bread).
* `[bread_button current_meeting_list="1" label="Meeting list"]`, `[loaf_button …]`, `[loaf_link current_meeting_list="1" download="1"]`.
* `[loaf_setup_helper]` puts the step-by-step setup helper on any page, so people who don't write code can make a `config.json` for the standalone app (or an import file for Loaf and Bread).

Download or generate: under **Link and PDF**, choose "build fresh every time" or "serve the published PDF file". An editor publishes a file by opening the link and clicking **Save as the published PDF**; it is stored in `wp-content/uploads/loaf/`. The Bread "cache time" (hours) decides when a published file is treated as out of date.

REST endpoints (`/wp-json/loaf/v1/…`): `bmlt/{id}` is a fallback BMLT proxy limited to the configured server and to read-only switchers; `image/{id}` fetches images the configuration itself uses (for logos on other sites without CORS); `pdf/{id}` stores a published PDF (editors only); `server` is an admin helper for testing a server and picking service bodies.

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
