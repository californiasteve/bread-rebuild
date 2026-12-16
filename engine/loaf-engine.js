/*!
 * Loaf meeting list engine: public API.
 *   LoafEngine.generate({ config, fontsUrl, ... }) -> Promise<{ blob, pages, warnings }>
 * GPL-2.0-or-later.
 */
(function (root) {
  'use strict';
  var VERSION = '1.0.1';

  function queryParams(search) {
    var q = {};
    new URLSearchParams(search || (root.location ? root.location.search : '')).forEach(function (v, k) { q[k] = v; });
    return q;
  }

  /**
   * @param {object} args
   *   config      Bread-format settings object (raw; it is normalized here)
   *   fontsUrl    base URL of the folder holding the DejaVu .ttf files
   *   wheelchairUrl  URL of the wheelchair icon
   *   query       query-string values (custom_query, service_bodies, querystring_custom_N)
   *   bmltProxy   optional function(rootServer, path) -> Promise<json> used when JSONP fails
   *   imageProxy  optional function(url) -> Promise<dataUrl> for images without CORS
   *   preloaded   optional map of BMLT paths to responses (tests, offline use)
   *   progress    optional function(message)
   *   hooks       optional { enrichMeeting(m), shortcodes(list) }
   */
  function generate(args) {
    var query = args.query || queryParams();
    var options = root.LoafOptions.normalize(args.config, root.LoafLang, query);
    var progress = args.progress || function () {};
    var bmlt = new root.LoafContent.Bmlt(options, { proxy: args.bmltProxy, preloaded: args.preloaded, fetcher: args.fetcher, query: query, timeout: args.timeout });
    var gen = new root.LoafContent.Generator({
      options: options, lang: root.LoafLang, bmlt: bmlt, query: query, hooks: args.hooks,
      wheelchairUrl: args.wheelchairUrl, now: args.now
    });
    var t0 = Date.now();
    return gen.load(progress).then(function () {
      var items = gen.flow();
      var r = new root.LoafRender.Renderer({
        options: options, fontsUrl: args.fontsUrl, imageProxy: args.imageProxy, progress: progress,
        container: args.container, keepFrame: args.keepFrame
      });
      return r.render(items);
    }).then(function (res) {
      res.meetingCount = gen.meetingCount;
      res.ms = Date.now() - t0;
      res.options = options;
      return res;
    });
  }

  function fileName(settingId) {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return 'meetinglist_' + (settingId || 1) + '_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '.pdf';
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name || fileName();
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 60000);
  }

  root.LoafEngine = { VERSION: VERSION, generate: generate, download: download, fileName: fileName, queryParams: queryParams };
})(typeof self !== 'undefined' ? self : this);
