/*!
 * Loaf meeting list engine: data and content.
 * Fetches meetings from a BMLT root server and turns a Bread-format
 * configuration into the HTML sections of the meeting list.
 * GPL-2.0-or-later.
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */
  function stripslashes(s) {
    return String(s == null ? '' : s).replace(/\\(.?)/g, function (m, c) {
      if (c === '\\') return '\\';
      if (c === '0') return '\u0000';
      return c;
    });
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function replaceAll(str, search, rep) {
    if (search === '') return str;
    return str.split(search).join(rep);
  }
  var naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  function naturalSort(arr) {
    return arr.slice().sort(function (a, b) { return naturalCollator.compare(String(a), String(b)); });
  }
  function parseField(text) {
    text = text == null ? '' : String(text);
    if (text !== '') {
      var ex = text.split('#@-@#');
      if (ex.length > 1) text = ex[ex.length - 1];
    }
    return text;
  }

  /* ------------------------------------------------------------------ *
   * wpautop: port of WordPress's paragraph formatter.  Bread passes all
   * content through it, so templates must be processed the same way.
   * ------------------------------------------------------------------ */
  var ALLBLOCKS = '(?:table|thead|tfoot|caption|col|colgroup|tbody|tr|td|th|div|dl|dd|dt|ul|ol|li|pre|form|map|area|blockquote|address|style|p|h[1-6]|hr|fieldset|legend|section|article|aside|hgroup|header|footer|nav|figure|figcaption|details|menu|summary)';
  function wpautop(text, br) {
    if (br === undefined) br = true;
    text = String(text == null ? '' : text);
    if (text.trim() === '') return '';
    text = text + '\n';
    var pre = [];
    if (text.indexOf('<pre') !== -1) {
      var parts = text.split('</pre>');
      var last = parts.pop();
      text = '';
      parts.forEach(function (part, i) {
        var start = part.indexOf('<pre');
        if (start === -1) { text += part; return; }
        var name = '<pre wp-pre-tag-' + i + '></pre>';
        pre.push([name, part.substr(start) + '</pre>']);
        text += part.substr(0, start) + name;
      });
      text += last;
    }
    text = text.replace(/<br\s*\/?>\s*<br\s*\/?>/g, '\n\n');
    text = text.replace(new RegExp('(<' + ALLBLOCKS + '[\\s/>])', 'g'), '\n\n$1');
    text = text.replace(new RegExp('(</' + ALLBLOCKS + '>)', 'g'), '$1\n\n');
    text = text.replace(/(<hr\s*?\/?>)/g, '$1\n\n');
    text = text.replace(/\r\n|\r/g, '\n');
    text = text.replace(/<[^>]*>/g, function (tag) { return tag.replace(/\n/g, ' <!-- wpnl --> '); });
    if (text.indexOf('<option') !== -1) {
      text = text.replace(/\s*<option/g, '<option').replace(/<\/option>\s*/g, '</option>');
    }
    if (text.indexOf('</object>') !== -1) {
      text = text.replace(/(<object[^>]*>)\s*/g, '$1').replace(/\s*<\/object>/g, '</object>');
      text = text.replace(/\s*(<\/?(?:param|embed)[^>]*>)\s*/g, '$1');
    }
    text = text.replace(/\n\n+/g, '\n\n');
    var paragraphs = text.split(/\n\s*\n/).filter(function (p) { return p !== ''; });
    text = '';
    paragraphs.forEach(function (p) { text += '<p>' + p.replace(/^\n+|\n+$/g, '') + '</p>\n'; });
    text = text.replace(/<p>\s*<\/p>/g, '');
    text = text.replace(/<p>([^<]+)<\/(div|address|form)>/g, '<p>$1</p></$2>');
    text = text.replace(new RegExp('<p>\\s*(</?' + ALLBLOCKS + '[^>]*>)\\s*</p>', 'g'), '$1');
    text = text.replace(/<p>(<li.+?)<\/p>/g, '$1');
    text = text.replace(/<p><blockquote([^>]*)>/gi, '<blockquote$1><p>');
    text = text.replace(/<\/blockquote><\/p>/g, '</p></blockquote>');
    text = text.replace(new RegExp('<p>\\s*(</?' + ALLBLOCKS + '[^>]*>)', 'g'), '$1');
    text = text.replace(new RegExp('(</?' + ALLBLOCKS + '[^>]*>)\\s*</p>', 'g'), '$1');
    if (br) {
      text = text.replace(/<(script|style|svg|math)[\s\S]*?<\/\1>/g, function (m) { return m.replace(/\n/g, '<WPPreserveNewline />'); });
      text = text.replace(/<br>|<br\/>/g, '<br />');
      text = text.replace(/(<br \/>)?\s*\n/g, function (m, b) { return b ? m : '<br />\n'; });
      text = text.replace(/<WPPreserveNewline \/>/g, '\n');
    }
    text = text.replace(new RegExp('(</?' + ALLBLOCKS + '[^>]*>)\\s*<br />', 'g'), '$1');
    text = text.replace(/<br \/>(\s*<\/?(?:p|li|div|dl|dd|dt|th|pre|td|ul|ol)[^>]*>)/g, '$1');
    text = text.replace(/\n<\/p>$/g, '</p>');
    pre.forEach(function (x) { text = text.replace(x[0], x[1]); });
    if (text.indexOf('<!-- wpnl -->') !== -1) {
      text = text.replace(/ <!-- wpnl --> |<!-- wpnl -->/g, '\n');
    }
    return text;
  }

  /* ------------------------------------------------------------------ *
   * BMLT root server access.  Browsers use JSONP (works from any host,
   * including Wix and Google Sites); a proxy URL can be given instead.
   * ------------------------------------------------------------------ */
  var jsonpCounter = 0;
  function jsonp(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var cb = '__loafJsonp' + Date.now().toString(36) + (jsonpCounter++);
      var script = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { finish(new Error('Timed out contacting the BMLT server: ' + url)); }, timeoutMs || 60000);
      function finish(err, data) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        if (err) reject(err); else resolve(data);
      }
      window[cb] = function (data) { finish(null, data); };
      script.onerror = function () { finish(new Error('Could not reach the BMLT server: ' + url)); };
      script.src = url + (url.indexOf('?') === -1 ? '?' : '&') + 'callback=' + cb;
      document.head.appendChild(script);
    });
  }

  function Bmlt(options, transport) {
    this.o = options;
    this.transport = transport || {};
    this.cache = {};
    this.serviceBodiesById = null;
    this.query = (transport && transport.query) || {};
  }
  Bmlt.prototype.rootServer = function () {
    return String(this.o.root_server || '').replace(/\/+$/, '');
  };
  /** path looks like "client_interface/json/?switcher=..." */
  Bmlt.prototype.get = function (path) {
    var self = this;
    if (this.cache[path]) return this.cache[path];
    var t = this.transport;
    var p;
    if (t.preloaded && t.preloaded[path] !== undefined) {
      p = Promise.resolve(t.preloaded[path]);
    } else if (typeof t.fetcher === 'function') {
      p = Promise.resolve(t.fetcher(this.rootServer(), path));
    } else {
      var jsonpPath = path.replace('client_interface/json/', 'client_interface/jsonp/');
      p = jsonp(this.rootServer() + '/' + jsonpPath, t.timeout).catch(function (err) {
        if (t.proxy) return t.proxy(self.rootServer(), path);
        throw err;
      });
    }
    this.cache[path] = p;
    return p;
  };
  Bmlt.prototype.defaultQuery = function () {
    var q = this.o.recurse_service_bodies ? '&recursive=1' : '';
    q += '&services[]=' + this.o.service_bodies.join('&services[]=');
    return q;
  };
  Bmlt.prototype.mainQuery = function () {
    var sortKeys = 'weekday_tinyint,start_time,meeting_name';
    var lang = '&lang_enum=' + String(this.o.weekday_language).substr(0, 2);
    var services = this.defaultQuery();
    if (this.query.custom_query) services = this.query.custom_query;
    else if (this.o.custom_query !== '') services = this.o.custom_query;
    if (this.o.used_format_1 === '' || this.o.used_format_1 == null) {
      return 'client_interface/json/?switcher=GetSearchResults' + services + '&sort_keys=' + sortKeys + '&get_used_formats' + lang;
    }
    return 'client_interface/json/?switcher=GetSearchResults' + services + '&sort_keys=' + sortKeys + '&get_used_formats&formats[]=' + this.o.used_format_1 + lang;
  };
  Bmlt.prototype.extraMeetingQuery = function () {
    var em = this.o.extra_meetings || [];
    if (!em.length) return null;
    var extras = '';
    em.forEach(function (v) {
      v = String(v);
      var m = v.match(/\[\s*(\d+)\s*\]\s*$/);
      extras += '&meeting_ids[]=' + (m ? m[1] : v.replace(' [', '').replace(']', '').trim());
    });
    return 'client_interface/json/?switcher=GetSearchResults&sort_keys=weekday_tinyint,start_time,meeting_name' + extras + '&get_used_formats';
  };
  Bmlt.prototype.additionalListQuery = function () {
    if (this.o.additional_list_custom_query) {
      var sort = this.o.additional_list_sort_order;
      if (sort === 'same') sort = 'weekday_tinyint,start_time';
      return 'client_interface/json/?switcher=GetSearchResults' + this.o.additional_list_custom_query + '&sort_keys=' + sort;
    }
    return null;
  };
  Bmlt.prototype.formats = function (lang) {
    return this.get('client_interface/json/?switcher=GetFormats&lang_enum=' + String(lang).substr(0, 2)).then(function (r) { return Array.isArray(r) ? r : []; });
  };
  Bmlt.prototype.loadServiceBodies = function () {
    var self = this;
    return this.get('client_interface/json/?switcher=GetServiceBodies').then(function (list) {
      self.serviceBodiesById = {};
      (list || []).forEach(function (sb) { self.serviceBodiesById[String(sb.id)] = sb; });
      return self.serviceBodiesById;
    });
  };
  Bmlt.prototype.serviceBody = function (id) {
    return (this.serviceBodiesById || {})[String(id)] || null;
  };
  Bmlt.prototype.serverInfo = function () {
    return this.get('client_interface/json/?switcher=GetServerInfo');
  };

  /* ------------------------------------------------------------------ *
   * Formats
   * ------------------------------------------------------------------ */
  function FormatsManager(used, lang, allFormatsByLang, extra) {
    this.used = {};
    this.hashed = {};
    this.all = {};
    this.defaultLang = lang;
    this.allByLang = allFormatsByLang || {};
    this.used[lang] = used || [];
    this.hashed[lang] = hash(used || []);
    if (extra && extra.length) {
      var h = this.hashed[lang];
      extra.forEach(function (f) { h[f.key_string] = f; });
      this.used[lang] = Object.keys(h).map(function (k) { return h[k]; });
    }
    this.wheelchairFormat = undefined;
  }
  function hash(list) {
    var r = {};
    (list || []).forEach(function (f) { if (f) r[f.key_string] = f; });
    return r;
  }
  FormatsManager.prototype.loadFormats = function (lang) {
    if (this.all[lang]) return;
    var list = (this.allByLang[String(lang).substr(0, 2)] || []).slice();
    list.sort(function (a, b) { return String(a.key_string) < String(b.key_string) ? -1 : String(a.key_string) > String(b.key_string) ? 1 : 0; });
    this.all[lang] = list;
    this.hashed[lang] = hash(list);
  };
  FormatsManager.prototype.allFormats = function (lang) {
    var i = lang.indexOf('_');
    if (i > 0) lang = lang.substr(0, i);
    this.loadFormats(lang);
    return this.all[lang];
  };
  FormatsManager.prototype.searchField = function (list, id, field) {
    for (var i = 0; i < (list || []).length; i++) if (list[i] && String(list[i][field]) === String(id)) return list[i];
    return null;
  };
  FormatsManager.prototype.formatFromField = function (lang, field, id) {
    if (!this.all[lang]) {
      if (this.used[lang]) {
        var f = this.searchField(this.used[lang], id, field);
        if (f) return f;
      }
      this.loadFormats(lang);
    }
    return this.searchField(this.all[lang], id, field);
  };
  FormatsManager.prototype.byKey = function (lang, key) {
    if (!this.hashed[lang]) this.loadFormats(lang);
    if (this.hashed[lang][key]) return this.hashed[lang][key];
    if (this.all[lang]) return null;
    this.loadFormats(lang);
    return this.hashed[lang][key] || null;
  };
  FormatsManager.prototype.formatsUsed = function (lang) {
    lang = lang || this.defaultLang;
    if (!this.used[lang]) {
      this.loadFormats(lang);
      var self = this;
      this.used[lang] = (this.used[this.defaultLang] || []).map(function (u) {
        return self.formatFromField(lang, 'id', u.id);
      }).filter(Boolean);
    }
    return this.used[lang];
  };
  FormatsManager.prototype.wheelchair = function (lang) {
    if (this.wheelchairFormat === undefined) {
      this.wheelchairFormat = this.formatFromField(lang, 'world_id', 'WCHR');
    }
    return this.wheelchairFormat;
  };
  FormatsManager.prototype.detailedTable = function (lang, isAll, lineHeight, fontSize) {
    var formats = isAll ? this.allFormats(lang) : this.formatsUsed(lang);
    if (!formats || !formats.length) return '';
    var d = "<table style='width:100%;font-size:" + fontSize + "pt;line-height:" + lineHeight + ";'>";
    formats.forEach(function (f) {
      d += "<tr><td style='border-bottom:1px solid #555;width:8%;vertical-align:top;'><span style='font-size:" + fontSize + "pt;line-height:" + lineHeight + ";font-weight:bold;'>" + f.key_string + '</span></td>';
      d += "<td style='border-bottom:1px solid #555;width:92%;vertical-align:top;'><span style='font-size:" + fontSize + "pt;line-height:" + lineHeight + ";'>(" + f.name_string + ') ' + f.description_string + '</span></td></tr>';
    });
    return d + '</table>';
  };
  FormatsManager.prototype.basicTable = function (lang, isAll, lineHeight, fontSize, twoPerRow) {
    var formats = isAll ? this.allFormats(lang) : this.formatsUsed(lang);
    if (!formats || !formats.length) return '';
    var cell = function (content, first) {
      return "<td style='font-size:" + fontSize + "pt;line-height:" + lineHeight + ';' +
        (first ? 'padding-left:4px;border:1px solid #555;border-right:0;width:12%;' : 'border:1px solid #555;border-left:0;width:38%;') +
        "vertical-align:top;'>" + content + '</td>';
    };
    // Fixed layout + wrapping keeps long names (e.g. "Lesbian,Gay,Bisexual,Transgender") inside the column.
    var d = "<table style='width:100%;table-layout:fixed;overflow-wrap:anywhere;font-size:" + fontSize + "pt;line-height:" + lineHeight + ";'>";
    for (var i = 0; i < formats.length; i++) {
      d += '<tr>' + cell(formats[i].key_string, true) + cell(formats[i].name_string, false);
      i++;
      if (twoPerRow) {
        if (i >= formats.length) d += cell('', true) + cell('', false);
        else d += cell(formats[i].key_string, true) + cell(formats[i].name_string, false);
      } else {
        i--;
      }
      d += '</tr>';
    }
    return d + '</table>';
  };

  /* ------------------------------------------------------------------ *
   * Meeting enrichment (times, day names, wheelchair icon, ...)
   * ------------------------------------------------------------------ */
  function parseTime(t) {
    var m = String(t || '0:0').split(':');
    return { h: parseInt(m[0], 10) || 0, m: parseInt(m[1], 10) || 0 };
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /** Subset of PHP date() letters used by Bread: g G h H i A a and \x escapes. */
  function phpTime(fmt, h, m) {
    h = ((h % 24) + 24) % 24;
    var out = '';
    for (var i = 0; i < fmt.length; i++) {
      var c = fmt[i];
      if (c === '\\') { out += fmt[++i] || ''; continue; }
      switch (c) {
        case 'g': out += (h % 12 === 0 ? 12 : h % 12); break;
        case 'G': out += h; break;
        case 'h': out += pad2(h % 12 === 0 ? 12 : h % 12); break;
        case 'H': out += pad2(h); break;
        case 'i': out += pad2(m); break;
        case 'A': out += h < 12 ? 'AM' : 'PM'; break;
        case 'a': out += h < 12 ? 'am' : 'pm'; break;
        default: out += c;
      }
    }
    return out;
  }
  function addMinutes(t, mins) {
    var total = t.h * 60 + t.m + mins;
    total = ((total % 1440) + 1440) % 1440;
    return { h: Math.floor(total / 60), m: total % 60 };
  }
  function noon(s) { return (s === '12:00PM' || s === '12:00 PM') ? 'NOON' : s; }
  function toPersianNum(s) {
    var digits = '۰۱۲۳۴۵۶۷۸۹';
    s = String(s).replace(/[0-9]/g, function (d) { return digits[+d]; });
    return s.replace('NOON', 'ظهر').replace('AM', 'صبح').replace('am', 'صبح').replace('PM', 'بعدازظهر').replace('pm', 'بعدازظهر');
  }

  function MeetingEnhancer(ctx) { this.ctx = ctx; }
  MeetingEnhancer.prototype.enhance = function (mv, lang, fm, formatStartTime) {
    var o = this.ctx.options;
    if (formatStartTime === undefined) formatStartTime = true;
    if (formatStartTime) {
      var d = String(mv.duration_time || '0:0').split(':');
      var minutes = (parseInt(d[0], 10) || 0) * 60 + (parseInt(d[1], 10) || 0);
      mv.duration_m = minutes;
      mv.duration_h = String(Number((minutes / 60).toFixed(2)));
      var space = o.remove_space ? '' : ' ';
      var tf;
      var tc = o.time_clock, to = o.time_option;
      if (tc == null || tc === '' || String(tc) === '12' || to === '' || to == null) tf = 'g:i' + space + 'A';
      else if (tc === '24fr') tf = 'H\\hi';
      else tf = 'H:i';
      var st = parseTime(mv.start_time);
      var et = addMinutes(st, minutes);
      var parts = [];
      if (String(to) === '1' || to === '' || to == null) {
        parts.push(noon(phpTime(tf, st.h, st.m)));
      } else if (String(to) === '2') {
        parts.push(noon(phpTime(tf, st.h, st.m)));
        parts.push(noon(phpTime(tf, et.h, et.m)));
      } else if (String(to) === '3') {
        if (st.h === 12 && st.m === 0) parts.push('NOON');
        else if (st.m === 0) parts.push(phpTime('g', st.h, st.m));
        else parts.push(phpTime('g:i', st.h, st.m));
        if (et.m === 0) parts.push(phpTime('g' + space + 'A', et.h, et.m));
        else parts.push(phpTime('g:i' + space + 'A', et.h, et.m));
      }
      if (parts.length === 1) mv.start_time = lang === 'fa' ? toPersianNum(parts[0]) : parts[0];
      else if (parts.length === 2) {
        mv.start_time = lang === 'fa' ? toPersianNum(parts[1]) + space + '-' + space + toPersianNum(parts[0])
          : parts[0] + space + '-' + space + parts[1];
      }
    }
    mv.day_abbr = this.ctx.day(mv.weekday_tinyint, true, lang);
    mv.day = this.ctx.day(mv.weekday_tinyint, false, lang);
    var sb = this.ctx.bmlt.serviceBody(mv.service_body_bigint);
    mv.area_name = (sb && sb.name) || '';
    mv.area_i = mv.service_body_bigint;
    mv.wheelchair = '';
    var wf = fm.wheelchair(o.weekday_language);
    if (wf) {
      var ids = String(mv.format_shared_id_list || '').split(',');
      if (ids.indexOf(String(wf.id)) !== -1) {
        mv.wheelchair = '<img src="' + this.ctx.wheelchairUrl + '" width="' + o.wheelchair_size + '" height="' + o.wheelchair_size + '">';
      }
    }
    mv.format_names = '';
    if (mv.formats) {
      var sep = '';
      String(mv.formats).split(',').forEach(function (k) {
        var f = fm.byKey(o.weekday_language, k) || fm.byKey(String(o.weekday_language).substr(0, 2), k);
        mv.format_names += sep + (f ? f.name_string : k);
        sep = ', ';
      });
    }
    if (typeof this.ctx.hooks.enrichMeeting === 'function') {
      mv = this.ctx.hooks.enrichMeeting(mv) || mv;
    }
    return mv;
  };

  /* ------------------------------------------------------------------ *
   * Headings / grouping (port of Bread's meeting list structure)
   * ------------------------------------------------------------------ */
  function Structure(ctx, meetings, lang, includeAdditional) {
    this.ctx = ctx;
    var o = this.o = Object.assign({}, ctx.options);
    this.suppress = !!o.suppress_heading;
    var sort = o.meeting_sort;
    if (includeAdditional > 0 && o.additional_list_virtual_simple) {
      sort = 'day'; // by weekday, then time; headings stay as set
    } else if (includeAdditional > 0) {
      if (o.additional_list_sort_order === 'name') { sort = 'group'; this.suppress = true; }
      else if (o.additional_list_sort_order === 'weekday_tinyint,start_time') { sort = 'day'; this.suppress = true; }
    }
    this.upgradeHeaderData(sort);
    var hs = 'color:' + o.header_text_color + ';background-color:' + o.header_background_color + ';font-size:' + o.header_font_size + 'pt;line-height:' + o.content_line_height + ';text-align:center;padding-top:2px;padding-bottom:3px;';
    if (o.header_uppercase) hs += 'text-transform: uppercase;';
    hs += o.header_bold ? 'font-weight: bold;' : 'font-weight: normal;';
    this.headerStyle = hs;
    var t = ctx.lang[lang] || ctx.lang.en;
    this.cont = '(' + t.CONT + ')';
    this.headerMeetings = this.group(meetings, includeAdditional);
    this.headings = naturalSort(this.headerMeetings.order);
    this.mainIndex = 0; this.subIndex = 0; this.meetingIndex = 0;
  }
  Structure.prototype.upgradeHeaderData = function (sort) {
    var o = this.o;
    o.combine_headings = '';
    if (sort === 'user_defined') {
      if (o.sub_header_shown === 'combined') o.combine_headings = 'main_grouping - subgrouping';
      return;
    }
    delete o.subgrouping;
    delete o.main_grouping_suffix; delete o.main_grouping_alt; delete o.main_grouping_alt_suffix;
    switch (sort) {
      case 'state': o.main_grouping = 'location_province'; o.subgrouping = 'location_municipality'; o.combine_headings = 'subgrouping, main_grouping'; break;
      case 'city': o.main_grouping = 'location_municipality'; break;
      case 'borough': o.main_grouping = 'location_city_subsection'; o.main_grouping_suffix = o.borough_suffix; break;
      case 'county': o.main_grouping = 'location_sub_province'; o.main_grouping_alt_suffix = o.county_suffix; break;
      case 'borough_county': o.main_grouping = 'location_city_subsection'; o.main_grouping_suffix = o.borough_suffix; o.main_grouping_alt = 'location_sub_province'; o.main_grouping_alt_suffix = o.county_suffix; break;
      case 'neighborhood_city': o.main_grouping = 'location_neighborhood'; o.main_grouping_suffix = o.neighborhood_suffix; o.main_grouping_alt = 'location_municipality'; o.main_grouping_alt_suffix = o.city_suffix; break;
      case 'group': o.main_grouping = 'meeting_name'; break;
      case 'weekday_area': o.main_grouping = 'day'; o.subgrouping = 'service_body_bigint'; break;
      case 'weekday_city': o.main_grouping = 'day'; o.subgrouping = 'location_municipality'; break;
      case 'weekday_county': o.main_grouping = 'day'; o.subgrouping = 'location_sub_province'; break;
      default: o.main_grouping = 'day';
    }
    if (o.subgrouping && o.sub_header_shown === 'combined') o.combine_headings = 'main_grouping - subgrouping';
  };
  Structure.prototype.levels = function () { return this.o.subgrouping ? 2 : 1; };
  Structure.prototype.headerItem = function (v, level) {
    var o = this.o;
    var name = o[level + 'grouping'];
    if (!name) return '';
    var alt = o[level + 'grouping_alt'] || '';
    if (name === 'service_body_bigint') {
      var sb = this.ctx.bmlt.serviceBody(v.service_body_bigint);
      return (sb && sb.name) || 'Area not found';
    }
    if (name === 'day') {
      var off = parseInt(o.weekday_start, 10) || 1;
      var day = parseInt(v.weekday_tinyint, 10);
      if (day < off) day += 7;
      return '[' + pad2(day) + ']' + v.day;
    }
    var g = v[name] !== undefined ? parseField(v[name]) : '';
    var suffix = o[level + 'grouping_suffix'] || '';
    if (g === '' && alt && v[alt] !== undefined) {
      g = parseField(v[alt]);
      suffix = o[level + 'grouping_alt_suffix'] || '';
    }
    if (String(g).trim().length === 0) return 'NO DATA';
    return suffix ? g + ' ' + suffix : g;
  };
  Structure.prototype.isHybrid = function (v) {
    if (String(v.venue_type) === '3') return true;
    if (!v.formats) return false;
    return String(v.formats).split(',').indexOf('HY') !== -1;
  };
  Structure.prototype.isVirtual = function (v) {
    if (String(v.venue_type) === '2') return true;
    if (!v.formats) return false;
    return String(v.formats).split(',').indexOf('VM') !== -1;
  };
  Structure.prototype.additionalTest = function (v, flag) {
    var key = this.o.additional_list_format_key;
    if (!key) return false;
    if (key === '@Virtual@') {
      if (!flag && this.isHybrid(v)) return false;
      return this.isVirtual(v) || this.isHybrid(v);
    }
    if (key === '@F2F@') return !this.isVirtual(v) || this.isHybrid(v);
    return String(v.formats || '').split(',').indexOf(key) !== -1;
  };
  Structure.prototype.group = function (meetings, includeAdditional) {
    var levels = this.levels();
    var map = {}, order = [];
    var self = this;
    meetings.forEach(function (v) {
      var t = self.additionalTest(v, includeAdditional === 1);
      // A custom-query list has no format key: every meeting it returned belongs in it.
      if ((includeAdditional < 0 && t) || (includeAdditional > 0 && !t && self.o.additional_list_format_key)) return;
      var main = String(self.headerItem(v, 'main_'));
      if (!map[main]) { map[main] = { subs: {}, subOrder: [] }; order.push(main); }
      var sub = levels === 2 ? String(self.headerItem(v, 'sub')) : '0';
      if (!map[main].subs[sub]) { map[main].subs[sub] = []; map[main].subOrder.push(sub); }
      map[main].subs[sub].push(v);
    });
    return { map: map, order: order };
  };
  function removeSortKey(h) {
    h = String(h);
    if (h.charAt(0) === '[') {
      var e = h.indexOf(']');
      if (e > 0) return h.substr(e + 1).trim();
    }
    return h;
  }
  function skipHeading(h) { return String(h).substr(0, 5) === '[XXX]'; }

  /** Yields {header, contHeader, meeting} for every meeting in display order. */
  Structure.prototype.entries = function () {
    var out = [];
    var o = this.o;
    var self = this;
    var mainIdx = 0;
    this.headings.forEach(function (mainRaw) {
      if (skipHeading(mainRaw)) return;
      mainIdx++;
      var group = self.headerMeetings.map[mainRaw];
      var subs = self.levels() === 2 ? naturalSort(group.subOrder) : group.subOrder;
      var newMain = true;
      var first = true;
      subs.forEach(function (subRaw) {
        if (skipHeading(subRaw)) return;
        var meetings = group.subs[subRaw];
        meetings.forEach(function (m, idx) {
          var meetingIndex = idx + 1;
          var isNewMain = first && idx === 0;
          var header = '';
          var h = removeSortKey(mainRaw), sh = removeSortKey(subRaw);
          if (!self.suppress) {
            if (meetingIndex === 1 && o.combine_headings) {
              header += "<div style='" + self.headerStyle + "'>" + o.combine_headings.replace('main_grouping', h).replace('subgrouping', sh) + '</div>';
            } else if (o.subgrouping) {
              if (isNewMain) {
                header += '<div style="' + self.headerStyle + '">' + h + '</div>';
              }
              if (meetingIndex === 1 && o.sub_header_shown === 'display') {
                header += "<p style='margin-top:1pt; padding-top:1pt; font-weight:bold;'>" + sh + '</p>';
              }
            } else if (isNewMain) {
              header += '<div style="' + self.headerStyle + '">' + h + '</div>';
            }
          }
          var cont = '';
          if (!self.suppress && o.cont_header_shown) {
            if (o.combine_headings) {
              var c = (!isNewMain && meetingIndex === 1) ? self.cont : '';
              cont = "<div style='" + self.headerStyle + "'>" + o.combine_headings.replace('main_grouping', h).replace('subgrouping', sh) + c + '</div>';
            } else {
              cont = "<div style='" + self.headerStyle + "'>" + h + ' ' + (!isNewMain ? self.cont : '') + '</div>';
            }
          }
          out.push({ header: header, contHeader: cont, meeting: m });
        });
        first = false;
        newMain = false;
      });
    });
    return out;
  };

  /* ------------------------------------------------------------------ *
   * Content generator
   * ------------------------------------------------------------------ */
  var LEGACY = {
    borough: 'location_city_subsection', time: 'start_time', state: 'location_province', street: 'location_street',
    neighborhood: 'location_neighborhood', city: 'location_municipality', zip: 'location_postal_code_1',
    location: 'location_text', info: 'location_info', county: 'location_sub_province', group: 'meeting_name',
    email: 'email_contact', mins: 'duration_m', hrs: 'duration_h', area: 'area_name'
  };
  var TEMPLATE_HTML_WORDS = ['table', 'tbody', 'strong', 'left', 'right', 'top', 'bottom', 'center', 'align', 'font', 'size', 'text', 'style', 'family', 'vertical', 'color', 'QRCode'];
  var PREG_CLEANUP = [
    [/<[a-z]+\s*>[\s,]*<\/[^>]*>/gi, ''],
    [/\s\s+/gi, ' '],
    [/\([\s,]*\)\s*/gi, ''],
    [/(<\/?p>|<br \/>|<td [^>]*>|\))\s*,/gi, '$1'],
    [/,\s*(,| \(|<\/?p|<br|<\/td>|<\/span><\/td>)/gi, '$1'],
    [/<p>\s*/gi, '<p>']
  ];

  function analyseTemplate(template) {
    var re = /\w+/g, m, items = [];
    while ((m = re.exec(template)) !== null) items.push([m[0], m.index]);
    items.reverse();
    var ret = [];
    items.forEach(function (it) {
      var w = it[0], pos = it[1];
      if (w.length < 3) return;
      if (TEMPLATE_HTML_WORDS.indexOf(w) !== -1) return;
      if (pos > 0 && template[pos - 1] === '[' && template[pos + w.length] === ']') ret.push(['[' + w + ']', pos - 1, true]);
      else ret.push([w, pos, false]);
    });
    return ret;
  }

  function qrMarkup(data) {
    var start = data.indexOf('[QRCode');
    var guard = 0;
    while (start > 0 && guard++ < 1000) {
      var end = data.indexOf(']', start);
      if (end === -1) break;
      var attrs = data.substring(start + 8, end);
      var code = (attrs.match(/code\s*=\s*"([^"]*)"/i) || attrs.match(/code\s*=\s*'([^']*)'/i) || [])[1] || '';
      var size = parseFloat((attrs.match(/size\s*=\s*["']?([\d.]+)/i) || [])[1] || '1') || 1;
      var mm = 25 * size;
      var html = '<img data-loaf-qr="' + escapeHtml(code) + '" alt="QR" style="width:' + mm + 'mm;height:' + mm + 'mm;">';
      data = data.substring(0, start) + html + data.substring(end + 1);
      start = data.indexOf('[QRCode');
    }
    return data;
  }

  function Generator(opts) {
    this.options = opts.options;
    this.lang = opts.lang || root.LoafLang;
    this.bmlt = opts.bmlt;
    this.query = opts.query || {};
    this.hooks = opts.hooks || {};
    this.wheelchairUrl = opts.wheelchairUrl || '';
    this.now = opts.now || new Date();
  }
  Generator.prototype.day = function (day, abbr, lang) {
    var t = this.lang[lang] || this.lang.en;
    return t[abbr ? 'WKDYS' : 'WEEKDAYS'][parseInt(day, 10)] || '';
  };

  /** Fetch everything needed, then build the list of sections. */
  Generator.prototype.load = function (progress) {
    var self = this, o = this.options, b = this.bmlt;
    progress = progress || function () {};
    if (!o.root_server) return Promise.reject(new Error('No BMLT root server is set in this configuration.'));
    if (!o.service_bodies.length && o.custom_query === '' && !this.query.custom_query) {
      return Promise.reject(new Error('No service body is selected in this configuration.'));
    }
    progress('Loading meetings from the BMLT server…');
    var langs = {};
    langs[String(o.weekday_language).substr(0, 2)] = 1;
    if (o.additional_list_language) langs[String(o.additional_list_language).substr(0, 2)] = 1;
    var all = [o.front_page_content, o.custom_section_content, o.pageheader_content].join(' ');
    if (all.indexOf('_es]') !== -1) langs.es = 1;
    if (all.indexOf('_fr]') !== -1) langs.fr = 1;
    var tasks = {
      main: b.get(b.mainQuery()),
      sbs: b.loadServiceBodies()
    };
    var extraQ = b.extraMeetingQuery();
    if (extraQ) tasks.extra = b.get(extraQ).catch(function () { return null; });
    var addQ = b.additionalListQuery();
    if (addQ) tasks.additional = b.get(addQ).catch(function () { return []; });
    var formatLangs = Object.keys(langs);
    formatLangs.forEach(function (l) { tasks['fmt_' + l] = b.formats(l).catch(function () { return []; }); });
    var keys = Object.keys(tasks);
    return Promise.all(keys.map(function (k) { return tasks[k]; })).then(function (vals) {
      var r = {};
      keys.forEach(function (k, i) { r[k] = vals[i]; });
      self.data = r;
      self.allFormats = {};
      formatLangs.forEach(function (l) { self.allFormats[l] = r['fmt_' + l] || []; });
      return self.prepare();
    });
  };

  Generator.prototype.prepare = function () {
    var o = this.options, r = this.data;
    var main = r.main;
    if (!main || !main.meetings) {
      if (Array.isArray(main)) main = { meetings: main, formats: [] };
      else throw new Error('No meetings were found, or the BMLT server could not be reached (' + o.root_server + ').');
    }
    var meetings = main.meetings.slice();
    var fm;
    if (o.extra_meetings && o.extra_meetings.length && r.extra && r.extra.meetings) {
      meetings = meetings.concat(r.extra.meetings);
      meetings.sort(function (a, b) {
        var d = (parseInt(a.weekday_tinyint, 10) || 0) - (parseInt(b.weekday_tinyint, 10) || 0);
        if (d) return d;
        return String(a.start_time).localeCompare(String(b.start_time));
      });
      fm = new FormatsManager(main.formats || [], o.weekday_language, this.allFormats, r.extra.formats || []);
    } else {
      fm = new FormatsManager(main.formats || [], o.weekday_language, this.allFormats);
    }
    this.fm = fm;
    if (!meetings.length) throw new Error('No meetings were found for this configuration.');
    if (o.additional_list_language === '') o.additional_list_language = o.weekday_language;
    // Rotate so the week starts on the configured day.
    var start = String(o.weekday_start);
    var idx = -1;
    for (var i = 0; i < meetings.length; i++) if (String(meetings[i].weekday_tinyint) === start) { idx = i; break; }
    if (idx > 0) meetings = meetings.slice(idx).concat(meetings.slice(0, idx));
    this.meetingCount = meetings.length;
    var enh = new MeetingEnhancer(this);
    var lang = o.weekday_language;
    this.enhancer = enh;
    this.meetings = meetings.map(function (m) { return enh.enhance(Object.assign({}, m), lang, fm); });
    this.rawMeetings = meetings;
    return this;
  };

  Generator.prototype.shortcodes = function () {
    var o = this.options, now = this.now;
    var monthEn = now.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
    var sc = [
      ['<h2>', '<h2 style="font-size:' + o.front_page_font_size + 'pt!important;">'],
      ['<div>[page_break]</div>', '<div data-loaf-break="page"></div>'],
      ['<p>[page_break]</p>', '<div data-loaf-break="page"></div>'],
      ['[page_break no_page_number]', '<div data-loaf-break="page"></div><div data-loaf-footer="off"></div>'],
      ['[page_break]', '<div data-loaf-break="page"></div>'],
      ['<!--nextpage-->', '<div data-loaf-break="page"></div>'],
      ['[area]', o.service_bodies.length ? String(o.service_bodies[0]).toUpperCase().split(',')[0] : 'Not Used'],
      ['<div>[new_column]</div>', '<div data-loaf-break="column"></div>'],
      ['<p>[new_column]</p>', '<div data-loaf-break="column"></div>'],
      ['[new_column]', '<div data-loaf-break="column"></div>'],
      ['[start_page_numbers]', '<div data-loaf-footer="on"></div>'],
      ['[month_lower]', monthEn],
      ['[month_upper]', monthEn.toUpperCase()],
      ['[month]', monthEn.toUpperCase()],
      ['[day]', String(now.getUTCDate())],
      ['[year]', String(now.getUTCFullYear())]
    ];
    var self = this;
    var names = {};
    for (var i = 0; i < 5; i++) {
      var n = i + 1;
      var name = 'Not Used', desc = 'Not Used', help = 'Not Used', url = 'Not Used';
      if (o.service_bodies[i] !== undefined) {
        var sb = self.bmlt.serviceBody(o.service_bodies[i]);
        name = (sb && sb.name) || 'Not Found';
        desc = (sb && sb.description) || 'Not Found';
        help = (sb && sb.helpline) || 'Not Found';
        url = (sb && sb.url) || 'Not Found';
      }
      names[n] = { up: name === 'Not Used' ? name : name.toLocaleUpperCase(), name: name, desc: desc, help: help, url: url };
      sc.push(['[service_body_' + n + '_name]', name]);
      sc.push(['[service_body_' + n + '_description]', desc]);
      sc.push(['[service_body_' + n + '_helpline]', help]);
      sc.push(['[service_body_' + n + '_url]', url]);
      sc.push(['[service_body_' + n + ']', names[n].up]);
    }
    sc.push(['[service_body_name]', names[1].name]);
    sc.push(['[service_body_description]', names[1].desc]);
    sc.push(['[service_body_helpline]', names[1].help]);
    sc.push(['[service_body_url]', names[1].url]);
    sc.push(['[service_body]', names[1].up]);
    if (typeof this.hooks.shortcodes === 'function') sc = this.hooks.shortcodes(sc, this) || sc;
    return sc;
  };

  Generator.prototype.localeMonth = function (data, kase) {
    var tag = '[month_' + kase + '_';
    var pos = data.indexOf(tag);
    var guard = 0;
    while (pos !== -1 && guard++ < 100) {
      var code = data.substr(pos + 13, 2);
      var t = this.lang[code] || this.lang.en;
      var locale = String(t.LOCALE || 'en_US').replace('_', '-');
      var month;
      try { month = this.now.toLocaleString(locale, { month: 'long', timeZone: 'UTC' }); } catch (e) { month = this.now.toLocaleString('en-US', { month: 'long' }); }
      // "LLLL" is the stand-alone month name; Intl gives that for month-only formats.
      if (kase === 'upper') month = month.toLocaleUpperCase(locale);
      data = data.substr(0, pos) + month + data.substr(pos + 16);
      pos = data.indexOf(tag);
    }
    return data;
  };

  Generator.prototype.replaceFormatShortcodes = function (data, page) {
    var o = this.options, fm = this.fm, lang = o.weekday_language;
    var lh = o[page + '_line_height'], fs = o[page + '_font_size'];
    if (lh === undefined) lh = o.content_line_height;
    if (fs === undefined) fs = o.content_font_size;
    var defs = [
      ['[format_codes_used_basic]', false, lang, false, false],
      ['[format_codes_used_basic_large]', false, lang, false, true],
      ['[format_codes_used_detailed]', true, lang, false],
      ['[format_codes_used_basic_es]', false, 'es', true, false],
      ['[format_codes_used_detailed_es]', true, 'es', true],
      ['[format_codes_used_basic_fr]', false, 'fr', true, false],
      ['[format_codes_all_basic]', false, lang, true, false],
      ['[format_codes_all_basic_large]', false, lang, true, true],
      ['[format_codes_all_detailed]', true, lang, true]
    ];
    defs.forEach(function (d) {
      var pos = data.indexOf(d[0]);
      if (pos <= 0 && pos !== 0) return;
      if (pos === -1) return;
      var v = d[1] ? fm.detailedTable(d[2], d[3], lh, fs) : fm.basicTable(d[2], d[3], lh, fs, !d[4]);
      data = data.substr(0, pos) + v + data.substr(pos + d[0].length);
    });
    return data;
  };

  /** Unique cities of the meetings in the list, A to Z. */
  Generator.prototype.cities = function () {
    var seen = {}, out = [];
    (this.rawMeetings || []).forEach(function (m) {
      var c = String(m.location_municipality || '').replace(/\s+/g, ' ').trim();
      var key = c.toLocaleLowerCase();
      if (!c || seen[key]) return;
      seen[key] = 1;
      out.push(c);
    });
    return out.sort(function (a, b) { return a.localeCompare(b, undefined, { sensitivity: 'base' }); });
  };

  /**
   * [city_list] lists every city that has a meeting, alphabetically, joined by
   * the "City list separator" setting (comma or dash). [city_list separator="dash"]
   * or separator="comma" overrides the setting for one use.
   */
  Generator.prototype.replaceCityList = function (data) {
    if (data.indexOf('[city_list') === -1) return data;
    var self = this, cities = null;
    return data.replace(/\[city_list(?:\s+separator=(?:&quot;|["'\u201c\u201d])?(comma|dash)(?:&quot;|["'\u201c\u201d])?)?\s*\]/g, function (all, sep) {
      if (!cities) cities = self.cities().map(escapeHtml);
      var mode = sep || self.options.city_list_separator;
      return cities.join(mode === 'dash' ? ' - ' : ', ');
    });
  };

  Generator.prototype.standardReplacement = function (page) {
    var o = this.options;
    var data = stripslashes(o[page + '_content'] || '');
    data = this.localeMonth(data, 'lower');
    data = this.localeMonth(data, 'upper');
    this.shortcodes().forEach(function (p) { data = replaceAll(data, p[0], p[1]); });
    data = replaceAll(data, '[meeting_count]', String(this.meetingCount));
    data = this.replaceCityList(data);
    data = this.replaceFormatShortcodes(data, page);
    var monthEn = this.now.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
    data = replaceAll(data, '[date]', (monthEn + ' ' + this.now.getUTCFullYear()).toUpperCase());
    if (this.query.time_zone) data = replaceAll(data, '[timezone]', this.query.time_zone);
    var q = this.query;
    data = data.replace(/\[querystring_custom_(\d+)\]/g, function (m, n) {
      var k = 'querystring_custom_' + n;
      return q[k] !== undefined ? escapeHtml(q[k]) : 'NOT SET';
    });
    data = qrMarkup(data);
    return data;
  };

  Generator.prototype.cleanUp = function (data) {
    data = replaceAll(data, ' ', ' ');
    data = replaceAll(data, '<br/>', 'line_break');
    data = replaceAll(data, '<br />', 'line_break');
    data = replaceAll(data, 'line_break line_break', '<br />');
    data = replaceAll(data, 'line_breakline_break', '<br />');
    data = replaceAll(data, 'line_break', '<br />');
    return data;
  };

  function namedFields(mv) {
    var named = {};
    Object.keys(mv).forEach(function (k) {
      var v = mv[k];
      named[k] = (v === null || v === undefined) ? '' : parseField(typeof v === 'object' ? '' : v);
    });
    Object.keys(LEGACY).forEach(function (syn) { if (named[LEGACY[syn]] !== undefined) named[syn] = named[LEGACY[syn]]; });
    return named;
  }

  /*
   * Line templates: a template that uses {field} placeholders. Each line
   * prints as a line; text in [square brackets] is left out when a field
   * inside it is empty, so [Room: {info}] only prints when there is room
   * info. Lines that end up empty are dropped. Bread templates (bare field
   * names, no braces) are untouched.
   */
  var LINE_FIELD = /\{([a-z][a-z0-9_]*)\}/i;
  function isLineTemplate(template) { return LINE_FIELD.test(String(template || '')); }
  function templateLines(template) {
    var s = stripslashes(String(template || '')).replace(/\r\n?/g, '\n')
      .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      .replace(/^\s*<p[^>]*>/i, '').replace(/<\/p>\s*$/i, '').replace(/&nbsp;/g, ' ');
    return s.split('\n');
  }
  function fillLine(line, named) {
    var val = function (name) { return Object.prototype.hasOwnProperty.call(named, name) ? String(named[name]).trim() : ''; };
    var fill = function (text) { return text.replace(/\{([a-z][a-z0-9_]*)\}/gi, function (all, n) { return val(n); }); };
    // Optional parts first: drop [ ... ] when any {field} inside is empty.
    line = line.replace(/\[([^\[\]]*\{[a-z][a-z0-9_]*\}[^\[\]]*)\]/gi, function (all, inner) {
      var empty = false;
      inner.replace(/\{([a-z][a-z0-9_]*)\}/gi, function (a, n) { if (!val(n)) empty = true; return a; });
      return empty ? '' : fill(inner);
    });
    line = fill(line);
    line = line.replace(/(,\s*){2,}/g, ', ').replace(/^\s*,\s*|\s*,\s*$/g, '').replace(/\(\s*\)/g, '').replace(/[ \t]{2,}/g, ' ');
    var visible = line.replace(/<(?!img)[^>]*>/gi, '').replace(/&nbsp;/g, '').trim();
    return visible ? line.trim() : '';
  }

  Generator.prototype.lineMeeting = function (mv, lines) {
    var named = namedFields(mv);
    var out = lines.map(function (l) { return fillLine(l, named); }).filter(Boolean);
    return '<div class="loaf-lines" style="padding-bottom: 3pt;">' + out.join('<br />') + '</div>';
  };

  Generator.prototype.singleMeeting = function (mv, template, analysed) {
    var data = template;
    var named = namedFields(mv);
    analysed.forEach(function (it) {
      var name = it[2] ? it[0].substr(1, it[0].length - 2) : it[0];
      if (Object.prototype.hasOwnProperty.call(named, name)) {
        data = data.substr(0, it[1]) + named[name] + data.substr(it[1] + it[0].length);
      }
    });
    data = qrMarkup(data);
    var re1 = /,\s*(,| \(|<p|<br)/i, guard = 0;
    while (re1.test(data) && guard++ < 1000) data = data.replace(/,\s*(,| \(|<p|<br)/gi, '$1');
    data = this.cleanUp(data);
    PREG_CLEANUP.forEach(function (p) { data = data.replace(p[0], p[1]); });
    guard = 0;
    while (re1.test(data) && guard++ < 1000) data = data.replace(/,\s*(,| \(|<p|<br)/gi, '$1');
    data = data.replace(/\s+,/gi, ',');
    return data;
  };

  /** Build flow items for a list of meetings. */
  Generator.prototype.meetingItems = function (template, structure) {
    var self0 = this;
    if (isLineTemplate(template)) {
      var lines = templateLines(template);
      return structure.entries().map(function (e) {
        return { t: 'meeting', header: wpautop(e.header), html: self0.lineMeeting(e.meeting, lines), cont: e.contHeader ? wpautop(e.contHeader) : '' };
      });
    }
    template = wpautop(stripslashes(template));
    template = replaceAll(template, '&nbsp;', ' ');
    var analysed = analyseTemplate(template);
    var self = this;
    return structure.entries().map(function (e) {
      var html = self.singleMeeting(e.meeting, template, analysed);
      return {
        t: 'meeting',
        header: wpautop(e.header),
        html: wpautop(html),
        cont: e.contHeader ? wpautop(e.contHeader) : ''
      };
    });
  };

  Generator.prototype.additionalItems = function () {
    var o = this.options;
    var template = (o.additional_list_template_content && String(o.additional_list_template_content).trim()) ? o.additional_list_template_content : o.meeting_template_content;
    var list = this.meetings;
    var self = this;
    var lang = o.additional_list_language || o.weekday_language;
    if (o.additional_list_virtual_simple) {
      template = VIRTUAL_TEMPLATE;
      var t = function (m) { return String(m.start_time || '').replace(/^(\d):/, '0$1:'); };
      list = this.rawMeetings.slice().sort(function (a, b) {
        return (+a.weekday_tinyint - +b.weekday_tinyint) || (t(a) < t(b) ? -1 : t(a) > t(b) ? 1 : 0);
      }).map(function (m) { return self.enhancer.enhance(Object.assign({}, m), lang, self.fm); });
    } else if (!o.additional_list_format_key) {
      var r = this.data.additional;
      list = (r && r.meetings) ? r.meetings : (Array.isArray(r) ? r : []);
      list = list.map(function (m) { return self.enhancer.enhance(Object.assign({}, m), lang, self.fm, true); });
    } else if (lang !== o.weekday_language) {
      list = this.rawMeetings.map(function (m) { return self.enhancer.enhance(Object.assign({}, m), lang, self.fm); });
    }
    var st = new Structure(this, list, lang, 1);
    return this.meetingItems(template, st);
  };

  /** Turns a section's HTML into flow items, expanding [additional_meetinglist]. */
  Generator.prototype.htmlWithAdditional = function (data, section, footerNames) {
    var strs = ['<p>[additional_meetinglist]</p>', '[additional_meetinglist]', '<p>[service_meetings]</p>', '[service_meetings]'];
    var items = [];
    var fold = this.options.page_fold;
    var booklet = fold === 'half' || fold === 'full';
    for (var i = 0; i < strs.length; i++) {
      var pos = data.indexOf(strs[i]);
      if (pos <= 0) continue; // Bread ignores the shortcode at position 0
      if (booklet) items.push({ t: 'footer', name: 'meeting2' });
      items.push({ t: 'html', section: section, html: wpautop(data.substr(0, pos)) });
      items = items.concat(this.additionalItems().map(function (x) { x.section = 'content'; return x; }));
      if (booklet) items.push({ t: 'footer', name: footerNames || 'nonmeeting' });
      items.push({ t: 'html', section: section, html: wpautop(data.substr(pos + strs[i].length)) });
      return items;
    }
    items.push({ t: 'html', section: section, html: wpautop(data) });
    return items;
  };

  /**
   * Build the document flow: an ordered list of items the layout engine
   * places into pages and columns.
   */
  Generator.prototype.flow = function () {
    var o = this.options;
    var fold = o.page_fold;
    var booklet = fold === 'half' || fold === 'full';
    var items = [];
    var self = this;
    var front = function () {
      var data = self.standardReplacement('front_page');
      return self.htmlWithAdditional(data, 'front_page');
    };
    var custom = function () {
      var data = self.standardReplacement('custom_section');
      return self.htmlWithAdditional(data, 'custom_section');
    };
    if (o.pageheader_content) {
      items.push({ t: 'pageheader', html: wpautop(this.standardReplacement('pageheader')) });
    }
    if (booklet) {
      items.push({ t: 'footer', name: 'nonmeeting' });
      items = items.concat(front());
      if (parseInt(o.booklet_columns, 10) > 1) items.push({ t: 'columns', n: parseInt(o.booklet_columns, 10) });
      items.push({ t: 'footer', name: 'meeting1' });
    }
    var st = new Structure(this, this.meetings, o.weekday_language, o.include_additional_list ? 0 : -1);
    items = items.concat(this.meetingItems(o.meeting_template_content, st).map(function (x) { x.section = 'content'; return x; }));
    if (!booklet) {
      items.push({ t: 'pageheader', html: '' });
      items = items.concat(custom());
      items = items.concat(front());
    } else {
      items.push({ t: 'footer', name: 'nonmeeting' });
      items.push({ t: 'pageheader', html: '' });
      items = items.concat(custom());
    }
    return items;
  };

  /** Day and time only: no street, city or other location details. */
  var VIRTUAL_TEMPLATE = '<table style="width: 100%;" cellspacing="0" cellpadding="1"><tbody><tr>' +
    '<td style="width: 5em; border-bottom: 1px solid #dddddd; vertical-align: top;"><strong>start_time</strong></td>' +
    '<td style="border-bottom: 1px solid #dddddd; vertical-align: top;"><strong>meeting_name</strong> (formats)<br />' +
    'virtual_meeting_link<br />phone_meeting_number<br />virtual_meeting_additional_info<br /><em>comments</em></td>' +
    '</tr></tbody></table>';

  /**
   * "Move all virtual meetings to this list": turns on the separate list with
   * the @Virtual@ format key and, when no section places it, adds a VIRTUAL
   * MEETINGS list at the start of the custom section so the moved meetings
   * are not lost.
   */
  function applyVirtualList(o) {
    var on = function (v) { return v === true || v === 1 || v === '1' || v === 'true' || v === 'on'; };
    o.additional_list_virtual = on(o.additional_list_virtual);
    o.additional_list_virtual_simple = o.additional_list_virtual && on(o.additional_list_virtual_simple);
    if (!o.additional_list_virtual) return o;
    o.include_additional_list = false; // Bread: true keeps the matching meetings in the main list as well
    o.additional_list_format_key = '@Virtual@';
    var placed = /\[(additional_meetinglist|service_meetings)\]/.test(String(o.front_page_content || '') + String(o.custom_section_content || ''));
    if (!placed) {
      var bar = '<table style="width: 100%;"><tbody><tr><td style="padding: 2pt; text-align: center; background-color: ' + (o.header_background_color || '#000000') +
        ';"><strong><span style="color: ' + (o.header_text_color || '#ffffff') + ';">VIRTUAL MEETINGS</span></strong></td></tr></tbody></table>';
      o.custom_section_content = bar + '\n<p>[additional_meetinglist]</p>\n' + String(o.custom_section_content || '');
    }
    return o;
  }

  root.LoafContent = {
    isLineTemplate: isLineTemplate,
    templateLines: templateLines,
    fillLine: fillLine,
    applyVirtualList: applyVirtualList,
    wpautop: wpautop,
    stripslashes: stripslashes,
    escapeHtml: escapeHtml,
    jsonp: jsonp,
    Bmlt: Bmlt,
    Generator: Generator,
    FormatsManager: FormatsManager,
    analyseTemplate: analyseTemplate,
    phpTime: phpTime
  };
})(typeof self !== 'undefined' ? self : this);
