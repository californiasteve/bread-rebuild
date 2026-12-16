/*!
 * Loaf meeting list engine: settings.
 * Reads and normalizes settings in the same format the Bread plugin uses
 * (the JSON produced by Bread's "Export" button), so existing configurations
 * work unchanged.  GPL-2.0-or-later.
 */
(function (root) {
  'use strict';

  var COMPAT_BREAD_VERSION = '2.11.3';

  function isBlankString(v) {
    return typeof v === 'string' && v.trim().length === 0;
  }
  function fill(o, k, def) {
    if (o[k] === undefined || o[k] === null || isBlankString(o[k])) o[k] = def;
  }
  function fillString(o, k, def) {
    if (o[k] === undefined || o[k] === null) o[k] = def;
  }
  function fillArray(o, k, def) {
    if (o[k] === undefined || o[k] === null) { o[k] = def; return; }
    if (!Array.isArray(o[k])) {
      if (typeof o[k] === 'object') { o[k] = Object.keys(o[k]).map(function (x) { return o[k][x]; }); return; }
      if (typeof o[k] === 'string' && o[k].trim().length > 0) o[k] = [o[k].trim()];
      else o[k] = def;
    }
  }
  function bool(v) {
    if (v === true) return true;
    if (v === false || v === null || v === undefined) return false;
    if (typeof v === 'number') return v !== 0;
    var s = String(v).trim().toLowerCase();
    return !(s === '' || s === '0' || s === 'false' || s === 'off' || s === 'no');
  }
  function versionLessThan(version, settings) {
    if (!settings.bread_version) return true;
    var cur = String(settings.bread_version).split('.');
    var test = String(version).split('.');
    for (var i = 0; i < cur.length; i++) {
      if (i >= test.length) return false;
      var a = parseInt(cur[i], 10) || 0, b = parseInt(test[i], 10) || 0;
      if (a > b) return false;
      if (a < b) return true;
    }
    return false;
  }

  /**
   * Fill in defaults and upgrade settings from older Bread versions.
   * Mirrors what Bread does when it loads a configuration.
   * @param {object} raw settings object (Bread export JSON)
   * @param {object} [lang] translation table (LoafLang)
   * @param {object} [query] optional query-string overrides (service_bodies)
   */
  function normalize(raw, lang, query) {
    var o = JSON.parse(JSON.stringify(raw || {}));
    lang = lang || root.LoafLang || {};
    fill(o, 'front_page_line_height', '1.0');
    fill(o, 'city_list_separator', 'comma');
    fill(o, 'front_page_font_size', '10');
    fill(o, 'content_font_size', '9');
    fill(o, 'header_font_size', o.content_font_size);
    fill(o, 'pageheader_fontsize', o.header_font_size);
    if (parseFloat(o.pageheader_fontsize) < 4) o.pageheader_fontsize = 6;
    fill(o, 'suppress_heading', false);
    fill(o, 'header_text_color', '#ffffff');
    fill(o, 'header_background_color', '#000000');
    fill(o, 'pageheader_textcolor', '#000000');
    fill(o, 'pageheader_backgroundcolor', '#ffffff');
    fill(o, 'header_uppercase', false);
    fill(o, 'header_bold', true);
    fill(o, 'sub_header_shown', 'none');
    fill(o, 'margin_top', 3);
    fill(o, 'margin_bottom', 3);
    fill(o, 'margin_left', 3);
    fill(o, 'margin_right', 3);
    fill(o, 'margin_footer', 5);
    fill(o, 'margin_header', 10);
    fill(o, 'column_gap', '5');
    fill(o, 'content_line_height', '1.0');
    fill(o, 'page_size', 'legal');
    fill(o, 'page_orientation', 'L');
    fill(o, 'page_fold', 'quad');
    fill(o, 'meeting_sort', 'day');
    fillString(o, 'booklet_pages', false);
    fill(o, 'booklet_columns', 1);
    fillString(o, 'borough_suffix', 'Borough');
    fillString(o, 'county_suffix', 'County');
    fillString(o, 'neighborhood_suffix', 'Neighborhood');
    fillString(o, 'city_suffix', 'City');
    fillString(o, 'meeting_template_content', '');
    fillString(o, 'additional_list_template_content', '');
    fill(o, 'column_line', false);
    fill(o, 'col_color', '#bfbfbf');
    fillString(o, 'custom_section_content', '');
    fill(o, 'custom_section_line_height', '1');
    fill(o, 'custom_section_font_size', '9');
    fill(o, 'pagenumbering_font_size', '9');
    fillString(o, 'used_format_1', '');
    fill(o, 'base_font', 'dejavusanscondensed');
    fill(o, 'google_font_family', '');
    fill(o, 'colorspace', 0);
    fillArray(o, 'service_bodies', []);
    fill(o, 'recurse_service_bodies', true);
    fill(o, 'extra_meetings_enabled', false);
    fill(o, 'include_protection', false);
    fill(o, 'weekday_language', 'en');
    fillString(o, 'additional_list_language', '');
    fill(o, 'weekday_start', '1');
    fill(o, 'include_additional_list', false);
    fill(o, 'additional_list_virtual', false);
    fill(o, 'additional_list_virtual_simple', false);
    fill(o, 'additional_list_format_key', '');
    fill(o, 'additional_list_sort_order', 'name');
    if (!bool(o.include_protection)) o.protection_password = '';
    fillString(o, 'protection_password', '');
    fillString(o, 'custom_query', '');
    fillString(o, 'additional_list_custom_query', '');
    fillString(o, 'user_agent', 'Mozilla/4.0 (compatible; MSIE 5.01; Windows NT 5.0) +bread');
    fill(o, 'sslverify', false);
    fill(o, 'cache_time', 0);
    fill(o, 'wheelchair_size', '20px');
    fillArray(o, 'extra_meetings', []);
    fillArray(o, 'authors', []);
    var t = lang[o.weekday_language];
    var footer = t ? t.PAGE + ' {PAGENO}' : '{PAGENO}';
    fillString(o, 'nonmeeting_footer', footer);
    fillString(o, 'meeting1_footer', o.nonmeeting_footer);
    fillString(o, 'meeting2_footer', o.nonmeeting_footer);
    fill(o, 'packTabledata', false);
    fill(o, 'logging', false);
    fill(o, 'simpleTables', false);
    fillString(o, 'root_server', '');
    fillString(o, 'front_page_content', '');
    fillString(o, 'pageheader_content', '');
    fillString(o, 'watermark', '');
    fill(o, 'time_clock', '12');
    fillString(o, 'time_option', 1);
    fillString(o, 'remove_space', false);
    fill(o, 'cont_header_shown', false);
    delete o.include_meeting_email;
    delete o.bmlt_login_id;
    delete o.bmlt_login_password;
    // Older Bread versions stored editor content with escaped quotes (\"); clean it.
    ['front_page_content', 'custom_section_content', 'meeting_template_content', 'additional_list_template_content', 'pageheader_content'].forEach(function (k) {
      if (typeof o[k] === 'string' && (o[k].indexOf('\\"') !== -1 || o[k].indexOf("\\'") !== -1)) {
        o[k] = o[k].replace(/\\(.?)/g, function (m, c) { return c === '\\' ? '\\' : c; });
      }
    });
    return upgrade(o, query);
  }

  function upgrade(s, query) {
    if (s.base_font === 'freesans') s.base_font = 'dejavusanscondensed';
    if (!s.bread_version) {
      if (!(s.meeting_sort === 'weekday_area' || s.meeting_sort === 'weekday_city' ||
            s.meeting_sort === 'weekday_county' || s.meeting_sort === 'day')) {
        s.weekday_language = 'en';
      }
      if (s.page_fold === 'half') {
        if (s.page_size === 'A5') s.page_size = 'A4';
        s.page_orientation = 'L';
      }
      if (s.page_fold === 'tri') s.page_orientation = 'L';
      if (String(s.meeting_sort).substr(0, 8) === 'weekday_') s.sub_header_shown = 'display';
      if (s.pageheader_text !== undefined) {
        s.pageheader_content = s.pageheader_text;
        delete s.pageheader_text;
      }
      if (s.root_server && s.root_server.slice(-1) === '/') s.root_server = s.root_server.slice(0, -1);
      if (s.root_server && s.root_server.substr(0, 4) !== 'http') s.root_server = 'http://' + s.root_server;
    }
    if (s.weekday_language === 'both') s.weekday_language = 'en_es';
    if (s.weekday_language === 'both_po') s.weekday_language = 'en_po';
    if (s.sub_header_shown === '0' || s.sub_header_shown === 0) s.sub_header_shown = 'none';
    if (s.sub_header_shown === '1' || s.sub_header_shown === 1) s.sub_header_shown = 'display';
    renamed(s, 'asm_format_key', 'additional_list_format_key');
    renamed(s, 'asm_sort_order', 'additional_list_sort_order');
    renamed(s, 'asm_language', 'additional_list_language');
    renamed(s, 'asm_custom_query', 'additional_list_custom_query');
    renamed(s, 'asm_template_content', 'additional_list_template_content');
    ['recurse_service_bodies', 'extra_meetings_enabled', 'include_protection', 'include_additional_list',
     'additional_list_virtual', 'additional_list_virtual_simple',
      'column_line', 'sslverify', 'suppress_heading', 'header_uppercase', 'header_bold', 'cont_header_shown',
      'remove_space', 'booklet_pages'].forEach(function (k) { s[k] = bool(s[k]); });
    if (s.weekday_language === 'dk') s.weekday_language = 'da';
    if (versionLessThan('2.8', s)) {
      if ((s.page_fold === 'half' || s.page_fold === 'full') && s.last_page_content && String(s.last_page_content).trim() !== '') {
        s.custom_section_content = s.last_page_content;
        s.custom_section_font_size = s.last_page_font_size;
        s.custom_section_line_height = s.last_page_line_height;
        delete s.last_page_content; delete s.last_page_line_height; delete s.last_page_font_size;
      }
    }
    if (versionLessThan('2.10', s)) {
      s.service_bodies = [];
      for (var i = 1; i <= 5; i++) {
        var v = s['service_body_' + i];
        if (v && v !== 'Not Used') s.service_bodies.push(v);
        delete s['service_body_' + i];
      }
      if (s.base_font === 'arial') s.base_font = 'dejavusanscondensed';
    }
    if (versionLessThan('2.11', s)) {
      // Before 2.11 a service body was stored as "name,id,parent,..."; keep only the id.
      s.service_bodies = (s.service_bodies || []).map(function (sb) {
        var parts = String(sb).split(',');
        return parts.length > 1 ? parts[1] : parts[0];
      });
    }
    if (query && query.service_bodies) s.service_bodies = String(query.service_bodies).split(',');
    s.service_bodies = (s.service_bodies || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
    s.bread_version = COMPAT_BREAD_VERSION;
    return s;
  }
  function renamed(s, oldK, newK) {
    if (s[oldK] !== undefined && s[oldK] !== '' && s[oldK] !== null) {
      if (s[newK] === undefined || s[newK] === '' || s[newK] === null) {
        s[newK] = s[oldK];
      }
      delete s[oldK];
    }
  }

  /** Parse an imported file's text (strips a UTF-8 BOM like Bread does). */
  /**
   * Parse an exported settings file. An "all meeting lists" file (Loaf's Export
   * all) holds several lists: listId picks one by its number, else the first.
   */
  function parseImport(text, listId) {
    text = String(text);
    while (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var data = JSON.parse(text);
    if (data && data.loaf_export === 'all' && Array.isArray(data.lists)) {
      var lists = data.lists.filter(function (l) { return l && l.settings && typeof l.settings === 'object'; });
      if (!lists.length) throw new Error('This file has no meeting lists.');
      var pick = lists[0];
      if (listId !== undefined && listId !== null && listId !== '') {
        pick = lists.filter(function (l) { return String(l.id) === String(listId); })[0];
        if (!pick) throw new Error('Meeting list ' + listId + ' is not in this file.');
      }
      data = pick.settings;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('This file is not a meeting list configuration.');
    if (data.message && Object.keys(data).length === 1) throw new Error(data.message);
    return data;
  }

  root.LoafOptions = {
    COMPAT_BREAD_VERSION: COMPAT_BREAD_VERSION,
    normalize: normalize,
    parseImport: parseImport,
    bool: bool
  };
})(typeof self !== 'undefined' ? self : this);
