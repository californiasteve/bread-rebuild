/* Loaf admin screen helpers. */
jQuery(function ($) {
  var cfg = window.loafAdmin || {};

  // Tabs
  $('.loaf-tabs .nav-tab').on('click', function (e) {
    e.preventDefault();
    var tab = $(this).data('tab');
    $('.loaf-tabs .nav-tab').removeClass('nav-tab-active');
    $(this).addClass('nav-tab-active');
    $('.loaf-tab').attr('hidden', true);
    $('#loaf-tab-' + tab).removeAttr('hidden');
    $('#loaf_tab').val(tab);
    if (window.history && history.replaceState) {
      var u = new URL(location.href); u.searchParams.set('tab', tab); u.searchParams.delete('saved'); u.searchParams.delete('loaf_msg');
      history.replaceState(null, '', u.toString());
    }
  });

  // Info and setup guide: drawn from engine/guide.json + fields.json on first open.
  var guideDrawn = false;
  function drawGuide() {
    var mount = document.getElementById('loaf-guide-mount');
    if (guideDrawn || !mount || !window.LoafGuide || $('#loaf-tab-guide').is('[hidden]')) return;
    guideDrawn = true;
    LoafGuide.load(cfg.engineUrl).then(function (d) {
      d.context = 'wp';
      LoafGuide.render(mount, d);
    }).catch(function () { guideDrawn = false; mount.textContent = 'The guide could not be loaded.'; });
  }
  $('.loaf-tabs .nav-tab').on('click', drawGuide);
  drawGuide();

  $('.loaf-color').wpColorPicker();

  // Meeting templates
  $('.loaf-template-pick').on('change', function () {
    var name = $(this).val();
    var id = $(this).data('editor');
    if (!name || !cfg.templates[name]) return;
    if (!confirm('Replace the current meeting template with "' + name + '"?')) { $(this).val(''); return; }
    var html = cfg.templates[name];
    var visual = window.tinymce && tinymce.get(id) && !tinymce.get(id).isHidden();
    // Line templates use one line per line; the visual editor needs <br /> for that.
    if (visual && /\{[a-z]/i.test(html)) html = '<p>' + html.split('\n').join('<br />') + '</p>';
    if (window.tinymce && tinymce.get(id) && !tinymce.get(id).isHidden()) tinymce.get(id).setContent(html);
    $('#' + id).val(html);
    $(this).val('');
  });

  function server(path) {
    var root = $('#loaf_root_server').val().replace(/\/+$/, '');
    return $.ajax({
      url: cfg.restUrl + 'server', data: { root: root, path: path },
      beforeSend: function (x) { x.setRequestHeader('X-WP-Nonce', cfg.nonce); }
    });
  }

  $('.loaf-test-server').on('click', function () {
    var out = $('.loaf-test-result').text('Checking…');
    server('client_interface/json/?switcher=GetServerInfo').done(function (r) {
      var info = Array.isArray(r) ? r[0] : r;
      out.text(info && info.version ? 'Connected. BMLT version ' + info.version : 'Connected.');
    }).fail(function (x) {
      out.text('Could not connect: ' + ((x.responseJSON && x.responseJSON.message) || x.statusText));
    });
  });

  // BMLT aggregator search: the server box suggests servers, the finder box
  // suggests service bodies and fills in the server and service body.
  if (window.LoafAggregator && $('#loaf_root_server').length) {
    var findStatus = $('.loaf-find-status');
    LoafAggregator.attach({
      serverInput: $('#loaf_root_server')[0],
      findInput: $('#loaf_find_sb')[0],
      status: findStatus[0],
      onPick: function (hit) {
        $('.loaf-test-result').text('');
        findStatus.text('Looking up ' + hit.name + ' on ' + hit.serverUrl + '…');
        server('client_interface/json/?switcher=GetServiceBodies').done(function (list) {
          var m = LoafAggregator.matchOnServer(hit, Array.isArray(list) ? list : []);
          if (m) {
            $('#loaf_service_bodies').val(String(m.id));
            findStatus.text('Server and service body set: ' + m.name + ' (' + m.id + '). Save Changes to keep them.');
            $('.loaf-load-sb').trigger('click');
          } else {
            findStatus.text('Server set. ' + hit.name + ' was not found on it, so choose the service body below.');
          }
        }).fail(function (x) {
          findStatus.text('Server set, but its service bodies could not be loaded: ' + ((x.responseJSON && x.responseJSON.message) || x.statusText));
        });
      }
    });
  }

  if (window.LoafGoogleFonts) {
    $('.loaf-gfont').each(function () { LoafGoogleFonts.attach(this, $(this).siblings('.loaf-gfont-status')[0]); });
  }

  // Service body chooser
  // Clickable fields for meeting templates.
  $('.loaf-chips-mount').each(function () {
    var id = $(this).data('editor');
    if (!window.LoafTemplateFields) return;
    this.appendChild(LoafTemplateFields.build({
      buttonClass: 'button button-small',
      insert: function (text) {
        var ed = window.tinymce && tinymce.get(id);
        if (ed && !ed.isHidden()) ed.insertContent(text);
        else LoafTemplateFields.insertAtCursor(document.getElementById(id), text);
      }
    }));
  });

  // Rows marked data-show-if="key" show only while that checkbox is ticked.
  $('tr[data-show-if]').each(function () {
    var row = $(this), box = $('#loaf_' + row.data('show-if'));
    var sync = function () { row.toggle(box.is(':checked')); };
    box.on('change', sync); sync();
  });

  $('.loaf-load-sb').on('click', function () {
    var input = $('#loaf_service_bodies');
    var box = $('.loaf-sb-list').removeAttr('hidden').text('Loading…');
    server('client_interface/json/?switcher=GetServiceBodies').done(function (list) {
      var chosen = input.val().split(/[\s,]+/).filter(Boolean);
      var byParent = {};
      list.forEach(function (sb) { (byParent[sb.parent_id] = byParent[sb.parent_id] || []).push(sb); });
      var ids = {}; list.forEach(function (sb) { ids[sb.id] = 1; });
      box.empty();
      function add(parent, depth) {
        (byParent[parent] || []).sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (sb) {
          var lab = $('<label>').css('padding-left', depth * 18 + 'px');
          var cb = $('<input type="checkbox">').val(sb.id).prop('checked', chosen.indexOf(String(sb.id)) >= 0);
          lab.append(cb).append(' ' + sb.name + ' (' + sb.id + ')');
          box.append(lab);
          add(sb.id, depth + 1);
        });
      }
      Object.keys(byParent).forEach(function (p) { if (!ids[p]) add(p, 0); });
      var first = box.find('input:checked').first();
      if (first.length) box.scrollTop(first.closest('label').position().top + box.scrollTop() - 40);
      box.off('change').on('change', 'input', function () {
        var v = box.find('input:checked').map(function () { return this.value; }).get();
        input.val(v.join(','));
      });
    }).fail(function (x) {
      box.text('Could not load service bodies: ' + ((x.responseJSON && x.responseJSON.message) || x.statusText));
    });
  });
});
