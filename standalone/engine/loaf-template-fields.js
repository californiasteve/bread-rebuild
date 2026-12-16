/*
 * Loaf: clickable field list for meeting templates. Click a field to insert
 * {field} where the cursor is. Used by the WordPress settings page and the
 * standalone editor.  GPL-2.0-or-later.
 */
(function (root) {
  'use strict';

  var FIELDS = [
    ['Time', 'time'], ['Day', 'day'], ['Day (short)', 'day_abbr'], ['Group name', 'group'], ['Formats', 'formats'],
    ['Format names', 'format_names'], ['Location name', 'location'], ['Room / info', 'info'], ['Street', 'street'],
    ['Neighborhood', 'neighborhood'], ['City', 'city'], ['County', 'county'], ['State', 'state'], ['Zip', 'zip'],
    ['Comments', 'comments'], ['Wheelchair icon', 'wheelchair'], ['Online link', 'virtual_meeting_link'],
    ['Online info', 'virtual_meeting_additional_info'], ['Phone number', 'phone_meeting_number'],
    ['Area name', 'area_name'], ['Length (hours)', 'hrs'], ['Length (minutes)', 'mins'], ['Email', 'email']
  ];

  var HELP = 'Each line prints as a line. Text in [square brackets] is left out when a field inside it is empty, ' +
    'so [Room: {info}] only prints when there is room info. Click a field to insert it.';

  /** Insert text at the cursor of a textarea or input and fire "input". */
  function insertAtCursor(el, text) {
    var start = el.selectionStart != null ? el.selectionStart : el.value.length;
    var end = el.selectionEnd != null ? el.selectionEnd : start;
    el.value = el.value.slice(0, start) + text + el.value.slice(end);
    el.selectionStart = el.selectionEnd = start + text.length;
    el.focus();
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /**
   * Build the help line and one button per field.
   * opts.insert(text) puts the text in the editor; opts.buttonClass styles the buttons.
   */
  function build(opts) {
    var box = document.createElement('div');
    box.className = 'loaf-field-chips';
    var p = document.createElement('p');
    p.className = 'loaf-field-chips-help';
    p.textContent = HELP;
    box.appendChild(p);
    var row = document.createElement('div');
    row.className = 'loaf-field-chips-row';
    FIELDS.forEach(function (f) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = opts.buttonClass || '';
      b.textContent = f[0];
      b.title = '{' + f[1] + '}';
      b.addEventListener('mousedown', function (e) { e.preventDefault(); }); // keep the cursor in the editor
      b.addEventListener('click', function () { opts.insert('{' + f[1] + '}'); });
      row.appendChild(b);
    });
    box.appendChild(row);
    return box;
  }

  root.LoafTemplateFields = { FIELDS: FIELDS, HELP: HELP, build: build, insertAtCursor: insertAtCursor };
})(typeof self !== 'undefined' ? self : this);
