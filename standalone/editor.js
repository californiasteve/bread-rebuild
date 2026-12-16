/* Meeting List Editor for the standalone app.  GPL-2.0-or-later. */
(function () {
  'use strict';
  var STORE = 'loaf-editor-config';
  var FONTS_CDN = 'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/';
  var ENGINE_FILES = ['vendor/jspdf.umd.min.js', 'vendor/qrcode.js', 'lang.js', 'loaf-options.js', 'loaf-content.js', 'loaf-render.js', 'loaf-engine.js', 'loaf-viewer.js'];
  var fields, languages, config, activeTab;
  var $ = function (id) { return document.getElementById(id); };

  function h(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') e.className = attrs[k]; else if (k in e && k !== 'list') { try { e[k] = attrs[k]; } catch (x) { e.setAttribute(k, attrs[k]); } } else e.setAttribute(k, attrs[k]);
    });
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(config)); $('ed-saved').textContent = 'Saved in this browser.'; } catch (e) { /* private mode */ }
  }

  function load() {
    return Promise.all([
      fetch('engine/fields.json').then(function (r) { return r.json(); }),
      fetch('engine/languages.json').then(function (r) { return r.json(); })
    ]).then(function (res) {
      fields = res[0]; languages = res[1];
      var stored = null;
      try { stored = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { stored = null; }
      if (stored) return stored;
      return fetch('config.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    }).then(function (c) {
      setConfig(c);
    });
  }

  function setConfig(c) {
    config = LoafOptions.normalize(c, LoafLang);
    if (c.loaf_title) config.loaf_title = c.loaf_title;
    $('ed-title').value = config.loaf_title || '';
    activeTab = activeTab || fields.tabs[0].id;
    renderTabs();
    renderFields();
    save();
  }

  function renderTabs() {
    var nav = $('ed-tabs');
    nav.innerHTML = '';
    fields.tabs.forEach(function (t) {
      var b = h('button', { type: 'button', class: t.id === activeTab ? 'on' : '' }, t.label);
      b.addEventListener('click', function () { activeTab = t.id; renderTabs(); renderFields(); });
      nav.appendChild(b);
    });
    var gb = h('button', { type: 'button', class: 'ed-guide-tab' + (activeTab === 'guide' ? ' on' : '') }, 'Info and setup guide');
    gb.addEventListener('click', function () { activeTab = 'guide'; renderTabs(); renderFields(); });
    nav.appendChild(gb);
  }

  var guideData = null;
  function renderGuide(box) {
    var draw = function () { guideData.context = 'standalone'; guideData.fields = fields; guideData.languages = languages; LoafGuide.render(box, guideData); };
    if (guideData) return draw();
    box.textContent = 'Loading the guide…';
    fetch('engine/guide.json').then(function (r) { return r.json(); }).then(function (g) {
      guideData = { guide: g };
      if (activeTab === 'guide') draw();
    }).catch(function () { box.textContent = 'The guide could not be loaded.'; });
  }

  function optionsFor(f) {
    if (f.options === 'languages') return languages;
    if (f.options === 'languages_or_same') return Object.assign({ '': 'Same as main list' }, languages);
    return f.options;
  }

  function renderFields() {
    var box = $('ed-fields');
    box.innerHTML = '';
    if (activeTab === 'guide') return renderGuide(box);
    var tab = fields.tabs.filter(function (t) { return t.id === activeTab; })[0];
    tab.fields.forEach(function (f) {
      var el = fieldEl(f);
      if (f.show_if) { el.hidden = !config[f.show_if]; el.setAttribute('data-show-if', f.show_if); }
      box.appendChild(el);
    });
    box.addEventListener('change', function () {
      box.querySelectorAll('[data-show-if]').forEach(function (el) { el.hidden = !config[el.getAttribute('data-show-if')]; });
    });
  }

  function fieldEl(f) {
    var wrap = h('div', { class: 'ed-field' });
    var k = f.key, v = config[k];
    var set = function (val) { config[k] = val; save(); };
    var id = 'f_' + k;
    if (f.type === 'checkbox') {
      var lab = h('label', { class: 'ed-check' });
      var cb = h('input', { type: 'checkbox', id: id });
      cb.checked = !!v;
      cb.addEventListener('change', function () { set(cb.checked); });
      lab.appendChild(cb); lab.appendChild(document.createTextNode(f.label));
      wrap.appendChild(lab);
    } else {
      wrap.appendChild(h('label', { htmlFor: id }, f.label));
      var input;
      if (f.type === 'radio') {
        input = h('div', { id: id, class: 'ed-radios' });
        Object.keys(f.options).forEach(function (ov) {
          var rl = h('label', { class: 'ed-check' });
          var rb = h('input', { type: 'radio', name: id, value: ov });
          rb.checked = String(ov) === String(v);
          rb.addEventListener('change', function () { if (rb.checked) set(ov); });
          rl.appendChild(rb); rl.appendChild(document.createTextNode(' ' + f.options[ov]));
          input.appendChild(rl);
        });
      } else if (f.type === 'select') {
        input = h('select', { id: id });
        var opts = optionsFor(f), found = false;
        Object.keys(opts).forEach(function (ov) {
          var o = h('option', { value: ov }, opts[ov]);
          if (String(ov) === String(v)) { o.selected = true; found = true; }
          input.appendChild(o);
        });
        if (!found && v !== undefined && v !== '') { var x = h('option', { value: v }, String(v)); x.selected = true; input.appendChild(x); }
        input.addEventListener('change', function () { set(input.value); });
      } else if (f.type === 'html') {
        if (f.templates) {
          var pick = h('select', {});
          pick.appendChild(h('option', { value: '' }, 'Start from a template…'));
          Object.keys(fields.templates).forEach(function (n) { pick.appendChild(h('option', { value: n }, n)); });
          pick.addEventListener('change', function () {
            if (pick.value && confirm('Replace the meeting template with "' + pick.value + '"?')) {
              input.value = fields.templates[pick.value]; set(input.value);
            }
            pick.value = '';
          });
          wrap.appendChild(pick);
        }
        input = h('textarea', { id: id, spellcheck: false });
        input.value = v || '';
        input.addEventListener('input', function () { set(input.value); });
      } else if (f.type === 'number') {
        input = h('input', { type: 'number', id: id, step: f.step || 'any' });
        input.value = v;
        input.addEventListener('input', function () { set(input.value === '' ? '' : Number(input.value)); });
      } else if (f.type === 'color') {
        input = h('input', { type: 'color', id: id });
        input.value = /^#[0-9a-f]{6}$/i.test(v) ? v : (/^#[0-9a-f]{3}$/i.test(v) ? '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3] : '#000000');
        input.addEventListener('input', function () { set(input.value); });
      } else if (f.type === 'service_bodies' || f.type === 'ids') {
        input = h('input', { type: 'text', id: id });
        input.value = (v || []).join(',');
        input.addEventListener('input', function () { set(input.value.split(/[\s,]+/).filter(Boolean)); });
        if (f.type === 'service_bodies') {
          var btn = h('button', { type: 'button', class: 'ed-btn' }, 'Choose from server');
          var list = h('div', { class: 'ed-sb', hidden: true });
          var sbInput = input;
          btn.addEventListener('click', function () { chooseServiceBodies(sbInput, list, set); });
          wrap.appendChild(input); wrap.appendChild(document.createTextNode(' ')); wrap.appendChild(btn); wrap.appendChild(list);
          input = null;
        }
      } else {
        input = h('input', { type: f.type === 'url' ? 'url' : 'text', id: id });
        input.value = v == null ? '' : v;
        input.addEventListener('input', function () { set(k === 'root_server' ? input.value.trim().replace(/\/+$/, '') : input.value); });
      }
      if (input) wrap.appendChild(input);
      if (f.field_chips && input && window.LoafTemplateFields) {
        var ta = input;
        wrap.appendChild(LoafTemplateFields.build({ buttonClass: 'ed-chip', insert: function (t) { LoafTemplateFields.insertAtCursor(ta, t); } }));
      }
      if (f.type === 'google_font' && input && window.LoafGoogleFonts) LoafGoogleFonts.attach(input);
      if (k === 'root_server' && window.LoafAggregator) wrap.appendChild(serverFinder(input));
    }
    if (f.help) wrap.appendChild(h('p', { class: 'ed-help' }, f.help));
    return wrap;
  }

  /** "Find your service body" search from the BMLT aggregator; fills in the server and service body. */
  function serverFinder(serverInput) {
    var box = h('div', { class: 'ed-finder' });
    box.appendChild(h('label', { htmlFor: 'f_find_sb' }, 'Find your service body'));
    var find = h('input', { type: 'text', id: 'f_find_sb', placeholder: 'Start typing your area or region' });
    var status = h('p', { class: 'ed-help' });
    box.appendChild(find);
    box.appendChild(status);
    box.appendChild(h('p', { class: 'ed-help' }, 'Searches every service body in the BMLT aggregator. Picking one fills in its BMLT server and service body. You can also start typing a server name in the box above.'));
    LoafAggregator.attach({
      serverInput: serverInput, findInput: find, status: status,
      onPick: function (hit) {
        status.textContent = 'Looking up ' + hit.name + ' on ' + hit.serverUrl + '…';
        LoafContent.jsonp(hit.serverUrl + '/client_interface/jsonp/?switcher=GetServiceBodies', 30000).then(function (list) {
          var m = LoafAggregator.matchOnServer(hit, list);
          if (!m) { status.textContent = 'Server set. ' + hit.name + ' was not found on it, so choose the service body below.'; return; }
          config.service_bodies = [String(m.id)];
          save();
          var sb = $('f_service_bodies');
          if (sb) sb.value = String(m.id);
          status.textContent = 'Server and service body set: ' + m.name + ' (' + m.id + ').';
        }).catch(function (e) { status.textContent = 'Server set, but its service bodies could not be loaded: ' + e.message; });
      }
    });
    return box;
  }

  function chooseServiceBodies(input, box, set) {
    box.hidden = false;
    box.textContent = 'Loading…';
    var root = String(config.root_server || '').replace(/\/+$/, '');
    if (!root) { box.textContent = 'Enter the BMLT root server URL first.'; return; }
    LoafContent.jsonp(root + '/client_interface/jsonp/?switcher=GetServiceBodies', 30000).then(function (list) {
      var chosen = input.value.split(/[\s,]+/).filter(Boolean);
      var byParent = {}, ids = {};
      list.forEach(function (sb) { ids[sb.id] = 1; (byParent[sb.parent_id] = byParent[sb.parent_id] || []).push(sb); });
      box.innerHTML = '';
      var add = function (p, depth) {
        (byParent[p] || []).sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (sb) {
          var lab = h('label', {}); lab.style.paddingLeft = depth * 16 + 'px';
          var cb = h('input', { type: 'checkbox', value: sb.id }); cb.checked = chosen.indexOf(String(sb.id)) !== -1;
          lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + sb.name + ' (' + sb.id + ')'));
          box.appendChild(lab);
          add(sb.id, depth + 1);
        });
      };
      Object.keys(byParent).forEach(function (p) { if (!ids[p]) add(p, 0); });
      box.addEventListener('change', function () {
        var v = Array.prototype.map.call(box.querySelectorAll('input:checked'), function (c) { return c.value; });
        input.value = v.join(','); set(v);
      });
    }).catch(function (e) { box.textContent = 'Could not load service bodies: ' + e.message; });
  }

  function exportConfig() {
    var data = JSON.stringify(config, null, 1);
    var blob = new Blob([data], { type: 'application/json' });
    var a = h('a', { href: URL.createObjectURL(blob), download: 'meeting-list-config.json' });
    document.body.appendChild(a); a.click(); a.remove();
  }

  function preview() {
    var out = $('ed-out');
    out.innerHTML = '';
    var mount = h('div', {});
    out.appendChild(mount);
    new LoafViewer(mount, { config: config, settingId: 1, fontsUrl: 'engine/fonts/', wheelchairUrl: 'engine/wheelchair.png', query: {} }).run().catch(function () {});
  }

  function absolute(rel) { return new URL(rel, location.href).href; }

  function singleFile() {
    return Promise.all(ENGINE_FILES.map(function (f) { return fetch('engine/' + f).then(function (r) { return r.text(); }); }).concat([
      fetch('engine/loaf-viewer.css').then(function (r) { return r.text(); }),
      fetch('engine/wheelchair.png').then(function (r) { return r.blob(); }).then(function (b) {
        return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.readAsDataURL(b); });
      })
    ])).then(function (parts) {
      var css = parts[ENGINE_FILES.length], wheel = parts[ENGINE_FILES.length + 1];
      var js = parts.slice(0, ENGINE_FILES.length).map(function (s) { return s.replace(/<\/script/gi, '<\\/script'); }).join('\n;\n');
      var cfg = JSON.stringify(config).replace(/</g, '\\u003c');
      var title = (config.loaf_title || 'Meeting List').replace(/[<&]/g, '');
      return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<title>' + title + '</title><style>' + css + '</style><script>' + js + '<\/script></head><body style="margin:0;background:#f6f7f7">' +
        '<div class="loaf-viewer" style="padding-bottom:0"><h1>' + title + '</h1></div><div id="loaf-viewer"></div><script>(function(){var q=LoafEngine.queryParams();' +
        'new LoafViewer(document.getElementById("loaf-viewer"),{config:' + cfg + ',settingId:1,fontsUrl:' + JSON.stringify(FONTS_CDN) + ',wheelchairUrl:' + JSON.stringify(wheel) +
        ',autoDownload:q.download==="1",query:q}).run();})();<\/script></body></html>';
    });
  }

  function publishPanel() {
    var out = $('ed-out');
    out.innerHTML = '';
    var pageUrl = absolute('index.html');
    out.appendChild(h('h2', {}, 'Put the meeting list on your website'));
    var steps = h('ol', {});
    steps.appendChild(h('li', {}, 'Click "Export JSON" and save the file as config.json in this app\'s folder (next to index.html), replacing the example. Upload the folder to your host (GitHub Pages, Netlify, Cloudflare Pages or any shared hosting).'));
    steps.appendChild(h('li', {}, 'Your meeting list link is the address of index.html, for example: ' + pageUrl + '  Add ?download=1 to download the PDF straight away.'));
    steps.appendChild(h('li', {}, 'Wix: add a Button, choose Link > Web address, paste the link and choose "Open in new window". Google Sites: Insert > Button, paste the link. Any other site: use the HTML below.'));
    out.appendChild(steps);
    out.appendChild(h('p', {}, 'Button HTML for any site:'));
    var code = h('textarea', { class: 'ed-code', readOnly: true });
    code.value = '<a href="' + pageUrl + '" target="_blank" rel="noopener" style="display:inline-block;padding:10px 18px;background:#2271b1;color:#fff;border-radius:4px;text-decoration:none">Meeting list (PDF)</a>';
    out.appendChild(code);
    out.appendChild(h('h2', {}, 'No hosting? Use a single file'));
    out.appendChild(h('p', {}, 'This makes one .html file with everything inside (fonts load from the jsDelivr CDN). Upload it anywhere that serves files, for example GitHub Pages or Netlify Drop, or paste it into an HTML embed block. Embedded blocks on Wix and Google Sites may block downloads; the button link is the most reliable.'));
    var b = h('button', { type: 'button', class: 'ed-btn ed-primary' }, 'Download single-file page');
    b.addEventListener('click', function () {
      b.disabled = true;
      singleFile().then(function (html) {
        var a = h('a', { href: URL.createObjectURL(new Blob([html], { type: 'text/html' })), download: 'meeting-list.html' });
        document.body.appendChild(a); a.click(); a.remove();
        b.disabled = false;
      }).catch(function (e) { b.disabled = false; alert('Could not build the file: ' + e.message); });
    });
    out.appendChild(b);
  }

  $('ed-import').addEventListener('change', function (e) {
    var f = e.target.files[0];
    if (!f) return;
    f.text().then(function (t) {
      try { setConfig(LoafOptions.parseImport(t)); $('ed-saved').textContent = 'Imported ' + f.name + '.'; } catch (err) { alert(err.message); }
      e.target.value = '';
    });
  });
  $('ed-export').addEventListener('click', exportConfig);
  $('ed-new').addEventListener('click', function () {
    if (!confirm('Discard your changes and start from the example settings?')) return;
    try { localStorage.removeItem(STORE); } catch (x) { /* ignore */ }
    fetch('config.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).then(setConfig);
  });
  $('ed-preview').addEventListener('click', preview);
  $('ed-publish').addEventListener('click', publishPanel);
  $('ed-title').addEventListener('input', function () { config.loaf_title = $('ed-title').value; save(); });
  load();
  window.LoafEditor = { singleFile: singleFile, getConfig: function () { return config; }, setConfig: setConfig };
})();
