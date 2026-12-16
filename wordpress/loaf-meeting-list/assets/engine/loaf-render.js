/*!
 * Loaf meeting list engine: layout and PDF writer.
 * Lays the meeting list out in the browser (pages, folds, columns) and
 * writes a vector PDF with jsPDF.  No server-side PDF library is used.
 * GPL-2.0-or-later.
 */
(function (root) {
  'use strict';

  var MM = 96 / 25.4;          // CSS px per mm
  var PT_PER_PX = 0.75;        // PDF points per CSS px
  var PT_PER_MM = 72 / 25.4;

  var SIZES = {
    letter: [215.9, 279.4], legal: [215.9, 355.6], ledger: [279.4, 431.8], tabloid: [279.4, 431.8],
    A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148], '5inch': [197.2, 279.4]
  };
  function sizeOf(name, orient) {
    var s = SIZES[name] || SIZES[String(name).toLowerCase()] || SIZES.letter;
    var w = Math.min(s[0], s[1]), h = Math.max(s[0], s[1]);
    return orient === 'L' ? [h, w] : [w, h];
  }

  var FONT_FILES = {
    dejavusanscondensed: { normal: 'DejaVuSansCondensed.ttf', bold: 'DejaVuSansCondensed-Bold.ttf', italic: 'DejaVuSansCondensed-Oblique.ttf', bolditalic: 'DejaVuSansCondensed-BoldOblique.ttf' },
    dejavuserifcondensed: { normal: 'DejaVuSerifCondensed.ttf', bold: 'DejaVuSerifCondensed-Bold.ttf', italic: 'DejaVuSerifCondensed-Italic.ttf', bolditalic: 'DejaVuSerifCondensed-BoldItalic.ttf' },
    dejavusansmono: { normal: 'DejaVuSansMono.ttf', bold: 'DejaVuSansMono-Bold.ttf', italic: 'DejaVuSansMono-Oblique.ttf', bolditalic: 'DejaVuSansMono-BoldOblique.ttf' }
  };
  var CORE = {
    chelvetica: { css: 'Arial, Helvetica, "Liberation Sans", "Nimbus Sans", sans-serif', pdf: 'helvetica', fallback: 'dejavusanscondensed' },
    ctimes: { css: '"Times New Roman", Times, "Liberation Serif", "Nimbus Roman", serif', pdf: 'times', fallback: 'dejavuserifcondensed' },
    ccourier: { css: '"Courier New", Courier, "Liberation Mono", "Nimbus Mono PS", monospace', pdf: 'courier', fallback: 'dejavusansmono' }
  };
  var SANS = ['arial', 'helvetica', 'arial narrow', 'arialnarrow', 'verdana', 'tahoma', 'trebuchet ms', 'segoe ui', 'calibri', 'open sans', 'roboto', 'lato', 'sans-serif', 'sans', 'freesans', 'dejavusans', 'dejavu sans', 'dejavusanscondensed', 'dejavu sans condensed', 'chelvetica', 'liberation sans'];
  var SERIF = ['times', 'times new roman', 'georgia', 'garamond', 'book antiqua', 'palatino', 'palatino linotype', 'cambria', 'serif', 'freeserif', 'dejavuserif', 'dejavuserifcondensed', 'dejavu serif', 'ctimes', 'liberation serif'];
  var MONO = ['courier', 'courier new', 'monospace', 'consolas', 'lucida console', 'dejavusansmono', 'dejavu sans mono', 'ccourier', 'freemono', 'liberation mono'];
  var WINANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

  function cssFamily(key, gfont) {
    if (CORE[key]) return CORE[key].css;
    if (key === 'gfont' && gfont) return '"loaf-gfont", "loaf-' + gfont.fallback + '"';
    return '"loaf-' + key + '"';
  }

  /* ---- Google fonts (static TTF files from Fontsource, a Google Fonts mirror) ---- */
  var FONTSOURCE_API = 'https://api.fontsource.org/v1/fonts/';
  function parseRanges(str) {
    return String(str || '').split(',').map(function (r) {
      var m = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(r.trim());
      if (!m) return null;
      if (m[1].indexOf('?') !== -1) return [parseInt(m[1].replace(/\?/g, '0'), 16), parseInt(m[1].replace(/\?/g, 'F'), 16)];
      var a = parseInt(m[1], 16);
      return [a, m[2] ? parseInt(m[2], 16) : a];
    }).filter(Boolean);
  }
  function covers(ranges, str) {
    for (var i = 0; i < str.length; i++) {
      var c = str.codePointAt(i);
      if (c > 0xffff) i++;
      if (c <= 32) continue;
      var ok = false;
      for (var j = 0; j < ranges.length; j++) if (c >= ranges[j][0] && c <= ranges[j][1]) { ok = true; break; }
      if (!ok) return false;
    }
    return true;
  }
  function nearestWeight(weights, want, min) {
    var list = (weights || []).map(Number).filter(function (w) { return !min || w >= min; });
    if (!list.length) list = (weights || []).map(Number);
    list.sort(function (a, b) { return Math.abs(a - want) - Math.abs(b - want) || b - a; });
    return list[0];
  }
  function keyFromComputed(fam) {
    var m = /loaf-([a-z]+)/.exec(fam);
    if (m) return m[1];
    var f = fam.toLowerCase();
    if (f.indexOf('times') !== -1) return 'ctimes';
    if (f.indexOf('courier') !== -1) return 'ccourier';
    return 'chelvetica';
  }

  function parseColor(c) {
    var m = /rgba?\(([^)]+)\)/.exec(c || '');
    if (!m) return null;
    var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat);
    var a = p.length > 3 ? p[3] : 1;
    if (a === 0) return null;
    return { r: p[0], g: p[1], b: p[2], a: a };
  }

  function arrayBufferToBase64(buf) {
    var bytes = new Uint8Array(buf), bin = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }
  function blobToDataUrl(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
  }
  function loadImage(src) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error('Image failed to load: ' + src)); };
      img.src = src;
    });
  }
  function nextFrame() { return new Promise(function (r) { setTimeout(r, 0); }); }

  /* ------------------------------------------------------------------ *
   * Page geometry for each fold
   * ------------------------------------------------------------------ */
  function geometry(o) {
    var fold = o.page_fold || 'quad';
    var size = o.page_size || 'letter';
    var orient = o.page_orientation === 'P' ? 'P' : 'L';
    var g = { fold: fold, columns: 1, footer: false, logical: null, sheet: null, impose: 'none' };
    var halfSizes = { letter: [139.7, 215.9], legal: [177.8, 215.9], ledger: sizeOf('letter', 'P'), A4: sizeOf('A5', 'P'), A5: sizeOf('A6', 'P'), '5inch': [197.2, 279.4] };
    var flyerSizes = { letter: [93.13, 215.9], legal: [118.53, 215.9], ledger: [143.93, 279.4], A4: [99.0, 210.0] };
    var pocketSizes = { letter: [279.4, 107.95], legal: [355.6, 107.95], ledger: [431.8, 139.7], A4: [297.0, 105.0] };
    if (fold === 'half' && halfSizes[size]) {
      g.logical = halfSizes[size]; g.footer = true; g.impose = 'booklet';
      g.sheet = size === '5inch' ? [279.4, 197.2] : sizeOf(size, 'L');
    } else if (fold === 'flyer' && flyerSizes[size]) {
      g.logical = flyerSizes[size]; g.impose = 'flyer'; g.sheet = sizeOf(size, 'L');
    } else if (fold === 'pocket' && pocketSizes[size]) {
      g.logical = pocketSizes[size]; g.impose = 'pocket'; g.columns = 4; g.sheet = sizeOf(size, 'L');
    } else if (size === '5inch') {
      g.fold = 'full'; g.logical = [197.2, 279.4]; g.footer = true;
    } else if (fold === 'full' || fold === 'half' || fold === 'flyer' || fold === 'pocket') {
      g.fold = fold === 'full' ? 'full' : fold;
      g.logical = sizeOf(size, orient); g.footer = fold === 'full' || fold === 'half';
      if (fold === 'pocket') g.columns = 4;
    } else {
      g.logical = sizeOf(size, orient);
      g.columns = fold === 'tri' ? 3 : 4;
    }
    if (g.fold === 'full' && o.booklet_pages) g.impose = 'fullbooklet';
    if (!g.sheet) g.sheet = g.logical;
    return g;
  }

  function bookletPages(np, backcover) {
    var last = np;
    np = 4 * Math.ceil(np / 4);
    var pp = [];
    for (var i = 1; i <= np / 2; i++) {
      var p1 = np - i + 1;
      if (backcover) {
        if (i === 1) p1 = last;
        else if (p1 >= last) p1 = 0;
      }
      pp.push(i % 2 === 1 ? [p1, i] : [i, p1]);
    }
    return pp;
  }

  /* ------------------------------------------------------------------ *
   * Renderer
   * ------------------------------------------------------------------ */
  function Renderer(cfg) {
    this.o = cfg.options;
    this.fontsUrl = (cfg.fontsUrl || '').replace(/\/?$/, '/');
    this.imageProxy = cfg.imageProxy || null;
    this.progress = cfg.progress || function () {};
    this.container = cfg.container || document.body;
    this.keepFrame = !!cfg.keepFrame;
    this.images = {};
    this.imageCount = 0;
    this.warnings = [];
    this.fontData = {};
  }

  Renderer.prototype.baseKey = function () {
    if (this.gfont) return 'gfont';
    var b = String(this.o.base_font || 'dejavusanscondensed').toLowerCase();
    if (FONT_FILES[b] || CORE[b]) return b;
    if (b === 'arial' || b === 'helvetica') return 'chelvetica';
    if (b === 'times') return 'ctimes';
    if (b === 'courier') return 'ccourier';
    return 'dejavusanscondensed';
  };
  Renderer.prototype.mapFamily = function (familyList) {
    var base = this.baseKey();
    var core = !!CORE[base];
    var names = String(familyList).split(',').map(function (s) { return s.trim().replace(/^['"]|['"]$/g, '').toLowerCase(); });
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      if (this.gfont && n === this.gfont.family.toLowerCase()) return 'gfont';
      if (FONT_FILES[n]) return core ? ({ dejavusanscondensed: 'chelvetica', dejavuserifcondensed: 'ctimes', dejavusansmono: 'ccourier' })[n] : n;
      if (CORE[n]) return core ? n : CORE[n].fallback;
      if (SANS.indexOf(n) !== -1) return core ? 'chelvetica' : 'dejavusanscondensed';
      if (SERIF.indexOf(n) !== -1) return core ? 'ctimes' : 'dejavuserifcondensed';
      if (MONO.indexOf(n) !== -1) return core ? 'ccourier' : 'dejavusansmono';
    }
    return base;
  };

  Renderer.prototype.createFrame = function () {
    var iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('tabindex', '-1');
    iframe.style.cssText = 'position:absolute;left:-30000px;top:0;width:2400px;height:2000px;border:0;visibility:hidden;';
    this.container.appendChild(iframe);
    var doc = iframe.contentDocument;
    doc.open();
    doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>');
    doc.close();
    this.iframe = iframe;
    this.doc = doc;
    var o = this.o, css = '';
    var self = this;
    Object.keys(FONT_FILES).forEach(function (k) {
      var f = FONT_FILES[k];
      [['normal', 'normal', 'normal'], ['bold', 'bold', 'normal'], ['italic', 'normal', 'italic'], ['bolditalic', 'bold', 'italic']].forEach(function (v) {
        css += "@font-face{font-family:'loaf-" + k + "';src:url('" + self.fontsUrl + f[v[0]] + "') format('truetype');font-weight:" + v[1] + ';font-style:' + v[2] + ';}\n';
      });
    });
    if (this.gfont) css += this.gfontCss();
    var sec = function (name, fs, lh) {
      return '.sec-' + name + '{font-size:' + fs + 'pt;line-height:' + lh + ';}\n' +
        '.sec-' + name + ' td,.sec-' + name + ' th{font-size:' + fs + 'pt;line-height:' + lh + ';}\n';
    };
    css += 'html,body{margin:0;padding:0;background:#fff;}\n' +
      'body{font-family:' + cssFamily(this.baseKey(), this.gfont) + ';color:#000;font-size:7pt;-webkit-font-smoothing:none;text-rendering:geometricPrecision;font-kerning:none;font-variant-ligatures:none;}\n' +
      '*{font-kerning:none;font-variant-ligatures:none;}\n' +
      '.loaf-page{position:relative;overflow:hidden;background:#fff;margin:0 0 20px 0;}\n' +
      '.loaf-col{position:absolute;display:flow-root;}\n' +
      '.loaf-piece{display:flow-root;}\n' +
      '.loaf-piece p{margin:0 0 1pt 0;padding:0 0 1pt 0;}\n' +
      'table{border-collapse:collapse;margin-top:0;margin-bottom:0;}\n' +
      'td p,th p{margin:0;}\n' +
      'th{background-color:lightgrey;color:black;}\n' +
      'h1{border-bottom:0.075cm solid #000;border-top:0.075cm solid #000;color:#000066;font-size:26pt;font-weight:normal;margin:18pt 0 6pt 0;}\n' +
      'h2{background-color:black;color:white;font-weight:bold;margin-top:0;margin-bottom:1pt;padding:2pt 0;text-align:center;}\n' +
      'h3{color:#000;font-size:26pt;font-weight:normal;margin:0 0 6pt 0;}\n' +
      'h4{color:#9f2b1e;font-size:13pt;font-variant:small-caps;margin:10pt 0 7pt 0;}\n' +
      'h5{color:#000044;font-size:11pt;font-style:italic;font-weight:bold;margin:8pt 0 4pt 0;}\n' +
      'h6{color:#333;font-size:9.5pt;font-weight:bold;margin:6pt 0 0 0;}\n' +
      'hr{border:0;border-top:1px solid #999;height:0;margin:1pt 0;}\n' +
      'a{color:#000066;text-decoration:underline;}\n' +
      'ul,ol{margin:0 0 0 0;padding-left:1.6em;}\n' +
      'img{max-width:100%;height:auto;}\n' +
      'img.aligncenter{display:block;margin-left:auto;margin-right:auto;}\n' +
      '.aligncenter{text-align:center;}\n.alignright{float:right;}\n.alignleft{float:left;}\n' +
      'img.alignright{margin:0 0 2px 7px;}\nimg.alignleft{margin:0 7px 2px 0;}\n' +
      '.loaf-footer{position:absolute;left:0;right:0;text-align:center;font-style:italic;line-height:1.2;}\n' +
      '.loaf-pageheader{position:absolute;vertical-align:top;text-align:center;font-weight:bold;}\n' +
      '.loaf-pageheader p{margin:0;}\n' +
      sec('front_page', o.front_page_font_size, o.front_page_line_height) +
      sec('content', o.content_font_size, o.content_line_height) +
      sec('custom_section', o.custom_section_font_size, o.custom_section_line_height);
    if (o.weekday_language === 'fa') css += '.sec-content{direction:rtl;}\n';
    var style = doc.createElement('style');
    style.textContent = css;
    doc.head.appendChild(style);
  };

  Renderer.prototype.destroy = function () {
    if (this.iframe && this.iframe.parentNode && !this.keepFrame) this.iframe.parentNode.removeChild(this.iframe);
  };

  /* -------------------- images -------------------- */
  Renderer.prototype.resolveImage = function (src) {
    var self = this;
    if (this.images[src]) return this.images[src];
    var p = (function () {
      if (/^data:/i.test(src)) return Promise.resolve(src);
      var abs;
      try { abs = new URL(src, document.baseURI).href; } catch (e) { abs = src; }
      return fetch(abs, { mode: 'cors', credentials: 'omit' })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(blobToDataUrl)
        .catch(function (err) {
          if (self.imageProxy) return self.imageProxy(abs);
          throw err;
        });
    })().then(function (dataUrl) {
      return loadImage(dataUrl).then(function (img) {
        var fmt = /^data:image\/(png|jpe?g)/i.exec(dataUrl);
        var info = { id: 'img' + (self.imageCount++), w: img.naturalWidth, h: img.naturalHeight, dataUrl: dataUrl, format: fmt ? (fmt[1].toLowerCase() === 'png' ? 'PNG' : 'JPEG') : null, el: img };
        if (!info.format) {
          // Convert GIF/WebP/SVG to PNG for the PDF.
          var c = document.createElement('canvas');
          c.width = Math.max(1, img.naturalWidth || 300); c.height = Math.max(1, img.naturalHeight || 150);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          info.dataUrl = c.toDataURL('image/png');
          info.format = 'PNG';
          info.w = c.width; info.h = c.height;
        }
        return info;
      });
    }).catch(function (err) {
      self.warnings.push('An image could not be included (' + src + '): ' + err.message);
      return null;
    });
    this.images[src] = p;
    return p;
  };

  /* -------------------- HTML preparation -------------------- */
  Renderer.prototype.parse = function (html) {
    var tpl = this.doc.createElement('template');
    tpl.innerHTML = html;
    var frag = tpl.content;
    var self = this;
    frag.querySelectorAll('script,style,iframe,object,embed,link,meta').forEach(function (n) { n.remove(); });
    frag.querySelectorAll('*').forEach(function (el) {
      for (var i = el.attributes.length - 1; i >= 0; i--) {
        if (/^on/i.test(el.attributes[i].name)) el.removeAttribute(el.attributes[i].name);
      }
      if (el.style && el.style.fontFamily) el.style.fontFamily = cssFamily(self.mapFamily(el.style.fontFamily), self.gfont);
      if (el.tagName === 'FONT') {
        if (el.getAttribute('face')) { el.style.fontFamily = cssFamily(self.mapFamily(el.getAttribute('face')), self.gfont); el.removeAttribute('face'); }
        if (el.getAttribute('color')) el.style.color = el.getAttribute('color');
      }
    });
    return frag;
  };

  /** Load images in a fragment and give each a fixed size so layout is synchronous. */
  Renderer.prototype.prepareImages = function (frag) {
    var self = this;
    var imgs = Array.prototype.slice.call(frag.querySelectorAll('img'));
    return Promise.all(imgs.map(function (img) {
      var qr = img.getAttribute('data-loaf-qr');
      if (qr !== null) {
        try {
          var q = root.qrcode(0, 'M'); q.addData(qr); q.make();
          img.setAttribute('src', q.createDataURL(4, 0));
        } catch (e) { self.warnings.push('QR code could not be created: ' + e.message); }
        return null;
      }
      var src = img.getAttribute('src');
      if (!src) { img.remove(); return null; }
      return self.resolveImage(src).then(function (info) {
        if (!info) { img.setAttribute('data-loaf-missing', '1'); img.setAttribute('src', 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'); return; }
        img.setAttribute('src', info.dataUrl);
        img.setAttribute('data-loaf-img', info.id);
        var wa = img.getAttribute('width'), ha = img.getAttribute('height');
        if (!wa && !ha && !img.style.width && !img.style.height) {
          img.setAttribute('width', info.w); img.setAttribute('height', info.h);
        } else if (wa && !ha && !img.style.height) {
          img.setAttribute('height', Math.round(parseFloat(wa) * info.h / Math.max(1, info.w)));
        } else if (ha && !wa && !img.style.width) {
          img.setAttribute('width', Math.round(parseFloat(ha) * info.w / Math.max(1, info.h)));
        }
      });
    }));
  };

  var CONTAINER_TAGS = { DIV: 1, SECTION: 1, ARTICLE: 1, CENTER: 1, MAIN: 1, HEADER: 1, FOOTER: 1, FIGURE: 1 };
  var BLOCK_TAGS = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|CENTER|DIV|DL|FIELDSET|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HR|MAIN|NAV|OL|P|PRE|SECTION|TABLE|UL)$/;

  function hasBox(el) {
    var st = (el.getAttribute && el.getAttribute('style')) || '';
    return /border|background|padding|height/i.test(st);
  }
  /** Split a fragment into top-level blocks, opening plain wrapper <div>s. */
  Renderer.prototype.blocks = function (frag) {
    var out = [];
    var inline = null;
    var doc = this.doc;
    function flushInline() {
      if (inline) {
        if (inline.textContent.trim() !== '' || inline.querySelector('img,br')) out.push(inline);
        inline = null;
      }
    }
    function walk(nodes, wrapperChain) {
      nodes.forEach(function (n) {
        if (n.nodeType === 3 || (n.nodeType === 1 && !BLOCK_TAGS.test(n.tagName) && !n.hasAttribute('data-loaf-break') && !n.hasAttribute('data-loaf-footer'))) {
          if (n.nodeType === 3 && n.nodeValue.trim() === '' && !inline) return;
          if (n.nodeType === 8) return;
          if (!inline) inline = wrap(doc.createElement('div'), wrapperChain);
          (inline.__leaf || inline).appendChild(n);
          return;
        }
        if (n.nodeType !== 1) return;
        flushInline();
        if (n.hasAttribute('data-loaf-break') || n.hasAttribute('data-loaf-footer')) { out.push(n); return; }
        var blockKids = Array.prototype.some.call(n.childNodes, function (c) { return c.nodeType === 1 && (BLOCK_TAGS.test(c.tagName) || c.hasAttribute('data-loaf-break')); });
        if (CONTAINER_TAGS[n.tagName] && blockKids && !hasBox(n)) {
          var shell = n.cloneNode(false);
          walk(Array.prototype.slice.call(n.childNodes), wrapperChain.concat([shell]));
          flushInline();
          return;
        }
        // Markers inside other elements cannot be honoured: drop them.
        n.querySelectorAll('[data-loaf-break],[data-loaf-footer]').forEach(function (m) { m.remove(); });
        out.push(wrap(n, wrapperChain));
      });
    }
    function wrap(node, chain) {
      if (!chain.length) return node;
      var outer = null, cur = null;
      chain.forEach(function (sh) {
        var c = sh.cloneNode(false);
        if (!outer) outer = c; else cur.appendChild(c);
        cur = c;
      });
      cur.appendChild(node);
      outer.__leaf = node.nodeType === 1 && node.tagName === 'DIV' && !node.attributes.length ? node : cur;
      if (node.nodeType === 1 && node.tagName === 'DIV' && !node.attributes.length) outer.__leaf = node;
      return outer;
    }
    walk(Array.prototype.slice.call(frag.childNodes), []);
    flushInline();
    return out;
  };

  /* -------------------- pagination -------------------- */
  Renderer.prototype.newPage = function () {
    var g = this.g, o = this.o, doc = this.doc;
    var page = doc.createElement('div');
    page.className = 'loaf-page';
    page.style.width = g.logical[0] + 'mm';
    page.style.height = g.logical[1] + 'mm';
    doc.body.appendChild(page);
    var info = { el: page, number: this.pages.length + 1, footer: this.footerOn ? this.footerName : null, top: parseFloat(o.margin_top) };
    this.pages.push(info);
    if (this.pageHeaderHtml) {
      var h = doc.createElement('div');
      h.className = 'loaf-pageheader';
      h.style.cssText = 'left:' + o.margin_left + 'mm;right:' + o.margin_right + 'mm;top:' + o.margin_header + 'mm;color:' + o.pageheader_textcolor +
        ';background-color:' + o.pageheader_backgroundcolor + ';font-size:' + o.pageheader_fontsize + 'pt;line-height:' + o.content_line_height + ';';
      h.innerHTML = this.pageHeaderHtml;
      page.appendChild(h);
      var bottom = (h.getBoundingClientRect().bottom - page.getBoundingClientRect().top) / MM;
      info.top = Math.max(info.top, bottom + 1.5);
    }
    this.page = info;
    this.startRegion(info.top, this.nCols);
    return info;
  };
  Renderer.prototype.contentBottom = function () {
    var g = this.g, o = this.o;
    var b = g.logical[1] - parseFloat(o.margin_bottom);
    if (g.footer) {
      var fh = parseFloat(o.pagenumbering_font_size) * 1.25 / PT_PER_MM;
      b = Math.min(b, g.logical[1] - parseFloat(o.margin_footer) - fh - 1);
    }
    return b;
  };
  Renderer.prototype.startRegion = function (topMm, n) {
    var o = this.o, g = this.g;
    var gap = parseFloat(o.column_gap) || 0;
    var left = parseFloat(o.margin_left), right = parseFloat(o.margin_right);
    var width = g.logical[0] - left - right;
    n = Math.max(1, n || 1);
    var colW = n > 1 ? (width - gap * (n - 1)) / n : width;
    this.region = { top: topMm, n: n, colW: colW, gap: gap, left: left, index: -1 };
    this.nextColumnInRegion();
  };
  Renderer.prototype.nextColumnInRegion = function () {
    var r = this.region;
    r.index++;
    var col = this.doc.createElement('div');
    col.className = 'loaf-col';
    col.style.left = (r.left + r.index * (r.colW + r.gap)) + 'mm';
    col.style.top = r.top + 'mm';
    col.style.width = r.colW + 'mm';
    this.page.el.appendChild(col);
    this.col = col;
    this.colUsed = 0;
    this.colCount = 0;
    this.avail = (this.contentBottom() - r.top) * MM;
  };
  Renderer.prototype.columnBreak = function () {
    if (this.region.index + 1 < this.region.n) this.nextColumnInRegion();
    else this.newPage();
  };
  Renderer.prototype.pageBreak = function () {
    this.newPage();
  };
  /** Bottom of the content placed so far on the current page, across all columns of the region. */
  Renderer.prototype.regionBottomMm = function () {
    var pageTop = this.page.el.getBoundingClientRect().top;
    var max = this.region.top;
    this.page.el.querySelectorAll('.loaf-col').forEach(function (c) {
      var b = (c.getBoundingClientRect().bottom - pageTop) / MM;
      if (c.childNodes.length && b > max) max = b;
    });
    return max;
  };
  Renderer.prototype.setColumns = function (n) {
    if (n === this.nCols) return;
    this.nCols = n;
    var top = this.colCount ? this.regionBottomMm() + 1 : this.region.top;
    if (this.colCount && top >= this.contentBottom() - 5) { this.newPage(); return; }
    if (this.col && !this.col.childNodes.length) this.col.remove();
    this.startRegion(top, n);
  };

  Renderer.prototype.measure = function (piece) {
    var r = piece.getBoundingClientRect();
    return r.height;
  };
  Renderer.prototype.tryPlace = function (piece) {
    this.col.appendChild(piece);
    var h = this.measure(piece);
    if (this.colUsed + h <= this.avail + 0.5) {
      this.colUsed += h;
      this.colCount++;
      return true;
    }
    this.col.removeChild(piece);
    return false;
  };
  Renderer.prototype.forcePlace = function (piece) {
    this.col.appendChild(piece);
    this.colUsed += this.measure(piece);
    this.colCount++;
  };

  Renderer.prototype.makePiece = function (section, node) {
    var w = this.doc.createElement('div');
    w.className = 'loaf-piece sec-' + section;
    if (node) w.appendChild(node);
    return w;
  };

  /** Split an oversize piece (tables by rows, lists by items). Returns [first, rest] or null. */
  Renderer.prototype.split = function (piece) {
    var avail = this.avail - this.colUsed;
    var inner = piece.firstChild;
    var leaf = inner;
    while (leaf && leaf.nodeType === 1 && leaf.childNodes.length === 1 && CONTAINER_TAGS[leaf.tagName] && leaf.firstChild.nodeType === 1) leaf = leaf.firstChild;
    if (!leaf || leaf.nodeType !== 1) return null;
    var table = leaf.tagName === 'TABLE' ? leaf : null;
    if (table) {
      var rows = Array.prototype.slice.call(table.rows);
      if (rows.length < 2) return null;
      this.col.appendChild(piece);
      var top = piece.getBoundingClientRect().top;
      var cut = 0;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].parentNode && rows[i].parentNode.tagName === 'THEAD') continue;
        if (rows[i].getBoundingClientRect().bottom - top > avail) break;
        cut = i + 1;
      }
      this.col.removeChild(piece);
      if (cut === 0 || cut >= rows.length) return null;
      var rest = piece.cloneNode(true);
      var restRows = Array.prototype.slice.call(rest.querySelector('table').rows);
      for (var j = rows.length - 1; j >= cut; j--) { if (!rows[j].parentNode || rows[j].parentNode.tagName !== 'THEAD') rows[j].remove(); }
      for (var k = 0; k < cut; k++) { if (!restRows[k].parentNode || restRows[k].parentNode.tagName !== 'THEAD') restRows[k].remove(); }
      return [piece, rest];
    }
    if (leaf.tagName === 'UL' || leaf.tagName === 'OL') {
      var items = Array.prototype.slice.call(leaf.children);
      if (items.length < 2) return null;
      this.col.appendChild(piece);
      var t2 = piece.getBoundingClientRect().top, c2 = 0;
      for (var a = 0; a < items.length; a++) {
        if (items[a].getBoundingClientRect().bottom - t2 > avail) break;
        c2 = a + 1;
      }
      this.col.removeChild(piece);
      if (c2 === 0 || c2 >= items.length) return null;
      var rest2 = piece.cloneNode(true);
      var restList = rest2.querySelector(leaf.tagName.toLowerCase());
      var restItems = Array.prototype.slice.call(restList.children);
      for (var b = items.length - 1; b >= c2; b--) items[b].remove();
      for (var c = 0; c < c2; c++) restItems[c].remove();
      if (leaf.tagName === 'OL') restList.setAttribute('start', (parseInt(leaf.getAttribute('start') || '1', 10) + c2));
      return [piece, rest2];
    }
    return null;
  };

  Renderer.prototype.placeFlowPiece = function (piece) {
    var guard = 0;
    while (guard++ < 500) {
      if (this.tryPlace(piece)) return;
      var parts = this.split(piece);
      if (parts) {
        this.forcePlace(parts[0]);
        this.columnBreak();
        piece = parts[1];
        continue;
      }
      if (this.colCount === 0) { this.forcePlace(piece); return; }
      this.columnBreak();
    }
  };

  Renderer.prototype.placeMeeting = function (item) {
    var doc = this.doc;
    var build = function (header) {
      var w = doc.createElement('div');
      w.className = 'loaf-piece sec-content';
      w.innerHTML = header + item.html;
      return w;
    };
    var piece = build(item.header);
    if (this.tryPlace(piece)) return;
    if (this.colCount === 0) { this.forcePlace(piece); return; }
    this.columnBreak();
    var header = item.header || item.cont || '';
    piece = build(header);
    if (!this.tryPlace(piece)) this.forcePlace(piece);
  };

  Renderer.prototype.prepareMeetingImages = function (items) {
    // All meeting HTML shares a few images (the wheelchair icon); load them once.
    var self = this;
    var srcs = {};
    items.forEach(function (it) {
      if (it.t !== 'meeting') return;
      var re = /<img[^>]+src=["']([^"']+)["']/gi, m;
      var s = it.html;
      while ((m = re.exec(s)) !== null) srcs[m[1]] = 1;
    });
    return Promise.all(Object.keys(srcs).map(function (src) {
      return self.resolveImage(src).then(function (info) { return [src, info]; });
    })).then(function (pairs) {
      var map = {};
      pairs.forEach(function (p) { map[p[0]] = p[1]; });
      items.forEach(function (it) {
        if (it.t !== 'meeting') return;
        it.html = it.html.replace(/<img([^>]+)src=(["'])([^"']+)\2/gi, function (all, pre, q, src) {
          var info = map[src];
          if (!info) return '<img data-loaf-missing="1"' + pre + 'src=' + q + 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' + q;
          return '<img data-loaf-img="' + info.id + '"' + pre + 'src=' + q + info.dataUrl + q;
        });
      });
    });
  };

  Renderer.prototype.layout = function (items) {
    var self = this, o = this.o;
    this.pages = [];
    this.nCols = this.g.columns;
    this.footerName = 'nonmeeting';
    this.footerOn = true;
    this.pageHeaderHtml = '';
    // The page header is set before the first page exists.
    var i = 0;
    while (i < items.length && (items[i].t === 'pageheader' || items[i].t === 'footer')) {
      if (items[i].t === 'pageheader') this.pageHeaderHtml = items[i].html;
      else this.footerName = items[i].name;
      i++;
    }
    this.newPage();
    var steps = 0;
    var chain = Promise.resolve();
    items.forEach(function (item) {
      chain = chain.then(function () {
        steps++;
        if (steps % 60 === 0) {
          self.progress('Laying out page ' + self.pages.length + '…');
          return nextFrame().then(function () { self.placeItem(item); });
        }
        self.placeItem(item);
      });
    });
    return chain;
  };

  Renderer.prototype.placeItem = function (item) {
    var self = this;
    switch (item.t) {
      case 'pageheader':
        this.pageHeaderHtml = item.html;
        return;
      case 'footer':
        this.footerName = item.name;
        if (this.footerOn) this.page.footer = item.name;
        return;
      case 'columns':
        this.setColumns(item.n);
        return;
      case 'meeting':
        this.placeMeeting(item);
        return;
      case 'html':
        item.blocks.forEach(function (b) {
          if (b.nodeType === 1 && b.hasAttribute('data-loaf-break')) {
            if (b.getAttribute('data-loaf-break') === 'page') self.pageBreak();
            else if (self.region.n > 1) self.columnBreak();
            else self.pageBreak();
            return;
          }
          if (b.nodeType === 1 && b.hasAttribute('data-loaf-footer')) {
            var on = b.getAttribute('data-loaf-footer') === 'on';
            self.footerOn = on;
            self.page.footer = on ? self.footerName : null;
            return;
          }
          self.placeFlowPiece(self.makePiece(item.section, b));
        });
        return;
    }
  };

  Renderer.prototype.finishPages = function () {
    var o = this.o, g = this.g, doc = this.doc, self = this;
    var total = this.pages.length;
    var footers = { nonmeeting: o.nonmeeting_footer, meeting1: o.meeting1_footer, meeting2: o.meeting2_footer };
    this.pages.forEach(function (p) {
      p.el.querySelectorAll('.loaf-col').forEach(function (c) { if (!c.childNodes.length) c.remove(); });
      if (g.footer && p.footer && footers[p.footer]) {
        var text = String(footers[p.footer]).replace(/\{PAGENO\}/gi, String(p.number)).replace(/\{nbpg\}/gi, String(total)).replace(/\{nb\}/gi, String(total));
        var f = doc.createElement('div');
        f.className = 'loaf-footer';
        f.style.bottom = o.margin_footer + 'mm';
        f.style.fontSize = o.pagenumbering_font_size + 'pt';
        f.innerHTML = text;
        p.el.appendChild(f);
      }
      if (o.column_line && (g.fold === 'tri' || g.fold === 'quad')) {
        var n = g.columns;
        var left = parseFloat(o.margin_left), width = g.logical[0] - left - parseFloat(o.margin_right);
        for (var i = 1; i < n; i++) {
          var line = doc.createElement('div');
          line.style.cssText = 'position:absolute;top:' + o.margin_top + 'mm;bottom:' + o.margin_bottom + 'mm;width:0;border-left:1px solid ' + o.col_color + ';left:' + (left + width * i / n) + 'mm;';
          p.el.insertBefore(line, p.el.firstChild);
        }
      }
    });
    // Booklets may only use the pages they need; drop a trailing empty page.
    var last = this.pages[this.pages.length - 1];
    if (this.pages.length > 1 && !last.el.querySelector('.loaf-col')) {
      last.el.remove();
      this.pages.pop();
    }
    this.pages.forEach(function (p, i) { p.index = i; });
    return self;
  };

  /* -------------------- PDF output -------------------- */
  Renderer.prototype.sheets = function () {
    var g = this.g, n = this.pages.length, sheets = [];
    var L = g.logical, S = g.sheet;
    if (g.impose === 'booklet') {
      var pw = S[0] / 2, ph = S[1];
      var sc = Math.min(pw / L[0], ph / L[1]);
      bookletPages(n, true).forEach(function (pair) {
        sheets.push({ size: S, place: [{ page: pair[0] - 1, x: 0, y: 0, scale: sc }, { page: pair[1] - 1, x: pw, y: 0, scale: sc }] });
      });
    } else if (g.impose === 'flyer') {
      var fw = S[0] / 3;
      var s1 = Math.min(fw / L[0], S[1] / L[1]);
      for (var p = 0; p < Math.min(n, 2); p++) {
        sheets.push({ size: S, place: [0, 1, 2].map(function (k) { return { page: p, x: fw * k, y: 0, scale: s1 }; }), flyerLines: true });
      }
    } else if (g.impose === 'pocket') {
      var fh = S[1] / 2;
      var s2 = Math.min(S[0] / L[0], fh / L[1]);
      for (var q = 0; q < Math.min(n, 2); q++) {
        sheets.push({ size: S, place: [{ page: q, x: 0, y: 0, scale: s2 }, { page: q, x: 0, y: fh, scale: s2 }] });
      }
    } else if (g.impose === 'fullbooklet') {
      var padded = 4 * Math.ceil(n / 4);
      for (var a = 0; a < n - 1; a++) sheets.push({ size: L, place: [{ page: a, x: 0, y: 0, scale: 1 }] });
      for (var b = n - 1; b < padded - 1; b++) sheets.push({ size: L, place: [] });
      sheets.push({ size: L, place: [{ page: n - 1, x: 0, y: 0, scale: 1 }] });
    } else {
      for (var c = 0; c < n; c++) sheets.push({ size: L, place: [{ page: c, x: 0, y: 0, scale: 1 }] });
    }
    return sheets;
  };

  /** Collect the font faces actually used, so only those are embedded. */
  Renderer.prototype.collectFaces = function () {
    var faces = {};
    var win = this.iframe.contentWindow;
    var self = this;
    var core = !!CORE[this.baseKey()];
    var needFallback = false;
    var walker = this.doc.createTreeWalker(this.doc.body, NodeFilter.SHOW_TEXT);
    var n;
    var seen = new Map();
    while ((n = walker.nextNode())) {
      if (!n.nodeValue.trim()) continue;
      var el = n.parentNode;
      var key = seen.get(el);
      if (!key) {
        var cs = win.getComputedStyle(el);
        var fam = keyFromComputed(cs.fontFamily);
        key = fam + '|' + styleName(cs);
        seen.set(el, key);
      }
      if (key.split('|')[0] === 'gfont') {
        var sn0 = key.split('|')[1];
        (n.nodeValue.match(/\S+/g) || []).forEach(function (w) {
          var sub = self.gfontSubsetFor(w);
          faces[sub ? 'gfont:' + sub.name + '|' + sn0 : self.gfont.fallback + '|' + sn0] = 1;
        });
        continue;
      }
      faces[key] = 1;
      if (CORE[key.split('|')[0]] && !isWinAnsi(n.nodeValue)) {
        needFallback = true;
        faces[CORE[key.split('|')[0]].fallback + '|' + key.split('|')[1]] = 1;
      }
    }
    // List bullets are drawn with the base font.
    if (this.doc.querySelector('li')) faces[self.markerFontKey() + '|normal'] = 1;
    return Object.keys(faces);
  };
  function styleName(cs) {
    var bold = parseInt(cs.fontWeight, 10) >= 600 || cs.fontWeight === 'bold';
    var italic = cs.fontStyle === 'italic' || cs.fontStyle.indexOf('oblique') === 0;
    return bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal';
  }
  function isWinAnsi(s) {
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c > 255 && WINANSI_EXTRA.indexOf(s[i]) === -1) return false;
    }
    return true;
  }

  Renderer.prototype.loadFontFile = function (file) {
    var self = this;
    if (!this.fontData[file]) {
      this.fontData[file] = fetch(/^https?:\/\//.test(file) ? file : this.fontsUrl + file).then(function (r) {
        if (!r.ok) throw new Error('Font file could not be loaded: ' + file);
        return r.arrayBuffer();
      }).then(arrayBufferToBase64);
    }
    return this.fontData[file];
  };

  Renderer.prototype.registerFonts = function (pdf, faces) {
    var self = this;
    this.pdfFonts = {};
    return Promise.all(faces.map(function (f) {
      var parts = f.split('|'), key = parts[0], style = parts[1];
      if (CORE[key]) { self.pdfFonts[f] = { name: CORE[key].pdf, style: style }; return null; }
      if (key.indexOf('gfont:') === 0) {
        var sub = self.gfont.subsets.filter(function (x) { return 'gfont:' + x.name === key; })[0];
        var url = sub.files[style];
        return self.loadFontFile(url).then(function (b64) {
          var vfs = 'gfont-' + sub.name + '-' + style + '.ttf';
          pdf.addFileToVFS(vfs, b64);
          pdf.addFont(vfs, 'loaf-gfont-' + sub.name, style, undefined, 'Identity-H');
          self.pdfFonts[f] = { name: 'loaf-gfont-' + sub.name, style: style };
        });
      }
      var file = FONT_FILES[key][style];
      return self.loadFontFile(file).then(function (b64) {
        pdf.addFileToVFS(file, b64);
        pdf.addFont(file, 'loaf-' + key, style, undefined, 'Identity-H');
        self.pdfFonts[f] = { name: 'loaf-' + key, style: style };
      });
    }));
  };

  Renderer.prototype.baselineRatio = function (cssFont) {
    this.ratios = this.ratios || {};
    if (this.ratios[cssFont] !== undefined) return this.ratios[cssFont];
    var doc = this.doc;
    var d = doc.createElement('div');
    d.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;line-height:normal;font:' + cssFont + ';';
    var s = doc.createElement('span'); s.textContent = 'Hxgé';
    var b = doc.createElement('span'); b.style.cssText = 'display:inline-block;width:1px;height:0;vertical-align:baseline;';
    d.appendChild(s); d.appendChild(b);
    doc.body.appendChild(d);
    var rg = doc.createRange(); rg.selectNodeContents(s);
    var sr = rg.getBoundingClientRect(), br = b.getBoundingClientRect();
    var ratio = sr.height > 0 ? (br.bottom - sr.top) / sr.height : 0.8;
    d.remove();
    this.ratios[cssFont] = ratio;
    return ratio;
  };

  Renderer.prototype.writePdf = function () {
    var self = this, o = this.o;
    var JsPDF = (root.jspdf && root.jspdf.jsPDF) || root.jsPDF;
    if (!JsPDF) return Promise.reject(new Error('The PDF library (jsPDF) is not loaded.'));
    var sheets = this.sheets();
    var first = sheets[0].size;
    var opts = { unit: 'pt', format: [first[0] * PT_PER_MM, first[1] * PT_PER_MM], orientation: first[0] > first[1] ? 'l' : 'p', compress: true, putOnlyUsedFonts: true };
    if (o.include_protection) {
      var owner = o.protection_password || (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
      opts.encryption = { userPassword: '', ownerPassword: owner, userPermissions: ['print', 'copy'] };
    }
    var pdf = new JsPDF(opts);
    var faces = this.collectFaces();
    return this.registerFonts(pdf, faces).then(function () {
      return self.prepareWatermark();
    }).then(function () {
      var chain = Promise.resolve();
      sheets.forEach(function (sheet, si) {
        chain = chain.then(function () {
          if (si > 0) pdf.addPage([sheet.size[0] * PT_PER_MM, sheet.size[1] * PT_PER_MM], sheet.size[0] > sheet.size[1] ? 'l' : 'p');
          self.progress('Writing PDF page ' + (si + 1) + ' of ' + sheets.length + '…');
          sheet.place.forEach(function (pl) {
            if (pl.page < 0 || pl.page >= self.pages.length) return;
            self.drawPage(pdf, self.pages[pl.page].el, pl.x * PT_PER_MM, pl.y * PT_PER_MM, pl.scale);
          });
          if (sheet.flyerLines && o.column_line) {
            var c = parseColor(toRgb(o.col_color)) || { r: 191, g: 191, b: 191 };
            pdf.setDrawColor(c.r, c.g, c.b); pdf.setLineWidth(0.75);
            for (var k = 1; k < 3; k++) {
              var x = sheet.size[0] * PT_PER_MM * k / 3;
              pdf.line(x, 0, x, sheet.size[1] * PT_PER_MM);
            }
          }
          return nextFrame();
        });
      });
      return chain;
    }).then(function () {
      pdf.setProperties({ title: 'Meeting List', creator: 'Loaf meeting list generator' });
      return pdf;
    });
  };

  function toRgb(color) {
    var d = document.createElement('div');
    d.style.color = color;
    document.body.appendChild(d);
    var c = getComputedStyle(d).color;
    d.remove();
    return c;
  }

  Renderer.prototype.prepareWatermark = function () {
    var self = this;
    if (!this.o.watermark) return Promise.resolve();
    return this.resolveImage(this.o.watermark).then(function (info) { self.watermark = info; });
  };

  Renderer.prototype.drawPage = function (pdf, pageEl, ox, oy, scale) {
    var self = this;
    var win = this.iframe.contentWindow;
    var doc = this.doc;
    var base = pageEl.getBoundingClientRect();
    var k = PT_PER_PX * scale;
    var pageW = base.width, pageH = base.height;
    var X = function (px) { return ox + (px - base.left) * k; };
    var Y = function (py) { return oy + (py - base.top) * k; };
    var styleCache = new Map();
    var cs = function (el) {
      var s = styleCache.get(el);
      if (!s) { s = win.getComputedStyle(el); styleCache.set(el, s); }
      return s;
    };
    var visible = function (r) {
      return r.width > 0 && r.height >= 0 && r.right > base.left - 1 && r.left < base.right + 1 && r.top < base.bottom - 0.5 && r.bottom > base.top + 0.5;
    };
    var fillRect = function (x, y, w, h, c) {
      if (w <= 0 || h <= 0) return;
      setAlpha(c.a);
      pdf.setFillColor(c.r, c.g, c.b);
      pdf.rect(X(x), Y(y), w * k, h * k, 'F');
      setAlpha(1);
    };
    var curAlpha = 1;
    var setAlpha = function (a) {
      if (a === undefined) a = 1;
      if (a === curAlpha) return;
      curAlpha = a;
      try { pdf.setGState(new pdf.GState({ opacity: a, 'stroke-opacity': a })); } catch (e) { /* ignore */ }
    };
    // Page background is white; watermark first.
    if (this.watermark) {
      var wm = this.watermark;
      var o = this.o;
      var mw = pageW - (parseFloat(o.margin_left) + parseFloat(o.margin_right)) * MM;
      var mh = pageH - (parseFloat(o.margin_top) + parseFloat(o.margin_bottom)) * MM;
      var s = Math.min(mw / wm.w, mh / wm.h);
      var ww = wm.w * s, wh = wm.h * s;
      setAlpha(0.2);
      pdf.addImage(wm.dataUrl, wm.format, X(base.left + (pageW - ww) / 2), Y(base.top + (pageH - wh) / 2), ww * k, wh * k, wm.id, 'FAST');
      setAlpha(1);
    }

    var walk = function (node) {
      if (node.nodeType === 3) { drawText(node); return; }
      if (node.nodeType !== 1) return;
      var el = node;
      var st = cs(el);
      if (st.display === 'none') return;
      if (parseFloat(st.opacity) === 0) return;
      if (el.tagName === 'IMG') { drawImage(el, st); return; }
      if (el.tagName === 'BR') return;
      drawBox(el, st);
      if (st.display === 'list-item' && st.listStyleType !== 'none') drawMarker(el, st);
      for (var c = el.firstChild; c; c = c.nextSibling) walk(c);
      if (el.tagName === 'A' && el.getAttribute('href')) {
        var href = el.getAttribute('href');
        if (/^(https?:|mailto:|tel:)/i.test(href)) {
          Array.prototype.forEach.call(el.getClientRects(), function (r) {
            if (visible(r)) pdf.link(X(r.left), Y(r.top), r.width * k, r.height * k, { url: href });
          });
        }
      }
    };

    var drawBox = function (el, st) {
      if (st.visibility === 'hidden') return;
      var bg = parseColor(st.backgroundColor);
      var sides = ['Top', 'Right', 'Bottom', 'Left'].map(function (s) {
        var w = parseFloat(st['border' + s + 'Width']) || 0;
        var style = st['border' + s + 'Style'];
        var c = parseColor(st['border' + s + 'Color']);
        return (w > 0 && c && style !== 'none' && style !== 'hidden') ? { w: w, c: c } : null;
      });
      if (!bg && !sides[0] && !sides[1] && !sides[2] && !sides[3]) return;
      var rects = st.display === 'inline' ? el.getClientRects() : [el.getBoundingClientRect()];
      Array.prototype.forEach.call(rects, function (r) {
        if (!visible(r)) return;
        var top = Math.max(r.top, base.top), bottom = Math.min(r.bottom, base.bottom);
        if (bg) fillRect(r.left, top, r.width, bottom - top, bg);
        if (sides[0]) fillRect(r.left, r.top, r.width, sides[0].w, sides[0].c);
        if (sides[2]) fillRect(r.left, r.bottom - sides[2].w, r.width, sides[2].w, sides[2].c);
        if (sides[3]) fillRect(r.left, top, sides[3].w, bottom - top, sides[3].c);
        if (sides[1]) fillRect(r.right - sides[1].w, top, sides[1].w, bottom - top, sides[1].c);
      });
    };

    var drawImage = function (el, st) {
      if (st.visibility === 'hidden') return;
      var r = el.getBoundingClientRect();
      if (!visible(r)) return;
      var bl = parseFloat(st.borderLeftWidth) + parseFloat(st.paddingLeft), bt = parseFloat(st.borderTopWidth) + parseFloat(st.paddingTop);
      var w = r.width - bl - parseFloat(st.borderRightWidth) - parseFloat(st.paddingRight);
      var h = r.height - bt - parseFloat(st.borderBottomWidth) - parseFloat(st.paddingBottom);
      drawBox(el, st);
      var qr = el.getAttribute('data-loaf-qr');
      if (qr !== null) { drawQr(qr, r.left + bl, r.top + bt, w, h); return; }
      var id = el.getAttribute('data-loaf-img');
      if (!id) return;
      var info = self.imageById[id];
      if (!info) return;
      try {
        pdf.addImage(info.dataUrl, info.format, X(r.left + bl), Y(r.top + bt), w * k, h * k, info.id, 'FAST');
      } catch (e) { self.warnings.push('Image could not be drawn: ' + e.message); }
    };

    var drawQr = function (code, x, y, w, h) {
      var q;
      try { q = root.qrcode(0, 'M'); q.addData(code); q.make(); } catch (e) { return; }
      var n = q.getModuleCount();
      var cell = Math.min(w, h) / n;
      pdf.setFillColor(0, 0, 0);
      for (var rr = 0; rr < n; rr++) {
        var run = -1;
        for (var cc = 0; cc <= n; cc++) {
          var dark = cc < n && q.isDark(rr, cc);
          if (dark && run < 0) run = cc;
          if (!dark && run >= 0) {
            pdf.rect(X(x + run * cell), Y(y + rr * cell), (cc - run) * cell * k + 0.05, cell * k + 0.05, 'F');
            run = -1;
          }
        }
      }
    };

    var fontFor = function (st, text) {
      var key = keyFromComputed(st.fontFamily);
      var sn = styleName(st);
      if (key === 'gfont') {
        var sub = self.gfontSubsetFor(text);
        key = sub ? 'gfont:' + sub.name : self.gfont.fallback;
      }
      if (CORE[key] && !isWinAnsi(text)) key = CORE[key].fallback;
      return self.pdfFonts[key + '|' + sn] || self.pdfFonts[key + '|normal'] || null;
    };

    var transform = function (s, tt) {
      if (tt === 'uppercase') return s.toLocaleUpperCase();
      if (tt === 'lowercase') return s.toLocaleLowerCase();
      if (tt === 'capitalize') return s.replace(/(^|[\s\-(\/])(\S)/g, function (m, a, b) { return a + b.toLocaleUpperCase(); });
      return s;
    };

    var range = doc.createRange();
    var drawRun = function (str, rect, st) {
      var font = fontFor(st, str);
      if (!font) return;
      var fsPx = parseFloat(st.fontSize);
      var cssFont = st.fontStyle + ' ' + st.fontWeight + ' 100px ' + st.fontFamily;
      var ratio = self.baselineRatio(cssFont);
      var baseline = rect.top + rect.height * ratio;
      pdf.setFont(font.name, font.style);
      pdf.setFontSize(fsPx * k);
      var c = parseColor(st.color) || { r: 0, g: 0, b: 0, a: 1 };
      pdf.setTextColor(c.r, c.g, c.b);
      setAlpha(c.a);
      pdf.text(str, X(rect.left), Y(baseline), { baseline: 'alphabetic' });
      var deco = st.textDecorationLine || st.textDecoration || '';
      if (deco.indexOf('underline') !== -1 || deco.indexOf('line-through') !== -1) {
        pdf.setDrawColor(c.r, c.g, c.b);
        pdf.setLineWidth(Math.max(0.4, fsPx * k * 0.06));
        var uy = deco.indexOf('underline') !== -1 ? baseline + fsPx * 0.12 : baseline - fsPx * 0.28;
        pdf.line(X(rect.left), Y(uy), X(rect.right), Y(uy));
      }
      setAlpha(1);
    };

    var drawText = function (node) {
      var text = node.nodeValue;
      if (!text || !text.trim()) return;
      var el = node.parentNode;
      var st = cs(el);
      if (st.visibility === 'hidden') return;
      var tt = st.textTransform;
      var pre = st.whiteSpace === 'pre' || st.whiteSpace === 'pre-wrap';
      var re = /\S+/g, m;
      while ((m = re.exec(text)) !== null) {
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        var rects = range.getClientRects();
        if (!rects.length) continue;
        if (rects.length === 1) {
          var r = rects[0];
          if (!visible(r)) continue;
          drawRun(transform(m[0], tt), r, st);
        } else {
          // The word was broken across lines: draw it a character at a time.
          for (var i = 0; i < m[0].length; i++) {
            range.setStart(node, m.index + i);
            range.setEnd(node, m.index + i + 1);
            var cr = range.getClientRects();
            if (cr.length && visible(cr[0])) drawRun(transform(m[0][i], tt), cr[0], st);
          }
        }
      }
    };

    var drawMarker = function (li, st) {
      var parent = li.parentNode;
      var type = st.listStyleType;
      var marker;
      if (type === 'disc') marker = '•';
      else if (type === 'circle') marker = '◦';
      else if (type === 'square') marker = '▪';
      else {
        var idx = 0;
        for (var c = parent.firstElementChild; c; c = c.nextElementSibling) { if (c.tagName === 'LI') idx++; if (c === li) break; }
        var startN = parseInt(parent.getAttribute('start') || '1', 10);
        var num = idx + startN - 1;
        if (type === 'lower-alpha' || type === 'lower-latin') marker = String.fromCharCode(96 + num) + '.';
        else if (type === 'upper-alpha' || type === 'upper-latin') marker = String.fromCharCode(64 + num) + '.';
        else if (type === 'lower-roman') marker = roman(num).toLowerCase() + '.';
        else if (type === 'upper-roman') marker = roman(num) + '.';
        else marker = num + '.';
      }
      // Find the first line of the item.
      var w = doc.createTreeWalker(li, NodeFilter.SHOW_TEXT);
      var t, rect = null;
      while ((t = w.nextNode())) {
        var mm = /\S/.exec(t.nodeValue);
        if (!mm) continue;
        range.setStart(t, mm.index); range.setEnd(t, mm.index + 1);
        var rr = range.getClientRects();
        if (rr.length) { rect = rr[0]; break; }
      }
      var lr = li.getBoundingClientRect();
      if (!rect) return;
      if (!visible(rect)) return;
      var font = self.pdfFonts[self.markerFontKey() + '|normal'];
      if (!font) return;
      var fsPx = parseFloat(st.fontSize);
      pdf.setFont(font.name, 'normal');
      pdf.setFontSize(fsPx * k);
      var c2 = parseColor(st.color) || { r: 0, g: 0, b: 0 };
      pdf.setTextColor(c2.r, c2.g, c2.b);
      var mw = pdf.getTextWidth(marker) / k;
      var ratio = self.baselineRatio(st.fontStyle + ' ' + st.fontWeight + ' 100px ' + st.fontFamily);
      pdf.text(marker, X(lr.left - mw - fsPx * 0.4), Y(rect.top + rect.height * ratio));
    };

    walk(pageEl);
  };

  function roman(n) {
    var map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    var s = '';
    map.forEach(function (p) { while (n >= p[0]) { s += p[1]; n -= p[0]; } });
    return s;
  }

  /**
   * Render flow items to a PDF.
   * @returns Promise<{pdf, blob, pages, warnings}>
   */
  Renderer.prototype.render = function (items) {
    var self = this;
    return this.prepareGoogleFont(items).then(function () { return self.renderItems(items); });
  };

  Renderer.prototype.renderItems = function (items) {
    var self = this;
    this.g = geometry(this.o);
    this.createFrame();
    this.imageById = {};
    this.progress('Preparing content…');
    // Parse HTML sections.
    // Meeting pieces are cleaned too: this maps their fonts the way mPDF does
    // (e.g. "courier" -> DejaVu Sans Mono) and drops scripts and on* handlers
    // that meeting data could carry. Templates repeat, so results are cached.
    var cleaned = {};
    var clean = function (s) {
      if (!s) return s;
      if (!Object.prototype.hasOwnProperty.call(cleaned, s)) {
        var d = self.doc.createElement('div');
        d.appendChild(self.parse(s));
        cleaned[s] = d.innerHTML;
      }
      return cleaned[s];
    };
    items.forEach(function (it) {
      if (it.t === 'meeting') {
        it.html = clean(it.html);
        it.header = clean(it.header);
        it.cont = clean(it.cont);
      }
      if (it.t === 'html') it.frag = self.parse(it.html);
      if (it.t === 'pageheader' && it.html) {
        var f = self.parse(it.html);
        var d = self.doc.createElement('div'); d.appendChild(f);
        it.html = d.innerHTML;
      }
    });
    var imgJobs = items.filter(function (it) { return it.t === 'html'; }).map(function (it) { return self.prepareImages(it.frag); });
    return Promise.all(imgJobs).then(function () {
      return self.prepareMeetingImages(items);
    }).then(function () {
      // Remember image info by id for drawing.
      return Promise.all(Object.keys(self.images).map(function (src) {
        return self.images[src].then(function (info) { if (info) self.imageById[info.id] = info; });
      }));
    }).then(function () {
      items.forEach(function (it) { if (it.t === 'html') it.blocks = self.blocks(it.frag); });
      self.progress('Loading fonts…');
      return self.loadLayoutFonts();
    }).then(function () {
      self.progress('Laying out pages…');
      return self.layout(items);
    }).then(function () {
      self.finishPages();
      return self.writePdf();
    }).then(function (pdf) {
      var blob = pdf.output('blob');
      var res = { pdf: pdf, blob: blob, pages: self.pages.length, sheets: self.sheets().length, warnings: self.warnings };
      self.destroy();
      return res;
    }, function (err) {
      self.destroy();
      throw err;
    });
  };

  Renderer.prototype.loadLayoutFonts = function () {
    var doc = this.doc;
    var fams = Object.keys(FONT_FILES);
    var loads = [];
    var core = !!CORE[this.baseKey()];
    fams.forEach(function (k) {
      if (core && k !== 'dejavusanscondensed') return;
      ['normal normal', 'normal bold', 'italic normal', 'italic bold'].forEach(function (v) {
        var p = v.split(' ');
        loads.push(doc.fonts.load(p[0] + ' ' + p[1] + ' 12px "loaf-' + k + '"', 'Aé'));
      });
    });
    if (this.gfont) {
      var sample = this.gfont.sample;
      ['normal normal', 'normal bold', 'italic normal', 'italic bold'].forEach(function (v) {
        loads.push(doc.fonts.load(v + ' 12px "loaf-gfont"', sample));
      });
    }
    return Promise.all(loads).catch(function () {}).then(function () { return doc.fonts.ready; });
  };

  /** Font key for list bullets and numbers. */
  Renderer.prototype.markerFontKey = function () {
    var key = this.baseKey();
    if (key === 'gfont') return this.gfont.fallback;
    return CORE[key] ? CORE[key].fallback : key;
  };

  /** The loaded subset of the Google font that has every character of str, or null. */
  Renderer.prototype.gfontSubsetFor = function (str) {
    var subs = this.gfont ? this.gfont.subsets : [];
    for (var i = 0; i < subs.length; i++) if (covers(subs[i].ranges, str)) return subs[i];
    return null;
  };

  Renderer.prototype.gfontCss = function () {
    var g = this.gfont, css = '';
    g.subsets.forEach(function (sub) {
      [['normal', 'normal', 'normal'], ['bold', 'bold', 'normal'], ['italic', 'normal', 'italic'], ['bolditalic', 'bold', 'italic']].forEach(function (v) {
        css += "@font-face{font-family:'loaf-gfont';src:url('" + sub.files[v[0]] + "') format('truetype');font-weight:" + v[1] +
          ';font-style:' + v[2] + ';unicode-range:' + sub.rangeText + ';}\n';
      });
    });
    return css;
  };

  /**
   * Look up the Google font named in google_font_family (a Bread setting) and
   * pick its static TTF files: regular 400 and bold 700 (or the nearest
   * weights), italic where the font has it, and only the character subsets
   * the meeting list needs. Characters the font lacks are drawn with DejaVu.
   */
  Renderer.prototype.prepareGoogleFont = function (items) {
    var self = this;
    var fam = String(this.o.google_font_family || '').trim();
    this.gfont = null;
    if (!fam) return Promise.resolve();
    var id = fam.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    var text = items.map(function (it) { return [it.html, it.header, it.cont].join(' '); }).join(' ')
      .replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
    var chars = {};
    for (var i = 0; i < text.length; i++) { var c = text.codePointAt(i); if (c > 0xffff) i++; if (c > 32) chars[c] = 1; }
    var codes = Object.keys(chars).map(Number);
    this.progress('Loading the ' + fam + ' font…');
    return fetch(FONTSOURCE_API + encodeURIComponent(id)).then(function (r) {
      if (r.status === 404) throw new Error('there is no Google font with that name');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (meta) {
      var w400 = nearestWeight(meta.weights, 400), w700 = nearestWeight(meta.weights, 700, 600);
      var hasItalic = (meta.styles || []).indexOf('italic') !== -1;
      var ranges = meta.unicodeRange || {};
      var names = (meta.subsets || []).slice();
      var def = meta.defSubset || 'latin';
      names.sort(function (a, b) { return (b === def) - (a === def) || (b === 'latin-ext') - (a === 'latin-ext'); });
      var subsets = [];
      names.forEach(function (name) {
        var rg = parseRanges(ranges[name]);
        if (!rg.length && name !== def) return;
        var needed = name === def || codes.some(function (c) { return rg.some(function (x) { return c >= x[0] && c <= x[1]; }); });
        if (!needed) return;
        var url = function (w, style) {
          var v = meta.variants && meta.variants[String(w)];
          var st = v && (v[style] || v.normal);
          var u = st && st[name] && st[name].url;
          return u && u.ttf;
        };
        var files = {
          normal: url(w400, 'normal'),
          bold: url(w700, 'normal'),
          italic: hasItalic ? url(w400, 'italic') : url(w400, 'normal'),
          bolditalic: hasItalic ? url(w700, 'italic') : url(w700, 'normal')
        };
        if (!files.normal) return;
        Object.keys(files).forEach(function (k) { if (!files[k]) files[k] = files.normal; });
        subsets.push({ name: name, ranges: rg.length ? rg : [[0, 0x24f]], rangeText: ranges[name] || 'U+0000-024F', files: files });
      });
      if (!subsets.length) throw new Error('no font files were found');
      var cat = meta.category;
      self.gfont = {
        family: meta.family || fam,
        fallback: cat === 'serif' ? 'dejavuserifcondensed' : cat === 'monospace' ? 'dejavusansmono' : 'dejavusanscondensed',
        subsets: subsets,
        sample: String.fromCodePoint.apply(String, codes.slice(0, 2000)) || 'Aé'
      };
    }).catch(function (e) {
      self.gfont = null;
      self.warnings.push('The Google font "' + fam + '" could not be used (' + e.message + '), so the standard font was used instead.');
    });
  };

  root.LoafRender = {
    Renderer: Renderer,
    geometry: geometry,
    bookletPages: bookletPages,
    SIZES: SIZES
  };
})(typeof self !== 'undefined' ? self : this);
