/*
 * Loaf setup helper: a step-by-step form that builds a meeting list settings file
 * (config.json for the standalone app, or an import file for Loaf and Bread)
 * for people who don't write code.  GPL-2.0-or-later.
 *
 * Mount: <div class="loaf-helper" data-engine="engine/"></div> and load the engine,
 * loaf-viewer.js, loaf-aggregator.js and this file.
 */
(function () {
  'use strict';

  var STORE = 'loaf-helper-v1';

  var PAPER = {
    tri: { label: 'Tri-fold', note: 'Landscape, folded in three (3 columns). Usually letter paper.', set: { page_size: 'letter', page_fold: 'tri', page_orientation: 'L' } },
    quad: { label: 'Quad-fold', note: 'Landscape, folded in four (4 columns). Usually legal paper.', set: { page_size: 'legal', page_fold: 'quad', page_orientation: 'L' } },
    half: { label: 'Booklet', note: 'Sheets folded in half into a booklet. Pages print in booklet order.', set: { page_size: 'letter', page_fold: 'half', page_orientation: 'P' } },
    full: { label: 'Full page', note: 'Plain portrait pages, 2 columns. Good for reading on screen.', set: { page_size: 'letter', page_fold: 'full', page_orientation: 'P', booklet_columns: 2 } }
  };

  // Same choices, in the same order, as Bread's "Group by".
  var SORTS = [['day', 'Weekday'], ['city', 'City'], ['group', 'Group'], ['county', 'County'], ['borough', 'Borough'],
    ['borough_county', 'Borough and county'], ['neighborhood_city', 'Neighborhood and city'], ['state', 'State and city'],
    ['weekday_area', 'Weekday and area'], ['weekday_city', 'Weekday and city'], ['weekday_county', 'Weekday and county'],
    ['user_defined', 'User defined (type the fields)']];

  // "clock|time_option|remove_space": how meeting times print. End times come from each meeting's duration_time.
  var TIMES = [
    ['12|1|0', '8:00 PM (start time)'], ['24|1|0', '20:00 (start time)'],
    ['12|2|1', '8:00PM-9:00PM (start - end)'], ['12|2|0', '8:00 PM - 9:00 PM (start - end)'],
    ['24|2|1', '20:00-21:00 (start - end)'], ['24|2|0', '20:00 - 21:00 (start - end)'],
    ['12|3|0', '8 - 9 PM (start - end, short)']
  ];

  var SIZES = { letter: 'Letter (8.5 x 11 in)', legal: 'Legal (8.5 x 14 in)', ledger: 'Ledger / Tabloid (11 x 17 in)', A4: 'A4', A5: 'A5' };

  // Starting look when there is no file to start from (matches the standalone example).
  var STARTER = {
    margin_top: 5, margin_bottom: 5, margin_left: 5, margin_right: 5, column_gap: 5,
    front_page_font_size: 10, front_page_line_height: 1.2, content_line_height: 1.1,
    custom_section_font_size: 9, custom_section_line_height: 1.1,
    sub_header_shown: 'display', header_font_size: 10, header_uppercase: true, cont_header_shown: true,
    pageheader_fontsize: 10, wheelchair_size: '15px', additional_list_sort_order: 'same'
  };
  var FIRST_TEMPLATE = 'Time | Meeting (two columns)';

  var DEFAULTS = {
    template: '',
    title: '', server: '', bodies: [], recurse: true,
    paper: 'tri', paperSize: '', fontSize: 9, sort: 'day', mainGroup: 'day', subGroup: '', lang: 'en', weekStart: '1', clock: '12', times: '',
    fpImage: '', fpImageWidth: '60', fpName: '', fpSubtitle: 'Meeting List', fpDate: true, fpHelpline: '', fpWebsite: '', fpMessage: '', fpCities: false,
    headColor: '#000000',
    addOn: false, addTitle: 'VIRTUAL MEETINGS', addBy: 'format', addFormat: '@Virtual@', addQuery: '', addSort: 'same', addLang: '', addSimple: false,
    csFormats: true, csPhones: true, csPhoneLines: 24, csNotesTitle: '', csNotes: '', csHtml: '',
    keepFront: false, keepCustom: false
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function lines(s) { return esc(s).replace(/\r?\n/g, '<br>'); }

  /* ---------- small text editor (bold, size, color, alignment, lists) ---------- */

  var RICH_TAGS = { B: 'strong', STRONG: 'strong', I: 'em', EM: 'em', U: 'u', SPAN: 'span', FONT: 'span', P: 'p', DIV: 'p', BR: 'br', UL: 'ul', OL: 'ol', LI: 'li', A: 'a', SUB: 'sub', SUP: 'sup' };
  var RICH_STYLES = ['font-size', 'color', 'background-color', 'text-align', 'font-weight', 'font-style', 'text-decoration'];
  var FONT_PT = { 1: 8, 2: 10, 3: 12, 4: 14, 5: 18, 6: 24 };

  /** Old answers were plain text; newer ones are HTML from the editor. */
  function richHtml(v) {
    v = String(v || '');
    return /<[a-z][^>]*>/i.test(v) ? v : lines(v);
  }

  /** Keeps only simple formatting, so pasted or typed content prints cleanly. */
  function cleanRich(node) {
    var out = '';
    Array.prototype.forEach.call(node.childNodes, function (n) {
      if (n.nodeType === 3) { out += esc(n.nodeValue); return; }
      if (n.nodeType !== 1) return;
      var tag = RICH_TAGS[n.tagName];
      var inner = cleanRich(n);
      if (!tag) { out += inner; return; }
      if (tag === 'br') { out += '<br>'; return; }
      var st = [];
      RICH_STYLES.forEach(function (k) { var v = n.style && n.style.getPropertyValue(k); if (v) st.push(k + ': ' + v); });
      if (n.tagName === 'FONT') {
        if (n.getAttribute('color')) st.push('color: ' + n.getAttribute('color'));
        var sz = n.getAttribute('size');
        if (sz && FONT_PT[sz]) st.push('font-size: ' + FONT_PT[sz] + 'pt');
      }
      if (n.getAttribute('align')) st.push('text-align: ' + n.getAttribute('align'));
      if (tag === 'span' && !st.length) { out += inner; return; }
      var attrs = st.length ? ' style="' + esc(st.join('; ')) + ';"' : '';
      if (tag === 'a') { var href = n.getAttribute('href') || ''; if (!/^(https?:|mailto:|tel:)/i.test(href)) { out += inner; return; } attrs += ' href="' + esc(href) + '"'; }
      if ((tag === 'p') && !inner.replace(/<br>|&nbsp;|\s/g, '')) inner = '&nbsp;';
      out += '<' + tag + attrs + '>' + inner + '</' + tag + '>';
    });
    return out;
  }

  /**
   * A contenteditable box with a toolbar. Acts like a form input for Helper.field():
   * it has .value (HTML) and fires 'input' when changed.
   */
  function richEditor(opts) {
    opts = opts || {};
    var area = h('div', { class: 'lh-rich-area', contentEditable: 'true' });
    area.setAttribute('role', 'textbox');
    area.setAttribute('aria-multiline', 'true');
    if (opts.align) area.style.textAlign = opts.align;
    var wrap = h('div', { class: 'lh-rich' });
    var saved = null;
    var keep = function () {
      var sel = window.getSelection();
      if (sel.rangeCount && area.contains(sel.getRangeAt(0).commonAncestorContainer)) saved = sel.getRangeAt(0).cloneRange();
    };
    var restore = function () {
      area.focus();
      if (saved) { var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(saved); }
    };
    var changed = function () { area.dispatchEvent(new Event('input', { bubbles: true })); };
    var cmd = function (c, v) {
      restore();
      try { document.execCommand('styleWithCSS', false, false); } catch (e) { /* old browsers */ }
      document.execCommand(c, false, v == null ? null : v);
      keep(); changed();
    };
    var btn = function (label, title, fn, cls) {
      var b = h('button', { type: 'button', class: 'lh-rich-btn' + (cls ? ' ' + cls : ''), title: title, text: label });
      b.setAttribute('aria-label', title);
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', fn);
      return b;
    };
    var size = h('select', { class: 'lh-rich-size', title: 'Text size' }, [h('option', { value: '', text: 'Size' })].concat(
      [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28].map(function (n) { return h('option', { value: String(n), text: n + ' pt' }); })));
    size.addEventListener('change', function () {
      if (!size.value) return;
      restore();
      try { document.execCommand('styleWithCSS', false, false); } catch (e) { /* ignore */ }
      document.execCommand('fontSize', false, '7');
      var made = [];
      Array.prototype.forEach.call(area.querySelectorAll('font[size="7"]'), function (f) {
        var sp = document.createElement('span');
        sp.style.fontSize = size.value + 'pt';
        while (f.firstChild) sp.appendChild(f.firstChild);
        f.parentNode.replaceChild(sp, f);
        made.push(sp);
      });
      size.value = '';
      // Keep the same words selected, so color or bold can be added next.
      if (made.length) {
        var r = document.createRange();
        r.setStartBefore(made[0]); r.setEndAfter(made[made.length - 1]);
        var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      }
      keep(); changed();
    });
    var color = h('input', { type: 'color', class: 'lh-rich-color', title: 'Text color', value: '#000000' });
    color.addEventListener('input', function () { cmd('foreColor', color.value); });
    var bar = h('div', { class: 'lh-rich-bar' }, [
      btn('B', 'Bold', function () { cmd('bold'); }, 'lh-b'),
      btn('I', 'Italic', function () { cmd('italic'); }, 'lh-i'),
      btn('U', 'Underline', function () { cmd('underline'); }, 'lh-u'),
      size, color,
      btn('Left', 'Align left', function () { cmd('justifyLeft'); }),
      btn('Center', 'Center', function () { cmd('justifyCenter'); }),
      btn('Right', 'Align right', function () { cmd('justifyRight'); }),
      btn('• List', 'Bulleted list', function () { cmd('insertUnorderedList'); }),
      btn('1. List', 'Numbered list', function () { cmd('insertOrderedList'); }),
      btn('Clear', 'Remove formatting from the selected text', function () { cmd('removeFormat'); })
    ]);
    area.addEventListener('keyup', keep);
    area.addEventListener('mouseup', keep);
    area.addEventListener('blur', keep);
    // Paste as plain text, so styles from Word or web pages don't come along.
    area.addEventListener('paste', function (e) {
      var t = (e.clipboardData || window.clipboardData).getData('text/plain');
      if (t == null) return;
      e.preventDefault();
      document.execCommand('insertText', false, t);
    });
    wrap.appendChild(bar);
    wrap.appendChild(area);
    Object.defineProperty(wrap, 'value', {
      get: function () {
        var html = cleanRich(area);
        return html.replace(/<br>|&nbsp;|<[^>]+>|\s/g, '') ? html : '';
      },
      set: function (v) { area.innerHTML = richHtml(v); }
    });
    // Helper.field() points its label at the editor.
    Object.defineProperty(wrap, 'id', { get: function () { return area.id; }, set: function (v) { area.id = v; } });
    return wrap;
  }

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (k in e && k !== 'list' && k !== 'for') { try { e[k] = v; } catch (x) { e.setAttribute(k, v); } }
      else e.setAttribute(k, v);
    });
    [].concat(kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function bar(text, color) {
    return '<table style="width: 100%;"><tbody><tr><td style="padding: 2pt; text-align: center; background-color: ' + color + ';">' +
      '<strong><span style="color: #ffffff;">' + esc(text) + '</span></strong></td></tr></tbody></table>\n';
  }

  /** The cover picture paragraph. alt="loaf-cover" lets a later upload replace it. */
  function coverImage(a) {
    return '<p style="text-align: center;"><img src="' + esc(a.fpImage) + '" alt="loaf-cover" style="width: ' + (parseInt(a.fpImageWidth, 10) || 60) + '%; height: auto;" /></p>\n';
  }

  /** Puts the picture into a front page kept from an imported file (top of the cover, after any [new_column]). */
  function withCoverImage(html, a) {
    html = String(html || '').replace(/<p[^>]*>\s*<img[^>]*alt="loaf-cover"[^>]*>\s*<\/p>\s*/i, '');
    if (!a.fpImage) return html;
    var m = /^\s*<p[^>]*>\s*\[new_column\]\s*<\/p>\s*/i.exec(html);
    return m ? m[0] + coverImage(a) + html.slice(m[0].length) : coverImage(a) + html;
  }

  /** Front page HTML from the plain answers. */
  function frontPage(a) {
    // [new_column] keeps the cover together in a column of its own on folded lists.
    var c = '<p style="text-align: center;">', out = (PAPER[a.paper] && /tri|quad/.test(PAPER[a.paper].set.page_fold) ? '<p>[new_column]</p>\n' : '') + c + '&nbsp;</p>\n';
    if (a.fpImage) out += coverImage(a);
    out += c + '<span style="font-size: 18pt;"><strong>' + (a.fpName ? esc(a.fpName) : '[service_body_1]') + '</strong></span></p>\n';
    if (a.fpSubtitle) out += c + '<span style="font-size: 13pt;">' + esc(a.fpSubtitle) + '</span></p>\n';
    if (a.fpDate) out += c + '<span style="font-size: 12pt;">[month_lower] [year]</span></p>\n';
    out += c + '&nbsp;</p>\n';
    if (a.fpHelpline) out += c + '<strong>Helpline: ' + esc(a.fpHelpline) + '</strong></p>\n';
    if (a.fpWebsite) out += c + esc(a.fpWebsite) + '</p>\n';
    if (a.fpMessage) out += c + '&nbsp;</p>\n<div style="text-align: center;">' + richHtml(a.fpMessage) + '</div>\n';
    if (a.fpCities) out += c + '&nbsp;</p>\n' + c + '<em>Meetings in:</em> [city_list]</p>\n';
    return out;
  }

  /** Custom section (formats, phone list, notes) HTML from the plain answers. */
  function customSection(a) {
    var out = '', color = a.headColor || '#000000';
    // Bread skips [additional_meetinglist] at the very start of a section, so its heading always comes first.
    if (a.addOn) out += bar((a.addTitle || 'ADDITIONAL MEETINGS').toUpperCase(), color) + '<p>[additional_meetinglist]</p>\n';
    if (a.csFormats) out += bar('MEETING FORMATS', color) + '<p>[format_codes_used_basic]</p>\n';
    if (a.csPhones) {
      var n = Math.max(1, Math.min(60, parseInt(a.csPhoneLines, 10) || 24));
      var row = '<tr>\n<td style="border-bottom-width: 1px; border-bottom-style: solid; border-bottom-color: #111111;"></td>\n</tr>\n';
      out += bar('PHONE NUMBERS', color) + '<table style="width: 100%;" cellspacing="10" cellpadding="10">\n<tbody>\n' + new Array(n + 1).join(row) + '</tbody>\n</table>\n';
    }
    if (a.csNotes) out += bar((a.csNotesTitle || 'NOTES').toUpperCase(), color) + '<div>' + richHtml(a.csNotes) + '</div>\n';
    if (a.csHtml) out += a.csHtml + '\n';
    return out;
  }

  /**
   * Reads an uploaded picture into a data: URL for the settings file.
   * PNG/JPEG under 400 KB are kept as they are; anything else (WebP, SVG, big
   * pictures) is drawn onto a canvas at most 1000 px wide and saved as PNG,
   * which every PDF viewer can show.
   */
  function prepareImage(file) {
    var type = (file.type || '').toLowerCase(), name = (file.name || '').toLowerCase();
    var ok = /^image\/(png|jpe?g|webp|svg\+xml)$/.test(type) || /\.(png|jpe?g|webp|svg)$/.test(name);
    if (!ok) return Promise.reject(new Error('Please choose a PNG, JPG, WebP or SVG picture.'));
    var read = function (f) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(new Error('The picture could not be read.')); }; r.readAsDataURL(f); }); };
    var isSvg = type === 'image/svg+xml' || /\.svg$/.test(name);
    return read(file).then(function (url) {
      if (isSvg && !/^data:image\/svg\+xml/.test(url)) url = 'data:image/svg+xml;base64,' + url.split(',')[1];
      if (/^data:image\/(png|jpe?g)/.test(url) && file.size < 400 * 1024) return url;
      return new Promise(function (res, rej) {
        var img = new Image();
        img.onload = function () {
          var w = img.naturalWidth || 1000, hgt = img.naturalHeight || 600;
          if (isSvg && w < 1000) { hgt = Math.round(hgt * 1000 / w); w = 1000; }
          var scale = Math.min(1, 1000 / w);
          var cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(w * scale)); cv.height = Math.max(1, Math.round(hgt * scale));
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          var png = cv.toDataURL('image/png');
          var jpg = cv.toDataURL('image/jpeg', 0.9);
          // Photos are much smaller as JPEG; keep PNG for logos with transparency or sharp edges.
          res(png.length > 500 * 1024 && !isSvg && jpg.length < png.length ? jpg : png);
        };
        img.onerror = function () { rej(new Error('That picture could not be opened.')); };
        img.src = url;
      });
    });
  }

  function Helper(mount) {
    this.mount = mount;
    this.engine = (mount.getAttribute('data-engine') || 'engine/').replace(/\/?$/, '/');
    this.a = Object.assign({}, DEFAULTS);
    this.base = null; // settings from an imported file
    try {
      var s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (s) { this.a = Object.assign({}, DEFAULTS, s.a || {}); this.base = s.base || null; }
    } catch (e) { /* private mode */ }
    this.build();
  }

  Helper.prototype.save = function () {
    var ok = true;
    try { localStorage.setItem(STORE, JSON.stringify({ a: this.a, base: this.base })); } catch (e) { ok = false; }
    this.refreshOutput();
    return ok;
  };

  /** Full settings object built from the answers (and any imported file). */
  Helper.prototype.config = function () {
    var a = this.a;
    var c = LoafOptions.normalize(this.base || STARTER, window.LoafLang);
    var templates = (this.fields && this.fields.templates) || {};
    var tpl = a.template && templates[a.template];
    if (!tpl && !String(c.meeting_template_content || '').trim()) tpl = templates[FIRST_TEMPLATE] || '';
    if (tpl) c.meeting_template_content = tpl;
    c.loaf_title = a.title || (a.fpName ? a.fpName + ' Meeting List' : 'Meeting List');
    c.root_server = String(a.server || '').trim().replace(/\/+$/, '');
    c.service_bodies = (a.bodies || []).map(String);
    c.recurse_service_bodies = a.recurse ? 1 : 0;
    Object.assign(c, PAPER[a.paper] ? PAPER[a.paper].set : {});
    if (SIZES[a.paperSize]) c.page_size = a.paperSize;
    c.content_font_size = Number(a.fontSize) || 9;
    c.meeting_sort = a.sort;
    if (a.sort === 'user_defined') {
      c.main_grouping = String(a.mainGroup || 'day').trim();
      c.subgrouping = String(a.subGroup || '').trim();
    }
    var tm = String(a.times || (a.clock === '24' ? '24|1|0' : '12|1|0')).split('|');
    c.time_clock = tm[0]; c.time_option = Number(tm[1]) || 1; c.remove_space = tm[2] === '1';
    c.weekday_language = a.lang || 'en';
    c.weekday_start = String(a.weekStart || '1');
    c.header_background_color = a.headColor;
    if (!(this.base && a.keepFront)) c.front_page_content = frontPage(a);
    else c.front_page_content = withCoverImage(c.front_page_content, a);
    if (!(this.base && a.keepCustom)) c.custom_section_content = customSection(a);
    c.include_additional_list = !!a.addOn;
    if (a.addOn) {
      c.additional_list_format_key = a.addBy === 'format' ? String(a.addFormat || '').trim() : '';
      var q = String(a.addQuery || '').trim();
      if (q && q.charAt(0) !== '&') q = '&' + q;
      // Keep the separate list to the chosen areas unless the query names its own.
      if (q && !/services(\[\]|%5B%5D)?=/i.test(q)) {
        q += (c.service_bodies || []).map(function (id) { return '&services[]=' + encodeURIComponent(id); }).join('') + (c.recurse_service_bodies ? '&recursive=1' : '');
      }
      c.additional_list_custom_query = a.addBy === 'query' ? q : '';
      c.additional_list_sort_order = a.addSort || 'same';
      c.additional_list_language = a.addLang || '';
      var virt = a.addBy === 'format' && String(a.addFormat).trim() === '@Virtual@';
      c.additional_list_virtual = virt;
      c.additional_list_virtual_simple = virt && !!a.addSimple;
    } else {
      c.additional_list_virtual = false; c.additional_list_virtual_simple = false;
    }
    return c;
  };

  Helper.prototype.json = function () { return JSON.stringify(this.config(), null, 1); };

  /* ---------------------------------------------------------------- UI */

  Helper.prototype.field = function (key, label, input, help) {
    var self = this;
    var id = 'lh_' + key + '_' + Math.random().toString(36).slice(2, 7);
    input.id = id;
    var isCheck = input.type === 'checkbox';
    if (isCheck) input.checked = !!this.a[key]; else input.value = this.a[key] == null ? '' : this.a[key];
    input.addEventListener(isCheck || input.tagName === 'SELECT' ? 'change' : 'input', function () {
      self.a[key] = isCheck ? input.checked : (input.type === 'number' ? Number(input.value) : input.value);
      self.save();
    });
    var row = h('div', { class: 'lh-field' + (isCheck ? ' lh-check' : '') });
    if (isCheck) { row.appendChild(h('label', { htmlFor: id }, [input, ' ' + label])); }
    else { row.appendChild(h('label', { htmlFor: id, text: label })); row.appendChild(input); }
    if (help) row.appendChild(h('p', { class: 'lh-help', text: help }));
    return row;
  };

  Helper.prototype.step = function (n, title, intro, kids) {
    return h('section', { class: 'lh-step' }, [h('h2', {}, [h('span', { class: 'lh-num', text: String(n) }), ' ' + title]), intro ? h('p', { class: 'lh-intro', text: intro }) : null].concat(kids));
  };

  Helper.prototype.build = function () {
    var self = this, a = this.a, m = this.mount;
    m.innerHTML = '';
    m.classList.add('loaf-helper');

    // 0. Start from a file (optional)
    var fileIn = h('input', { type: 'file', accept: '.json,application/json' });
    var startStatus = h('p', { class: 'lh-help', text: self.base ? 'Using settings from your file. Your answers below change them.' : '' });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files[0];
      if (!f) return;
      f.text().then(function (t) { self.importText(t, startStatus); fileIn.value = ''; });
    });
    var start = h('details', { class: 'lh-start' }, [
      h('summary', { text: 'Already have a settings file from Bread, Loaf or this helper? Start from it (optional)' }),
      h('p', { class: 'lh-help', text: 'Choose the .json file. Everything in it is kept, and the answers below are filled in from it where they can be.' }),
      fileIn, startStatus,
      h('button', { type: 'button', class: 'lh-btn lh-link', text: 'Start over with a blank form', onclick: function () { self.clear(); } })
    ]);
    var topBar = h('div', { class: 'lh-topbar' }, [
      h('span', { class: 'lh-help', text: self.base ? 'Started from your file.' : 'Your answers are saved in this browser as you go.' }),
      h('button', { type: 'button', class: 'lh-btn lh-clear', text: 'Clear form', title: 'Clear every answer and any file you loaded', onclick: function () { self.clear(); } })
    ]);

    // 1. Area
    var serverIn = h('input', { type: 'url', placeholder: 'https://example.org/main_server' });
    var findIn = h('input', { type: 'text', placeholder: 'Type your area or region name, for example Portland' });
    var findStatus = h('p', { class: 'lh-help' });
    var sbBox = h('div', { class: 'lh-sb' });
    var serverRow = this.field('server', 'BMLT server address', serverIn, 'Filled in for you when you pick your area above. Only change it if you know your server.');
    this.sbBox = sbBox;
    var loadSb = h('button', { type: 'button', class: 'lh-btn', text: 'Show the areas on this server', onclick: function () { self.loadBodies(); } });
    var step1 = this.step(1, 'Your area', 'Search for your area or region. This tells the meeting list where to get your meetings.', [
      h('div', { class: 'lh-field' }, [h('label', { text: 'Find your area' }), findIn, findStatus]),
      serverRow,
      h('div', { class: 'lh-field' }, [h('label', { text: 'Areas to include' }), loadSb, sbBox,
        h('p', { class: 'lh-help', text: 'Tick one or more. Ticking a region includes every area under it when the box below is ticked.' })]),
      this.field('recurse', 'Include the areas and groups under the ones I ticked', h('input', { type: 'checkbox' }))
    ]);
    if (window.LoafAggregator) {
      LoafAggregator.attach({
        serverInput: serverIn, findInput: findIn, status: findStatus,
        onPick: function (hit) {
          a.server = hit.serverUrl.replace(/\/+$/, ''); serverIn.value = a.server;
          findStatus.textContent = 'Looking up ' + hit.name + '…';
          LoafContent.jsonp(a.server + '/client_interface/jsonp/?switcher=GetServiceBodies', 30000).then(function (list) {
            var hitSb = LoafAggregator.matchOnServer(hit, list);
            if (hitSb) {
              a.bodies = [String(hitSb.id)];
              if (!a.fpName) { a.fpName = hitSb.name; var fp = m.querySelector('[data-key=fpName]'); if (fp) fp.value = a.fpName; }
              findStatus.textContent = 'Found ' + hitSb.name + '. It is ticked below.';
            } else findStatus.textContent = 'Server found. Tick your area below.';
            self.save();
            self.showBodies(list);
          }).catch(function (e) { findStatus.textContent = 'That server did not answer: ' + e.message; });
        }
      });
    }

    // 2. Paper
    var cards = h('div', { class: 'lh-cards' });
    Object.keys(PAPER).forEach(function (k) {
      var p = PAPER[k];
      var rb = h('input', { type: 'radio', name: 'lh-paper', value: k });
      rb.checked = a.paper === k;
      rb.addEventListener('change', function () { if (rb.checked) { a.paper = k; self.save(); } });
      cards.appendChild(h('label', { class: 'lh-card lh-card-' + k }, [rb, h('span', { class: 'lh-pic' }, [h('i'), h('i'), h('i'), h('i')]), h('strong', { text: p.label }), h('small', { text: p.note })]));
    });
    var sortSel = h('select', {}, SORTS.map(function (x) { return h('option', { value: x[0], text: x[1] }); }));
    var userBox = h('div', { class: 'lh-row lh-user-sort' }, [
      this.field('mainGroup', 'Main grouping field', h('input', { type: 'text', placeholder: 'day' }), 'A BMLT field name, for example day, location_municipality (city), location_sub_province (county), location_neighborhood or meeting_name.'),
      this.field('subGroup', 'Subgrouping field (optional)', h('input', { type: 'text', placeholder: 'location_municipality' }), 'Groups the meetings again under each main heading.')
    ]);
    userBox.hidden = a.sort !== 'user_defined';
    var langs = this.languages || { en: 'English' };
    var langSel = h('select', {}, Object.keys(langs).map(function (k) { return h('option', { value: k, text: langs[k] }); }));
    var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var startSel = h('select', {}, DAYS.map(function (d, i) { return h('option', { value: String(i + 1), text: d }); }));
    sortSel.addEventListener('change', function () { userBox.hidden = sortSel.value !== 'user_defined'; });
    if (!a.times) a.times = a.clock === '24' ? '24|1|0' : '12|1|0';
    var clockSel = h('select', {}, TIMES.map(function (x) { return h('option', { value: x[0], text: x[1] }); }));
    var sizeIn = h('input', { type: 'number', min: 6, max: 14, step: 0.5 });
    var tplSel = h('select', {});
    if (this.base && String(this.base.meeting_template_content || '').trim()) tplSel.appendChild(h('option', { value: '', text: 'Keep the layout from my file' }));
    Object.keys((this.fields && this.fields.templates) || {}).forEach(function (n) { tplSel.appendChild(h('option', { value: n, text: n })); });
    if (!tplSel.querySelector('option[value=""]') && !(this.fields && this.fields.templates && this.fields.templates[a.template])) a.template = FIRST_TEMPLATE;
    var step2 = this.step(2, 'Paper and layout', 'Pick how the printed list is folded.', [
      cards,
      this.field('paperSize', 'Paper size', (function () {
        var sel = h('select', {}, [h('option', { value: '', text: 'The usual size for this fold' })]);
        Object.keys(SIZES).forEach(function (k) { sel.appendChild(h('option', { value: k, text: SIZES[k] })); });
        return sel;
      })(), 'The sheet you print on. A booklet folds each sheet in half, so letter paper makes 5.5 x 8.5 in pages.'),
      this.field('template', 'How each meeting looks', tplSel, 'Time | Meeting puts the time on the left and the group, place and formats on the right.'),
      h('div', { class: 'lh-row' }, [
        this.field('sort', 'Group meetings by', sortSel),
        this.field('times', 'Show times like', clockSel, 'End times use each meeting\u2019s duration from the BMLT server.'),
        this.field('fontSize', 'Text size (points)', sizeIn, '9 fits most lists. Use 8 or 8.5 if the list runs long.')
      ]),
      userBox,
      h('div', { class: 'lh-row' }, [
        this.field('lang', 'Language for day names', langSel, 'Changes the weekday headings (SUNDAY, DOMINGO, DIMANCHE...) and the format code descriptions.'),
        this.field('weekStart', 'Week starts on', startSel, 'The first day heading in the list.')
      ]),
      this.field('headColor', 'Color of the heading bars', h('input', { type: 'color' }))
    ]);

    // 3. Front page
    var fpName = h('input', { type: 'text', placeholder: 'Leave empty to use the name from the server' });
    fpName.setAttribute('data-key', 'fpName');
    var imgIn = h('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml' });
    var imgPrev = h('img', { alt: '', class: 'lh-img-prev' });
    var imgStatus = h('p', { class: 'lh-help' });
    var imgRemove = h('button', { type: 'button', class: 'lh-btn lh-link', text: 'Remove picture' });
    var showImg = function () { imgPrev.hidden = imgRemove.hidden = !a.fpImage; if (a.fpImage) imgPrev.src = a.fpImage; };
    imgIn.addEventListener('change', function () {
      var f = imgIn.files[0];
      if (!f) return;
      imgStatus.textContent = 'Reading ' + f.name + '…';
      prepareImage(f).then(function (url) {
        a.fpImage = url; var stored = self.save(); showImg();
        imgStatus.textContent = 'Added ' + f.name + '. It is saved inside your settings file.' +
          (stored ? '' : ' This browser has no room to remember it after you leave the page, so download or copy your settings now.');
      }).catch(function (e) { imgStatus.textContent = e.message; });
      imgIn.value = '';
    });
    imgRemove.addEventListener('click', function () { a.fpImage = ''; self.save(); showImg(); imgStatus.textContent = ''; });
    var widthSel = h('select', {}, [['30', 'Small'], ['60', 'Medium'], ['90', 'Large'], ['100', 'Full width']].map(function (x) { return h('option', { value: x[0], text: x[1] }); }));
    showImg();
    var step3 = this.step(3, 'Front page', 'Type what should be on the cover. No code needed.', [
      h('div', { class: 'lh-field' }, [h('label', { text: 'Picture or logo at the top (optional)' }), imgIn, imgStatus, imgPrev, imgRemove,
        h('p', { class: 'lh-help', text: 'PNG, JPG, WebP or SVG. Large pictures are made smaller so the file stays small.' })]),
      this.field('fpImageWidth', 'Picture size', widthSel),
      this.field('fpName', 'Area name', fpName),
      this.field('fpSubtitle', 'Line under the name', h('input', { type: 'text' })),
      this.field('fpDate', 'Show the month and year', h('input', { type: 'checkbox' })),
      this.field('fpHelpline', 'Helpline phone number', h('input', { type: 'text', placeholder: '(555) 555-5555' })),
      this.field('fpWebsite', 'Website', h('input', { type: 'text', placeholder: 'www.example.org' })),
      this.field('fpMessage', 'Message (optional)', richEditor({ align: 'center' }), 'For example: "We do recover." Select text, then use the buttons for bold, size, color and so on.'),
      this.field('fpCities', 'List the cities that have meetings', h('input', { type: 'checkbox' })),
      this.base ? this.field('keepFront', 'Keep the front page from my file instead', h('input', { type: 'checkbox' }), 'A picture you add above is still put at the top of it.') : null
    ]);

    // 4. Extra page
    var addFmt = h('input', { type: 'text', placeholder: '@Virtual@ or a format code such as SPK' });
    var addList = h('datalist', { id: 'lh-formats-' + Math.random().toString(36).slice(2, 7) });
    addFmt.setAttribute('list', addList.id);
    var fillFormats = function () {
      addList.innerHTML = '';
      [['@Virtual@', 'Virtual meetings (online and hybrid)'], ['@F2F@', 'In-person meetings (including hybrid)']].forEach(function (x) { addList.appendChild(h('option', { value: x[0], text: x[1] })); });
      var root = String(a.server || '').trim().replace(/\/+$/, '');
      if (!root || !window.LoafContent) return;
      LoafContent.jsonp(root + '/client_interface/jsonp/?switcher=GetFormats', 30000).then(function (list) {
        (list || []).sort(function (x, y) { return String(x.key_string).localeCompare(String(y.key_string)); }).forEach(function (f) {
          addList.appendChild(h('option', { value: f.key_string, text: f.key_string + ' - ' + f.name_string }));
        });
      }).catch(function () { /* the text box still works */ });
    };
    addFmt.addEventListener('focus', function () { if (addList.options.length < 3) fillFormats(); });
    var bySel = h('select', {}, [h('option', { value: 'format', text: 'Meetings with a format' }), h('option', { value: 'query', text: 'A custom BMLT query' })]);
    var addSortSel = h('select', {}, [['same', 'Same as main list'], ['name', 'Group name'], ['weekday_tinyint,start_time', 'Weekday and time']].map(function (x) { return h('option', { value: x[0], text: x[1] }); }));
    var addLangs = this.languages || { en: 'English' };
    var addLangSel = h('select', {}, [h('option', { value: '', text: 'Same as main list' })].concat(Object.keys(addLangs).map(function (k) { return h('option', { value: k, text: addLangs[k] }); })));
    var fmtRow = this.field('addFormat', 'Format', addFmt, 'Pick from the list or type a format code. These meetings are listed here and stay in the main list too, except @Virtual@: virtual meetings move out of the main list.');
    fmtRow.appendChild(addList);
    var qRow = this.field('addQuery', 'Custom query', h('input', { type: 'text', placeholder: '&formats=54' }),
      'Added to the BMLT search. Formats are ID numbers, for example &formats=54 (pick a format above to see its code). Your areas from step 1 are added unless the query has its own services[]. The main list is not changed.');
    var simpleRow = this.field('addSimple', 'List them by day and time only (no address)', h('input', { type: 'checkbox' }),
      'Shows each virtual meeting\u2019s time, name, formats, link and phone number under its weekday, with no location details.');
    var addBox = h('div', { class: 'lh-sub' }, [
      this.field('addTitle', 'Heading', h('input', { type: 'text' })),
      this.field('addBy', 'Which meetings', bySel), fmtRow, simpleRow, qRow,
      h('div', { class: 'lh-row' }, [this.field('addSort', 'Order', addSortSel), this.field('addLang', 'Language', addLangSel)])
    ]);
    var syncAdd = function () {
      addBox.hidden = !a.addOn; fmtRow.hidden = a.addBy !== 'format'; qRow.hidden = a.addBy !== 'query';
      simpleRow.hidden = a.addBy !== 'format' || String(a.addFormat).trim() !== '@Virtual@';
    };
    var addOnRow = this.field('addOn', 'Add a separate list (for example virtual meetings)', h('input', { type: 'checkbox' }));
    addOnRow.addEventListener('change', syncAdd); bySel.addEventListener('change', syncAdd);
    addFmt.addEventListener('input', syncAdd); addFmt.addEventListener('change', syncAdd);
    syncAdd();
    var step4 = this.step(4, 'Extra page', 'This goes after the meetings: a separate list, format codes, a phone list and anything else.', [
      addOnRow, addBox,
      this.field('csFormats', 'Meeting format codes (O = Open, C = Closed, and so on)', h('input', { type: 'checkbox' })),
      this.field('csPhones', 'Blank lines for writing phone numbers', h('input', { type: 'checkbox' })),
      this.field('csPhoneLines', 'How many lines', h('input', { type: 'number', min: 1, max: 60 })),
      this.field('csNotesTitle', 'Heading for your own text (optional)', h('input', { type: 'text', placeholder: 'NOTES' })),
      this.field('csNotes', 'Your own text (optional)', richEditor(), 'Type your text. Select words, then use the buttons for bold, size, color, alignment and lists.'),
      h('details', { class: 'lh-adv' }, [
        h('summary', { text: 'Advanced: paste HTML from another list' }),
        this.field('csHtml', 'HTML to add at the end', h('textarea', { rows: 6, spellcheck: false }),
          'Paste HTML exactly as it is, for example a block copied from Bread. Quotes and line breaks are handled for you.')
      ]),
      this.base ? this.field('keepCustom', 'Keep the extra page from my file instead', h('input', { type: 'checkbox' })) : null
    ]);

    // 5. Output
    this.out = h('textarea', { class: 'lh-json', readOnly: true, rows: 8, spellcheck: false });
    this.msg = h('p', { class: 'lh-help', role: 'status' });
    this.preview = h('div', { class: 'lh-preview' });
    var step5 = this.step(5, 'Get your file', 'Check the preview, then download the file or copy the text.', [
      h('div', { class: 'lh-actions' }, [
        h('button', { type: 'button', class: 'lh-btn', text: 'Preview the PDF', onclick: function () { self.showPreview(); } }),
        h('button', { type: 'button', class: 'lh-btn lh-primary', text: 'Download config.json', onclick: function () { self.download(); } }),
        h('button', { type: 'button', class: 'lh-btn', text: 'Copy the text', onclick: function () { self.copy(); } }),
        h('button', { type: 'button', class: 'lh-btn lh-clear', text: 'Clear form', onclick: function () { self.clear(); } })
      ]),
      this.msg,
      h('ol', { class: 'lh-howto' }, [
        h('li', { text: 'Standalone app: put config.json in the app folder next to index.html, replacing the one there, and upload the folder to your host.' }),
        h('li', { text: 'Pasting instead? Open config.json on your host, delete everything in it, and paste the copied text.' }),
        h('li', { text: 'Loaf or Bread on WordPress: import the same file on the plugin’s Configurations and backup tab.' })
      ]),
      h('details', {}, [h('summary', { text: 'Show the text' }), this.out]),
      this.preview
    ]);

    [topBar, start, step1, step2, step3, step4, step5].forEach(function (s) { m.appendChild(s); });
    this.refreshOutput();
    if (a.server) this.loadBodies(true);
  };

  Helper.prototype.loadBodies = function (quiet) {
    var self = this, root = String(this.a.server || '').trim().replace(/\/+$/, '');
    if (!root) { this.sbBox.textContent = 'Find your area first, or type the server address.'; return; }
    if (!quiet) this.sbBox.textContent = 'Loading…';
    LoafContent.jsonp(root + '/client_interface/jsonp/?switcher=GetServiceBodies', 30000)
      .then(function (list) { self.showBodies(list); })
      .catch(function (e) { self.sbBox.textContent = 'Could not load the areas: ' + e.message; });
  };

  Helper.prototype.showBodies = function (list) {
    var self = this, box = this.sbBox, chosen = (this.a.bodies || []).map(String);
    var byParent = {}, ids = {};
    list.forEach(function (sb) { ids[sb.id] = 1; (byParent[sb.parent_id] = byParent[sb.parent_id] || []).push(sb); });
    box.innerHTML = '';
    box.classList.add('lh-sb-open');
    var add = function (p, depth) {
      (byParent[p] || []).sort(function (x, y) { return x.name.localeCompare(y.name); }).forEach(function (sb) {
        var cb = h('input', { type: 'checkbox', value: String(sb.id) });
        cb.checked = chosen.indexOf(String(sb.id)) !== -1;
        var lab = h('label', {}, [cb, ' ' + sb.name]);
        lab.style.paddingLeft = depth * 18 + 'px';
        box.appendChild(lab);
        add(sb.id, depth + 1);
      });
    };
    Object.keys(byParent).forEach(function (p) { if (!ids[p]) add(p, 0); });
    box.onchange = function () {
      self.a.bodies = Array.prototype.map.call(box.querySelectorAll('input:checked'), function (c) { return c.value; });
      self.save();
    };
    var first = box.querySelector('input:checked');
    if (first) box.scrollTop = Math.max(0, first.parentNode.offsetTop - box.offsetTop - 40);
  };

  Helper.prototype.importText = function (text, status) {
    var c;
    try { c = LoafOptions.parseImport(text); } catch (e) { status.textContent = 'That file could not be read: ' + e.message; return; }
    var a = this.a;
    this.base = c;
    if (c.loaf_title) a.title = c.loaf_title;
    if (c.root_server) a.server = String(c.root_server).replace(/\/+$/, '');
    if (c.service_bodies && c.service_bodies.length) a.bodies = c.service_bodies.map(String);
    a.recurse = !!Number(c.recurse_service_bodies);
    var paper = Object.keys(PAPER).filter(function (k) { return PAPER[k].set.page_fold === c.page_fold; })[0];
    if (paper) a.paper = paper;
    a.paperSize = SIZES[c.page_size] ? c.page_size : '';
    if (c.content_font_size) a.fontSize = Number(c.content_font_size);
    if (SORTS.some(function (x) { return x[0] === c.meeting_sort; })) a.sort = c.meeting_sort;
    if (c.main_grouping) a.mainGroup = c.main_grouping;
    a.subGroup = c.subgrouping || '';
    a.addOn = !!Number(c.include_additional_list) || c.include_additional_list === true;
    if (c.additional_list_format_key) { a.addBy = 'format'; a.addFormat = c.additional_list_format_key; }
    else if (c.additional_list_custom_query) { a.addBy = 'query'; a.addQuery = c.additional_list_custom_query; }
    if (c.additional_list_sort_order) a.addSort = c.additional_list_sort_order;
    a.addLang = c.additional_list_language || '';
    if (c.additional_list_virtual) { a.addOn = true; a.addBy = 'format'; a.addFormat = '@Virtual@'; }
    a.addSimple = !!c.additional_list_virtual_simple;
    if (c.weekday_language) a.lang = c.weekday_language;
    if (c.weekday_start) a.weekStart = String(c.weekday_start);
    if (c.time_clock === '12' || c.time_clock === '24') a.clock = c.time_clock;
    var key = (c.time_clock === '24' ? '24' : '12') + '|' + (String(c.time_option || 1)) + '|' + (c.remove_space ? '1' : '0');
    a.times = TIMES.some(function (x) { return x[0] === key; }) ? key : (key.slice(0, 5) + '0');
    if (/^#[0-9a-f]{6}$/i.test(c.header_background_color || '')) a.headColor = c.header_background_color;
    a.keepFront = !!c.front_page_content;
    a.keepCustom = !!c.custom_section_content;
    this.save();
    this.build();
    var s = this.mount.querySelector('.lh-start');
    if (s) { s.open = true; s.querySelector('.lh-help:last-of-type').textContent = 'Loaded. Your file’s front page and extra page are kept unless you untick "Keep…" in steps 3 and 4.'; }
  };

  /** Clears every answer, the loaded file and the picture, and shows a blank form. */
  Helper.prototype.clear = function () {
    if (!confirm('Clear the form? This removes all your answers, the picture and any settings file you loaded. Download your file first if you want to keep it.')) return;
    this.a = Object.assign({}, DEFAULTS);
    this.base = null;
    try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ }
    this.build();
    this.save();
    if (this.msg) this.msg.textContent = '';
    var t = this.mount.querySelector('.lh-topbar .lh-help');
    if (t) t.textContent = 'The form was cleared. Start again at step 1.';
    if (this.mount.scrollIntoView) this.mount.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  Helper.prototype.refreshOutput = function () {
    if (this.out) this.out.value = this.json();
  };

  Helper.prototype.check = function () {
    if (!this.a.server) return 'Step 1: find your area first, so the list knows where your meetings are.';
    if (!this.a.bodies || !this.a.bodies.length) return 'Step 1: tick at least one area.';
    return '';
  };

  Helper.prototype.download = function () {
    var problem = this.check();
    this.msg.textContent = problem ? problem + ' The file was still made.' : 'Downloaded config.json.';
    var a = h('a', { href: URL.createObjectURL(new Blob([this.json()], { type: 'application/json' })), download: 'config.json' });
    document.body.appendChild(a); a.click(); a.remove();
  };

  Helper.prototype.copy = function () {
    var self = this, text = this.json();
    var done = function () { self.msg.textContent = 'Copied. Paste it into config.json, replacing everything that was there.'; };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { self.selectText(); });
    } else this.selectText();
  };

  Helper.prototype.selectText = function () {
    var d = this.out.closest('details'); if (d) d.open = true;
    this.out.focus(); this.out.select();
    try { document.execCommand('copy'); this.msg.textContent = 'Copied. Paste it into config.json, replacing everything that was there.'; }
    catch (e) { this.msg.textContent = 'Press Ctrl+C (or Cmd+C) to copy the selected text.'; }
  };

  Helper.prototype.showPreview = function () {
    var problem = this.check();
    this.preview.innerHTML = '';
    if (problem) { this.msg.textContent = problem; return; }
    this.msg.textContent = '';
    var box = h('div', {});
    this.preview.appendChild(box);
    new LoafViewer(box, { config: this.config(), settingId: 1, fontsUrl: this.engine + 'fonts/', wheelchairUrl: this.engine + 'wheelchair.png', query: {} }).run().catch(function () {});
  };

  function boot() {
    Array.prototype.forEach.call(document.querySelectorAll('.loaf-helper:not([data-ready])'), function (el) {
      el.setAttribute('data-ready', '1');
      var engine = (el.getAttribute('data-engine') || 'engine/').replace(/\/?$/, '/');
      var get = function (f) { return fetch(engine + f).then(function (r) { return r.json(); }).catch(function () { return null; }); };
      Promise.all([get('fields.json'), get('languages.json')]).then(function (res) {
        Helper.prototype.fields = res[0] || {};
        Helper.prototype.languages = res[1] || null;
        el.loafHelper = new Helper(el);
      });
    });
  }

  window.LoafHelper = { Helper: Helper, frontPage: frontPage, customSection: customSection, boot: boot };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
