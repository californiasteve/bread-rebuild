/*
 * Loaf "Info and setup guide": renders engine/guide.json together with
 * engine/fields.json so every setting is explained under its own tab.
 * Shared by the WordPress settings page and the standalone editor.
 */
(function (root) {
  'use strict';

  var CSS = '' +
    '.loaf-guide{max-width:880px;font-size:14px;line-height:1.55;color:#1d2327}' +
    '.loaf-guide h2{font-size:20px;margin:6px 0 10px}' +
    '.loaf-guide h3{font-size:16px;margin:22px 0 6px;padding-bottom:4px;border-bottom:1px solid #dcdcde}' +
    '.loaf-guide h4{font-size:14px;margin:18px 0 6px;color:#2271b1}' +
    '.loaf-guide p{margin:6px 0}' +
    '.loaf-guide ul,.loaf-guide ol{margin:6px 0 6px 22px;padding:0}' +
    '.loaf-guide ul{list-style:disc}.loaf-guide ol{list-style:decimal}' +
    '.loaf-guide li{margin:4px 0}' +
    '.loaf-guide code{background:#f0f0f1;padding:1px 5px;border-radius:3px;font-size:12.5px}' +
    '.loaf-guide .loaf-guide-note{background:#f0f6fc;border-left:4px solid #2271b1;padding:8px 12px;margin:10px 0;border-radius:0 6px 6px 0}' +
    '.loaf-guide .loaf-guide-toc{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px}' +
    '.loaf-guide .loaf-guide-toc a{border:1px solid #c3c4c7;border-radius:12px;padding:2px 10px;font-size:12.5px;text-decoration:none;color:#2271b1;background:#fff}' +
    '.loaf-guide .loaf-guide-toc a:hover{border-color:#2271b1;background:#f0f6fc}' +
    '.loaf-guide dl{margin:4px 0 0}' +
    '.loaf-guide dt{font-weight:600;margin-top:10px}' +
    '.loaf-guide dd{margin:2px 0 0 0;color:#3c434a}' +
    '.loaf-guide .loaf-guide-opts{font-size:12.5px;color:#646970;margin-top:2px}' +
    '.loaf-guide .loaf-guide-key{font-weight:400;color:#8c8f94;font-size:11.5px;margin-left:6px}';

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Escape, then turn `code` into <code>.
  function rich(s) {
    return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function slug(s) {
    return 'loaf-guide-' + String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function section(s, level) {
    var out = '<' + level + ' id="' + slug(s.title) + '">' + esc(s.title) + '</' + level + '>';
    (s.body || []).forEach(function (p) { out += '<p>' + rich(p) + '</p>'; });
    if (s.list && s.list.length) {
      var tag = s.ordered || /step/i.test(s.title) ? 'ol' : 'ul';
      out += '<' + tag + '>' + s.list.map(function (li) { return '<li>' + rich(li) + '</li>'; }).join('') + '</' + tag + '>';
    }
    if (s.note) out += '<div class="loaf-guide-note">' + rich(s.note) + '</div>';
    return out;
  }

  function optionText(f, languages) {
    var o = f.options;
    if (o === 'languages' || o === 'languages_or_same') o = languages;
    if (!o || typeof o !== 'object') return '';
    var labels = Object.keys(o).map(function (k) { return o[k]; }).filter(Boolean);
    if (!labels.length || labels.length > 14) return '';
    return 'Choices: ' + labels.join(', ') + '.';
  }

  function insertCss() {
    if (document.getElementById('loaf-guide-css')) return;
    var st = document.createElement('style');
    st.id = 'loaf-guide-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /**
   * @param {Element} el       where to draw
   * @param {object}  opts     {guide, fields, languages, context:'wp'|'standalone'}
   */
  function render(el, opts) {
    insertCss();
    var g = opts.guide || {}, fields = opts.fields || { tabs: [] }, wp = opts.context === 'wp';
    var settings = g.settings || {};
    var html = '<div class="loaf-guide">';
    html += '<h2>' + esc(g.title || 'Info and setup guide') + '</h2>';

    var toc = (g.sections || []).map(function (s) { return '<a href="#' + slug(s.title) + '">' + esc(s.title) + '</a>'; });
    toc.push('<a href="#loaf-guide-settings">Every setting, tab by tab</a>');
    html += '<div class="loaf-guide-toc">' + toc.join('') + '</div>';

    (g.sections || []).forEach(function (s) {
      if (s.only && s.only !== (wp ? 'wp' : 'standalone')) return;
      html += section(s, 'h3');
    });

    html += '<h3 id="loaf-guide-settings">Every setting, tab by tab</h3>';
    html += '<p>Each tab of the settings is listed below in the same order you see it, with what every box does.</p>';
    fields.tabs.forEach(function (t) {
      html += '<h4 id="' + slug('tab ' + t.label) + '">' + esc(t.label) + ' tab</h4><dl>';
      t.fields.forEach(function (f) {
        var text = settings[f.key] || f.help || '';
        var opt = f.type === 'select' || f.type === 'radio' ? optionText(f, opts.languages) : '';
        html += '<dt>' + esc(f.label) + (wp ? '' : '<span class="loaf-guide-key">' + esc(f.key) + '</span>') + '</dt>';
        html += '<dd>' + rich(text) + (opt ? '<div class="loaf-guide-opts">' + esc(opt) + '</div>' : '') + '</dd>';
      });
      html += '</dl>';
    });
    if (wp) {
      (g.wp_tabs || []).forEach(function (s) {
        html += section({ title: s.title + ' tab', body: s.body, list: s.list, note: s.note }, 'h4');
      });
    }
    html += '</div>';
    el.innerHTML = html;
    // Keep in-page links working inside admin screens that use #hash tabs.
    el.querySelectorAll('.loaf-guide-toc a').forEach(function (a) {
      a.addEventListener('click', function (e) {
        var t = document.getElementById(a.getAttribute('href').slice(1));
        if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      });
    });
  }

  function load(base) {
    var get = function (f) { return fetch(base + f, { cache: 'no-cache' }).then(function (r) { return r.json(); }); };
    return Promise.all([get('guide.json'), get('fields.json'), get('languages.json').catch(function () { return {}; })])
      .then(function (r) { return { guide: r[0], fields: r[1], languages: r[2] }; });
  }

  root.LoafGuide = { render: render, load: load, CSS: CSS };
})(typeof window !== 'undefined' ? window : this);
