=== Loaf – Meeting List PDF Generator ===
Tags: meeting list, bmlt, pdf, narcotics anonymous, bread
Requires at least: 6.0
Requires PHP: 7.4
Stable tag: 1.0.16
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Printable BMLT meeting lists as PDF, built from a link. A from-scratch, Bread-compatible rebuild that needs no mPDF.

== Description ==

* Builds a PDF meeting list from a BMLT root server: quad-fold, tri-fold, half-fold booklet, full page, flyer and pocket layouts.
* The PDF is made in the visitor's browser (jsPDF and DejaVu fonts), so the server needs no PDF library, no temp folder and no extra memory.
* The link either downloads a published PDF file or builds a fresh one, your choice per meeting list.
* Bread compatible: reads Bread's saved settings, answers the same ?current-meeting-list=N links and [bread_button] shortcode, and imports and exports the same JSON files.
* Several meeting lists per site, each with its own link.

== Installation ==

1. Upload the plugin zip under Plugins > Add New > Upload Plugin and activate it.
2. If Bread is installed, deactivate Bread. Your Bread settings are shared and stay as they are.
3. Open Loaf Meeting Schedule in the admin menu.

== Links and shortcodes ==

* `/?current-meeting-list=1` builds and shows meeting list 1. Add `&download=1` to download it straight away, or `&nocache=1` to skip the published file.
* `/?export-meeting-list=1` downloads the settings as JSON (blocked for protected lists).
* `[bread_button current_meeting_list="1" label="Meeting list"]` and `[loaf_link current_meeting_list="1" download="1"]`.
* `[loaf_setup_helper]` shows a step-by-step form that makes a settings file (config.json) for people who don't write code.

== Frequently Asked Questions ==

= Why is the PDF made in the browser? =
It removes the heaviest part of Bread (mPDF) and works on any host. An editor can still save a generated PDF on the server ("Save as the published PDF") so visitors simply download a file.

= Images on another site are missing =
Images from other sites are fetched through the plugin, but only images that the meeting list settings use. Upload logos to your Media Library for the best result.
