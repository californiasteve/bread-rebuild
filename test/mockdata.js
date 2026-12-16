// Fictional BMLT data for tests.
(function (root) {
  var cities = ['Portland', 'Beaverton', 'Gresham', 'Hillsboro', 'Tigard', 'Lake Oswego', 'Milwaukie', 'Vancouver', 'Oregon City', 'Tualatin'];
  var counties = ['Multnomah', 'Washington', 'Clackamas', 'Clark'];
  var names = ['Just For Today', 'Hope Without Fear', 'Clean & Serene', 'New Beginnings', 'Living Clean', 'Freedom Group', 'Step Study', 'Basic Text Study', 'Recovery Rocks', 'Women in Recovery', 'Men’s Stag', 'Lunch Bunch', 'Early Birds', 'Night Owls', 'Primary Purpose', 'Miracles Happen', 'Spiritual Awakening', 'Surrender Group', 'Keep It Simple', 'Unity Group'];
  var formats = [
    { key_string: 'O', name_string: 'Open', description_string: 'This meeting is open to addicts and non-addicts alike.', lang: 'en', id: '17', world_id: 'OPEN' },
    { key_string: 'C', name_string: 'Closed', description_string: 'This meeting is closed to non-addicts.', lang: 'en', id: '4', world_id: 'CLOSED' },
    { key_string: 'D', name_string: 'Discussion', description_string: 'Each participant may be invited to share.', lang: 'en', id: '8', world_id: 'DISC' },
    { key_string: 'BT', name_string: 'Basic Text', description_string: 'This meeting focuses on the Basic Text.', lang: 'en', id: '3', world_id: 'BT' },
    { key_string: 'St', name_string: 'Step Study', description_string: 'This meeting discusses the Twelve Steps.', lang: 'en', id: '27', world_id: 'STEP' },
    { key_string: 'WC', name_string: 'Wheelchair Accessible', description_string: 'This meeting is wheelchair accessible.', lang: 'en', id: '33', world_id: 'WCHR' },
    { key_string: 'VM', name_string: 'Virtual Meeting', description_string: 'Meets virtually.', lang: 'en', id: '54', world_id: 'VM' },
    { key_string: 'HY', name_string: 'Hybrid', description_string: 'Meets virtually and in person.', lang: 'en', id: '55', world_id: 'HYBR' },
    { key_string: 'W', name_string: 'Women', description_string: 'This meeting is for women only.', lang: 'en', id: '32', world_id: 'W' },
    { key_string: 'M', name_string: 'Men', description_string: 'This meeting is for men only.', lang: 'en', id: '29', world_id: 'M' },
    { key_string: 'Sp', name_string: 'Speaker', description_string: 'A speaker shares their experience.', lang: 'en', id: '25', world_id: 'SPK' },
    { key_string: 'NS', name_string: 'No Smoking', description_string: 'Smoking is not allowed.', lang: 'en', id: '37', world_id: 'NS' }
  ];
  var sbs = [
    { id: '29', parent_id: '1', name: 'Portland Area', description: 'Portland Area Service Committee', helpline: '(503) 555-0100', url: 'https://example.org/portland', type: 'AS' },
    { id: '39', parent_id: '1', name: 'Westside Area', description: 'Westside Area', helpline: '(503) 555-0101', url: '', type: 'AS' },
    { id: '44', parent_id: '1', name: 'East County Area', description: '', helpline: '', url: '', type: 'AS' },
    { id: '46', parent_id: '1', name: 'Clark County Area', description: '', helpline: '', url: '', type: 'AS' },
    { id: '1', parent_id: '0', name: 'Pacific Cascade Region', description: '', helpline: '', url: '', type: 'RS' }
  ];
  var seed = 7;
  function rnd(n) { seed = (seed * 9301 + 49297) % 233280; return Math.floor(seed / 233280 * n); }
  function pick(a) { return a[rnd(a.length)]; }
  var meetings = [];
  var times = ['06:30:00', '07:00:00', '10:00:00', '12:00:00', '12:15:00', '17:30:00', '18:00:00', '19:00:00', '19:30:00', '20:00:00', '21:00:00'];
  for (var i = 0; i < 230; i++) {
    var day = 1 + rnd(7);
    var fset = ['O', 'C'][rnd(2)];
    var keys = [fset, pick(['D', 'BT', 'St', 'Sp'])];
    if (rnd(3) === 0) keys.push('WC');
    if (rnd(8) === 0) keys.push('VM');
    if (rnd(10) === 0) keys.push('HY');
    if (rnd(9) === 0) keys.push(pick(['W', 'M']));
    if (rnd(2) === 0) keys.push('NS');
    var ids = keys.map(function (k) { return formats.filter(function (f) { return f.key_string === k; })[0].id; });
    var city = pick(cities);
    meetings.push({
      id_bigint: String(1000 + i), service_body_bigint: pick(['29', '39', '44', '46']), weekday_tinyint: String(day),
      venue_type: keys.indexOf('VM') >= 0 ? '2' : (keys.indexOf('HY') >= 0 ? '3' : '1'),
      start_time: pick(times), duration_time: pick(['01:00:00', '01:30:00']), time_zone: 'America/Los_Angeles',
      formats: keys.join(','), format_shared_id_list: ids.join(','), meeting_name: pick(names),
      location_text: pick(['Unity Church', 'Community Center', 'St. Mark’s Hall', 'Fire Station 3', 'Library Room B', 'Alano Club', '']),
      location_info: pick(['Back door', 'Basement', 'Room 201', '', '', 'Use side entrance']),
      location_street: (100 + rnd(9000)) + ' ' + pick(['SE Division St', 'NE Broadway', 'SW Main St', 'N Lombard St', 'Canyon Rd', 'NW 23rd Ave']),
      location_city_subsection: '', location_neighborhood: '', location_municipality: city,
      location_sub_province: pick(counties), location_province: city === 'Vancouver' ? 'WA' : 'OR', location_postal_code_1: String(97000 + rnd(300)),
      location_nation: 'US', comments: rnd(4) === 0 ? 'Bring a friend. Candlelight meeting on the last Friday.' : '',
      virtual_meeting_link: keys.indexOf('VM') >= 0 || keys.indexOf('HY') >= 0 ? 'https://zoom.us/j/' + (8000000000 + i) : '',
      virtual_meeting_additional_info: keys.indexOf('VM') >= 0 ? 'Meeting ID: 800 000 ' + i + ' Passcode: 1234' : '',
      phone_meeting_number: '', email_contact: '', published: '1'
    });
  }
  meetings.sort(function (a, b) { return a.weekday_tinyint - b.weekday_tinyint || a.start_time.localeCompare(b.start_time) || a.meeting_name.localeCompare(b.meeting_name); });
  function usedFormats(list) {
    var used = {};
    list.forEach(function (m) { m.formats.split(',').forEach(function (k) { used[k] = 1; }); });
    return formats.filter(function (f) { return used[f.key_string]; });
  }
  root.LoafMock = {
    fetcher: function (rootServer, path) {
      var sw = (/switcher=(\w+)/.exec(path) || [])[1];
      if (sw === 'GetServiceBodies') return sbs;
      if (sw === 'GetFormats') return formats;
      if (sw === 'GetServerInfo') return [{ version: '4.0.0', nativeLang: 'en' }];
      if (sw === 'GetSearchResults') {
        var list = meetings;
        var ids = []; var re = /meeting_ids\[\]=(\d+)/g, m;
        while ((m = re.exec(path))) ids.push(m[1]);
        if (ids.length) list = meetings.filter(function (x) { return ids.indexOf(x.id_bigint) >= 0; });
        var fm = /formats\[\]=(\d+)/.exec(path);
        if (fm) list = list.filter(function (x) { return x.format_shared_id_list.split(',').indexOf(fm[1]) >= 0; });
        if (path.indexOf('get_used_formats') >= 0) return { meetings: list, formats: usedFormats(list) };
        return list;
      }
      return null;
    }
  };
})(this);
