/*!
 * Loaf meeting list viewer: the page a visitor lands on from a meeting list
 * link.  Builds the PDF in the browser, shows it and offers a download.
 * Used by the WordPress plugin and by the standalone app.
 * GPL-2.0-or-later.
 */
(function (root) {
  'use strict';

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'style') e.style.cssText = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function isMobile() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  }

  /**
   * @param {HTMLElement} mount
   * @param {object} cfg  { config, settingId, settingName, fontsUrl, wheelchairUrl, restUrl, nonce,
   *                        canPublish, published, autoDownload, fileName, query, labels }
   */
  function Viewer(mount, cfg) {
    this.mount = mount;
    this.cfg = cfg;
    this.build();
  }

  Viewer.prototype.build = function () {
    var m = this.mount;
    m.innerHTML = '';
    m.classList.add('loaf-viewer');
    this.status = el('div', { class: 'loaf-status', role: 'status', 'aria-live': 'polite' });
    this.spinner = el('span', { class: 'loaf-spinner', 'aria-hidden': 'true' });
    this.msg = el('span', { class: 'loaf-msg' }, 'Preparing the meeting list…');
    this.status.appendChild(this.spinner);
    this.status.appendChild(this.msg);
    this.actions = el('div', { class: 'loaf-actions', hidden: 'hidden' });
    this.notes = el('div', { class: 'loaf-notes' });
    this.frameWrap = el('div', { class: 'loaf-frame', hidden: 'hidden' });
    m.appendChild(this.status);
    m.appendChild(this.actions);
    m.appendChild(this.notes);
    m.appendChild(this.frameWrap);
  };

  Viewer.prototype.setStatus = function (text, busy) {
    this.msg.textContent = text;
    this.spinner.style.display = busy ? '' : 'none';
  };

  function restUrl(base, path, params) {
    var u = base + path;
    var q = Object.keys(params || {}).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    return q ? u + (u.indexOf('?') === -1 ? '?' : '&') + q : u;
  }

  Viewer.prototype.transport = function () {
    var cfg = this.cfg;
    var t = {};
    if (cfg.restUrl) {
      t.bmltProxy = function (rootServer, path) {
        return fetch(restUrl(cfg.restUrl, 'bmlt/' + cfg.settingId, { path: path }), { credentials: 'same-origin' })
          .then(function (r) { if (!r.ok) throw new Error('The BMLT server could not be reached (HTTP ' + r.status + ').'); return r.json(); });
      };
      t.imageProxy = function (url) {
        return fetch(restUrl(cfg.restUrl, 'image/' + cfg.settingId, { url: url }), { credentials: 'same-origin' })
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function (j) { return j.dataUrl; });
      };
    }
    return t;
  };

  Viewer.prototype.run = function () {
    var self = this, cfg = this.cfg;
    this.setStatus('Loading meetings…', true);
    var t = this.transport();
    return root.LoafEngine.generate({
      config: cfg.config,
      settingId: cfg.settingId,
      fontsUrl: cfg.fontsUrl,
      wheelchairUrl: cfg.wheelchairUrl,
      query: cfg.query || root.LoafEngine.queryParams(),
      bmltProxy: t.bmltProxy,
      imageProxy: t.imageProxy,
      progress: function (m) { self.setStatus(m, true); }
    }).then(function (res) {
      self.result = res;
      self.show(res);
      return res;
    }).catch(function (err) {
      self.setStatus('The meeting list could not be created: ' + (err && err.message ? err.message : err), false);
      self.status.classList.add('loaf-error');
      throw err;
    });
  };

  Viewer.prototype.fileName = function () {
    if (this.cfg.fileName) return this.cfg.fileName;
    if (this.result && this.result.fileName) return this.result.fileName;
    return root.LoafEngine.fileName(this.cfg.settingId);
  };

  Viewer.prototype.show = function (res) {
    var self = this, cfg = this.cfg;
    var url = URL.createObjectURL(res.blob);
    this.url = url;
    this.setStatus('Your meeting list is ready: ' + res.meetingCount + ' meetings on ' + res.sheets + (res.sheets === 1 ? ' page.' : ' pages.'), false);
    this.actions.hidden = false;
    this.actions.innerHTML = '';
    var dl = el('a', { class: 'loaf-btn loaf-btn-primary', href: url, download: this.fileName() }, 'Download PDF');
    var open = el('a', { class: 'loaf-btn', href: url, target: '_blank', rel: 'noopener' }, 'Open in a new tab');
    this.actions.appendChild(dl);
    this.actions.appendChild(open);
    if (cfg.canPublish && cfg.restUrl) {
      var pub = el('button', { class: 'loaf-btn', type: 'button' }, 'Save as the published PDF');
      pub.addEventListener('click', function () { self.publish(pub); });
      this.actions.appendChild(pub);
    }
    if (res.warnings && res.warnings.length) {
      this.notes.innerHTML = '';
      var ul = el('ul');
      res.warnings.forEach(function (w) { ul.appendChild(el('li', {}, w)); });
      this.notes.appendChild(el('p', {}, 'Notes:'));
      this.notes.appendChild(ul);
    }
    if (!isMobile() && !cfg.noPreview) {
      this.frameWrap.hidden = false;
      this.frameWrap.innerHTML = '';
      var f = el('iframe', { title: 'Meeting list PDF', src: url });
      this.frameWrap.appendChild(f);
    }
    if (cfg.autoDownload) dl.click();
  };

  Viewer.prototype.publish = function (btn) {
    var self = this, cfg = this.cfg;
    btn.disabled = true;
    btn.textContent = 'Saving…';
    return fetch(restUrl(cfg.restUrl, 'pdf/' + cfg.settingId, { name: this.fileName() }), {
      method: 'POST', credentials: 'same-origin',
      headers: { 'X-WP-Nonce': cfg.nonce, 'Content-Type': 'application/pdf' },
      body: this.result.blob
    }).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.message ? j.message : 'HTTP ' + r.status); return j; });
    }).then(function (j) {
      btn.textContent = 'Saved as the published PDF';
      self.notes.appendChild(el('p', {}, 'Published file: ' + j.url));
      if (typeof cfg.onPublished === 'function') cfg.onPublished(j);
    }).catch(function (e) {
      btn.disabled = false;
      btn.textContent = 'Save as the published PDF';
      self.notes.appendChild(el('p', { class: 'loaf-error' }, 'Could not save: ' + e.message));
    });
  };

  root.LoafViewer = Viewer;
})(typeof self !== 'undefined' ? self : this);
