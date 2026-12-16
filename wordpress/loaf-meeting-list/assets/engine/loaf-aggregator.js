/*!
 * Loaf – BMLT aggregator search for the settings screens.
 *
 * Loads the list of BMLT root servers and their service bodies from the BMLT
 * aggregator (which allows cross-origin requests) and turns two text boxes into
 * type-ahead searches:
 *   - the root server box suggests every server the aggregator knows;
 *   - a "find your service body" box suggests every service body, and picking
 *     one fills in its root server and tells the caller which body was picked.
 *
 * Aggregator service body ids are the aggregator's own, not the root server's,
 * so callers match the picked body on the real server by world id or name
 * (see LoafAggregator.matchOnServer).
 *
 *   LoafAggregator.attach({ serverInput, findInput, onPick: function (hit) {} })
 */
(function (root) {
  'use strict';
  var AGGREGATOR = 'https://aggregator.bmltenabled.org/main_server';
  var cache = null;

  function trimUrl(u) { return String(u || '').trim().replace(/\/+$/, ''); }

  function getJson(url) {
    return fetch(url, { credentials: 'omit' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  /** Promise of { servers: [{id, name, url}], bodies: [{name, parent, type, worldId, site, serverId, serverName, serverUrl, label}] } */
  function load() {
    if (cache) return cache;
    cache = Promise.all([
      getJson(AGGREGATOR + '/api/v1/rootservers'),
      getJson(AGGREGATOR + '/client_interface/json/?switcher=GetServiceBodies')
    ]).then(function (r) {
      var servers = {}, list = [];
      (r[0] || []).forEach(function (s) {
        var o = { id: String(s.id), name: String(s.name || ''), url: trimUrl(s.url) };
        if (!o.url) return;
        servers[o.id] = o;
        list.push(o);
      });
      list.sort(function (a, b) { return a.name.localeCompare(b.name); });
      var byId = {};
      (r[1] || []).forEach(function (b) { byId[String(b.id)] = b; });
      var seen = {}, bodies = [];
      (r[1] || []).forEach(function (b) {
        var s = servers[String(b.root_server_id)];
        if (!s || !b.name) return;
        var parent = byId[String(b.parent_id)];
        var pname = parent && String(parent.root_server_id) === String(b.root_server_id) ? parent.name : '';
        var label = pname ? b.name + ' (' + pname + ')' : b.name;
        if (seen[label]) label += ' – ' + s.name;
        if (seen[label]) return;
        seen[label] = 1;
        bodies.push({
          name: String(b.name), parent: pname, type: b.type || '', worldId: b.world_id || '', site: b.url || '',
          serverId: s.id, serverName: s.name, serverUrl: s.url, label: label
        });
      });
      bodies.sort(function (a, b) { return a.label.localeCompare(b.label); });
      return { servers: list, bodies: bodies };
    });
    cache.catch(function () { cache = null; });
    return cache;
  }

  /** Find the picked aggregator body in a root server's own GetServiceBodies list. */
  function matchOnServer(hit, list) {
    list = list || [];
    var norm = function (s) { return String(s || '').trim().toLowerCase(); };
    var found = null;
    if (hit.worldId) found = list.filter(function (b) { return norm(b.world_id) === norm(hit.worldId); })[0];
    if (!found) {
      var same = list.filter(function (b) { return norm(b.name) === norm(hit.name); });
      found = same.length === 1 ? same[0] : (same.filter(function (b) { return b.type === hit.type; })[0] || same[0]);
    }
    return found || null;
  }

  var uid = 0;
  function datalist(input) {
    var id = 'loaf-agg-list-' + (++uid);
    var dl = document.createElement('datalist');
    dl.id = id;
    input.parentNode.insertBefore(dl, input.nextSibling);
    input.setAttribute('list', id);
    input.setAttribute('autocomplete', 'off');
    return dl;
  }

  function attach(opts) {
    var serverInput = opts.serverInput, findInput = opts.findInput, status = opts.status;
    var byLabel = {}, started = false;
    var serverList = serverInput ? datalist(serverInput) : null;
    var findList = findInput ? datalist(findInput) : null;
    var say = function (t) { if (status) status.textContent = t || ''; };
    function start() {
      if (started) return;
      started = true;
      say('Loading the BMLT server list…');
      load().then(function (data) {
        say('');
        if (serverList) {
          var f1 = document.createDocumentFragment();
          data.servers.forEach(function (s) {
            var o = document.createElement('option');
            o.value = s.url; o.label = s.name; o.textContent = s.name;
            f1.appendChild(o);
          });
          serverList.appendChild(f1);
        }
        if (findList) {
          var f2 = document.createDocumentFragment();
          data.bodies.forEach(function (b) {
            byLabel[b.label] = b;
            var o = document.createElement('option');
            o.value = b.label;
            f2.appendChild(o);
          });
          findList.appendChild(f2);
        }
      }).catch(function (e) {
        started = false;
        say('Could not load the BMLT server list (' + e.message + '). You can still type the server URL.');
      });
    }
    [serverInput, findInput].forEach(function (el) {
      if (!el) return;
      el.addEventListener('focus', start);
      el.addEventListener('input', start);
    });
    if (findInput) {
      findInput.addEventListener('change', function () {
        var hit = byLabel[findInput.value];
        if (!hit) return;
        if (serverInput) {
          serverInput.value = hit.serverUrl;
          serverInput.dispatchEvent(new Event('input', { bubbles: true }));
          serverInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (typeof opts.onPick === 'function') opts.onPick(hit);
      });
    }
  }

  root.LoafAggregator = { URL: AGGREGATOR, load: load, attach: attach, matchOnServer: matchOnServer };

  /* Google font name suggestions for the "Google font" setting (list from Fontsource). */
  var fontList = null;
  function attachGoogleFonts(input, status) {
    if (!input) return;
    var dl = datalist(input), started = false;
    function start() {
      if (started) return;
      started = true;
      if (!fontList) {
        fontList = getJson('https://api.fontsource.org/v1/fonts?type=google').then(function (list) {
          return (list || []).map(function (f) { return { family: f.family, category: f.category || '' }; })
            .sort(function (a, b) { return a.family.localeCompare(b.family); });
        });
        fontList.catch(function () { fontList = null; });
      }
      fontList.then(function (list) {
        var frag = document.createDocumentFragment();
        list.forEach(function (f) {
          var o = document.createElement('option');
          o.value = f.family; o.label = f.category; o.textContent = f.category;
          frag.appendChild(o);
        });
        dl.appendChild(frag);
      }).catch(function (e) {
        started = false;
        if (status) status.textContent = 'Could not load the Google font list (' + e.message + '). You can still type a font name.';
      });
    }
    input.addEventListener('focus', start);
    input.addEventListener('input', start);
  }
  root.LoafGoogleFonts = { attach: attachGoogleFonts };
})(typeof self !== 'undefined' ? self : this);
