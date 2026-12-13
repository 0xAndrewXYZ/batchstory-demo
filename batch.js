/*
 * Batch page: one ferment's history, for scanning the QR code on a bag (batch.html?f=2.8), or one package's (batch.html?p=2.8-R1-P1:
 * the package, its roast and winnowing, then the ferment's history). These two addresses are printed on labels: keep them working.
 * A package page also shows how it arrived in Walpole (smell, taste, look, weight) and which batches used it, and offers
 * "Check this package in" (the phone's camera is the scanner: the label's code opens this page). batch.html?c=W26-001 is one
 * chocolate batch's story (app 1.19.0): the product and its tasting notes, the making, each package's arrival, each roast, each
 * ferment's fermentation and drying, and the farms, on one page. (Since 1.39.0 the batches a package or ferment went into are on its Trace card.)
 * Shows where the beans came from, how they fermented and dried. Never shows prices or payments.
 * app 1.39.0 (NEXT-UX chunk F): three more record pages, batch.html?d=I031 (a delivery), ?r=R3.4 (a roast) and ?s=S26-01 (a pallet),
 * and on every record page the Trace card (docs/trace.js) first, under the title: everything the lot came from and went into. It
 * replaces the ferment's and the package's "What it was made into" and the package's "Used in". Readings outside their usual range
 * (docs/ranges.js, CH_CONFIG.range) carry a Low or High badge, and the temperature and moisture charts shade the company's usual
 * curve. Tasting notes show the four intensities when a taster gave them.
 * app 1.42.0 (TRACE-2): batch.html?f= is the one ferment page (the dashboard's #ferments/<id> comes here), with the facts, deliveries,
 * "By", and for an admin Print labels and photos; batch.html?farm=<name> is a farm's page; every chart point says its reading and time;
 * the admin sidebar only once the server's fresh answer says admin. Still no price, payment or payee.
 * Works on any device connected with a link (an invite's, or the old setup link); with no signal it shows the last copy on the device.
 */
(function () {
  'use strict';
  var P = window.CH_PAGE, el = P.el;
  var $ = function (id) { return document.getElementById(id); };
  if (P.readConnect(location.hash) || P.badLink) history.replaceState(null, '', location.pathname + location.search);
  var qs = new URLSearchParams(location.search);
  var pid = (qs.get('p') || '').trim(); // a package's code (batch.html?p=3.4-R2-P1); the bag's code is ?f=
  var cid = (qs.get('c') || '').trim(); // a Walpole batch's code (batch.html?c=W26-001)
  // app 1.39.0: a delivery (Intake ID), a roast and a pallet (Shipment ID) have record pages too; the label addresses above come first
  var did = !cid && !pid && !qs.get('f') ? (qs.get('d') || '').trim() : '';
  var rid = !cid && !pid && !qs.get('f') && !did ? (qs.get('r') || '').trim() : '';
  var sid = !cid && !pid && !qs.get('f') && !did && !rid ? (qs.get('s') || '').trim() : '';
  // app 1.42.0 (TRACE-2): a farm's page, batch.html?farm=<name>: the name exactly as written ("Farm A" and "Farm  A" are two farms)
  var farmName = !cid && !pid && !qs.get('f') && !did && !rid && !sid && qs.get('farm') != null ? qs.get('farm') : null;
  var id = (qs.get('f') || '').trim() || (pid ? P.fermentOfId(pid) : '');

  function show(kids) { $('main').replaceChildren.apply($('main'), kids.filter(Boolean)); }

  /*
   * app 1.19.3: someone signed in to the admin site reads this page inside the admin pages' sidebar, so opening a record from the
   * dashboard does not feel like leaving it. Everyone else (a label's QR code, a worker's phone) keeps the plain page, untouched.
   *  - app 1.42.0 (TRACE-2 3.7): only once the server's fresh answer says this reader is an admin (data.admin === true), never from
   *    what the browser has stored alone (a kept copy, or ch.admin by itself). A worker's link and a signed-out scan get no sidebar.
   *  - The sidebar is not copied into batch.html: it is read from dashboard.html, so it is always the same one. Like every
   *    admin file that page is never kept by the service worker, so with no signal this simply does nothing.
   *  - A ferment's page marks Ferments; every other record and a farm mark Trace. The sidebar never prints (admin.css, ui.css).
   *  - Tidiness only. What this page may read is decided by Code.gs from the key it sends, exactly as before, and it
   *    still never asks for or shows money.
   */
  var shellDone = false;
  // trace2b (safety review, Low): the admin-only parts (Print labels, photos, the "check entries" hint, "By") wait for the fresh
  // answer, as the sidebar does: set only when the server has just said admin, never from a kept copy
  var freshAdmin = false;
  function adminShell(data) {
    if (shellDone || !data || data.admin !== true) return;
    var a = null;
    try { a = JSON.parse(localStorage.getItem('ch.admin') || 'null'); } catch (e) { a = null; }
    if (!a || !a.key || a.unconfirmed || !window.fetch || !window.DOMParser) return; // the shell's account menu needs the admin's sign-in
    shellDone = true;
    fetch('dashboard.html').then(function (r) { if (!r.ok) throw new Error('no shell'); return r.text(); }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html'); // parsed, never run
      var skip = doc.querySelector('a.skip-link'), bar = doc.querySelector('header.appbar'), tabs = doc.querySelector('nav.tabbar');
      var old = document.querySelector('header.appbar');
      if (!skip || !bar || !tabs || !bar.querySelector('#side-nav') || !old) return;
      skip = document.importNode(skip, true); bar = document.importNode(bar, true); tabs = document.importNode(tabs, true);
      skip.setAttribute('href', '#main');
      var here = qs.get('f') && !cid && !pid ? 'ferments' : 'batches'; // where this record lives in the sidebar: a ferment under Ferments, the rest under Trace
      [].forEach.call(bar.querySelectorAll('a[data-nav]'), function (l) { if (l.getAttribute('data-nav') === here) l.setAttribute('aria-current', 'page'); else l.removeAttribute('aria-current'); });
      [].forEach.call(tabs.querySelectorAll('[data-bar]'), function (t) { if (t.getAttribute('data-bar') === 'production') t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
      old.replaceWith(bar);
      document.body.insertBefore(skip, bar);
      bar.parentNode.insertBefore(tabs, bar.nextSibling);
      $('main').setAttribute('tabindex', '-1'); // the skip link lands here
      document.body.classList.add('shell');
      var C = window.CH_CONFIG || {};
      if (C.applyBrand) C.applyBrand(bar);
      // the shell's own behaviour (Menu and More, the account menu, the optional links): the admin pages' scripts, fetched fresh
      var files = ['icons.js', 'admin.js', 'signin.js'];
      (function next() {
        var f = files.shift();
        if (!f) { var cur = bar.querySelector('a[data-nav="' + here + '"]'); if (cur) cur.hidden = false; return; } // this record exists, so its list does
        var sc = document.createElement('script'); sc.src = f; sc.onload = next; document.body.appendChild(sc);
      })();
    }).catch(function () { shellDone = false; /* no signal, or an older site: the plain page stays */ });
  }

  function facts(rows) {
    return el('dl', { className: 'facts' }, rows.filter(function (r) { return r[1] !== '' && r[1] != null; }).map(function (r) {
      // r[2]: 1 the whole row, 2 two columns (trace2c)
      return el('div', { className: r[2] === 2 ? 'span2' : r[2] ? 'wide' : '' }, [el('dt', { text: r[0] }), el('dd', r[1] && r[1].nodeType ? {} : { text: String(r[1]) }, r[1] && r[1].nodeType ? [r[1]] : [])]);
    }));
  }
  /* ---------- Usual ranges (app 1.39.0, NEXT-UX item 2.6): one word beside a reading outside its range, never colour alone ----------
   * The range in force comes from CH_CONFIG.range (an admin's saved one, else the product default in ranges.js). Two defaults are
   * guesses (ranges.js INFO guess: peak centre, days fermenting): until an admin saves a range for them they are shown to admins
   * only, as "Above suggested" / "Below suggested", never as High or Low (coordinator, 4 Dec). A reading whose questions are all
   * switched off gets no badge. Final moisture follows Target moisture (ranges.js moistureRange). In range: nothing.
   */
  var R = window.CH_RANGES || null;
  var pageData = { admin: false, low: undefined, target: undefined }; // the read data's admin flag and Target moisture, set by each render
  function setPage(data) { pageData = { admin: data && data.admin === true, low: data ? data.target_moisture_low : undefined, target: data ? data.target_moisture : undefined }; }
  /** {range, unit, guess} for a reading, or null when it gets no badge on this page. */
  function rangeOf(key) {
    var C = window.CH_CONFIG || {};
    if (!R) return null;
    if (key === 'final_moisture') return { range: R.moistureRange(pageData.low, pageData.target), unit: '%', guess: false };
    var info = R.INFO[key];
    if (!info || !C.range) return null;
    if (C.fieldOn && info.questions.every(function (q) { return C.fieldOn(q[0], q[1]) === false; })) return null; // switched off: no badge
    var r = C.range(key), guess = !!info.guess && !(C.rangeSaved && C.rangeSaved(key));
    if (!r || (guess && !pageData.admin)) return null;
    return { range: r, unit: R.unitOf(key), guess: guess };
  }
  /** The badge for one reading: "High" / "Low" (.badge.warn), or for a guessed range "Above suggested" (.badge.plain); null in range. */
  function mark(key, value) {
    var o = rangeOf(key), v = o ? R.judge(key, value, o.range) : 'unknown';
    if (v !== 'low' && v !== 'high') return null;
    var range = R.text(o.range, o.unit);
    if (o.guess) return el('span', { className: 'badge plain range-mark', 'data-range': key, title: 'Suggested range ' + range + '. Set a usual range in Settings.', text: v === 'high' ? 'Above suggested' : 'Below suggested' });
    var why = R.words(v, o.range, o.unit); // "High. Usual 45 to 50 °C."
    return el('span', { className: 'badge warn range-mark', 'data-range': key, title: why }, [v === 'high' ? 'High' : 'Low', el('span', { className: 'sr-only', text: ' ' + why.replace(/^(High|Low)\. /, '') })]);
  }
  /** A reading's text with its badge after it (a node), or the plain text when there is no badge or no value. */
  function marked(text, key, value) {
    if (text === '' || text == null) return text;
    var m = mark(key, value);
    return m ? el('span', { className: 'with-mark' }, [String(text), ' ', m]) : text;
  }

  /*
   * The company's usual curve (spec 2.3): the middle 80 % of past finished ferments, day by day, shaded behind a ferment's line.
   * Worked out here from the tabs this page already has (ranges.js envelope: the newest 20, a day needs 8 ferments). "Past" leaves
   * out the ferment being drawn; "finished" is unloaded (temperatures) or bagged (moisture).
   */
  var usualCache = null;
  function usualSources(tabs) {
    if (usualCache && usualCache.tabs === tabs) return usualCache;
    var fs = (tabs['Ferments'] || []).map(function (r) { return { id: String(r['Ferment ID'] || ''), load: String(r['Load date'] || '').slice(0, 10), unload: String(r['Unload date'] || '').slice(0, 10) }; })
      .filter(function (f) { return f.id && f.load && f.unload; }).sort(function (a, b) { return a.load < b.load ? -1 : a.load > b.load ? 1 : 0; }); // oldest first
    var byF = Object.create(null);
    (tabs['Ferment checks'] || []).forEach(function (r) {
      var c = [1, 2, 3, 4, 5].map(function (i) { return P.num(r['Centre ' + i + ' °C']); }).filter(function (v) { return v != null; });
      if (!c.length) return;
      var id = String(r['Ferment ID'] || '');
      (byF[id] = byF[id] || []).push({ date: String(r['Date'] || '').slice(0, 10), value: c.reduce(function (t, v) { return t + v; }, 0) / c.length });
    });
    var temps = fs.map(function (f) { return { id: f.id, points: (byF[f.id] || []).map(function (p) { return { day: P.daysBetween(f.load, p.date), value: p.value }; }) }; });
    var moist = [];
    try { moist = M ? M.moistureCurves(tabs, { finished: true }).reverse().map(function (c) { return { id: c.ferment, points: c.points.map(function (p) { return { day: p.day, value: p.moisture }; }) }; }) : []; } catch (e) { moist = []; }
    usualCache = { tabs: tabs, temps: temps, moist: moist };
    return usualCache;
  }
  /** [{day, low, high}] for the temperature (kind 'temp') or moisture ('moist') chart of ferment fid; [] when there is not enough history. */
  function usualCurve(tabs, kind, fid) {
    if (!R || !tabs) return [];
    var src = usualSources(tabs)[kind === 'temp' ? 'temps' : 'moist'];
    return R.envelope(src.filter(function (c) { return c.id !== fid; }).map(function (c) { return c.points; }), { allowed: kind === 'temp' ? [0, 80] : [0, 100] });
  }
  /** The shaded area between low and high, day by day (an SVG path), drawn with the chart's own x and y. '' with fewer than two days. */
  function usualPath(env, x, y, lo, hi) {
    var e = env.filter(function (p) { return p.day >= lo && p.day <= hi; });
    if (e.length < 2) return '';
    var top = e.map(function (p, i) { return (i ? 'L' : 'M') + x(p.day).toFixed(1) + ' ' + y(p.high).toFixed(1); }).join('');
    var bot = e.slice().reverse().map(function (p) { return 'L' + x(p.day).toFixed(1) + ' ' + y(p.low).toFixed(1); }).join('');
    return '<path class="usual" d="' + top + bot + 'Z"/>';
  }
  /** A legend swatch and its words (the usual curve, or a range band). */
  function swatch(cls, words) { return el('span', { className: 'key-sw' }, [el('i', { className: 'sw ' + cls, 'aria-hidden': 'true' }), words]); }

  /**
   * Slice B: a pallet's ID as a button that opens "Also on pallet S26-03 (24)" right where it is: the same table as the dashboard and the
   * field app (CH_PAGE.palletTable), this package marked "this one". Read only; drawn from data.tabs, so it also works from the last copy.
   * A <details>: the keyboard and screen readers get it for free. The table is only built when it is first opened.
   */
  var palletTabs = null; // data.tabs of the page being drawn
  function palletInline(sid, here) {
    sid = String(sid || '');
    if (!sid) return '';
    var d = el('details', { className: 'pallet-more', 'data-pallet': sid });
    d.appendChild(el('summary', { className: 'pallet-link', 'aria-label': 'Packages on pallet ' + sid, text: sid + ' \u203A' }));
    d.addEventListener('toggle', function () {
      if (!d.open || d.querySelector('.pallet-contents')) return;
      var view = null;
      try { view = M && palletTabs ? M.palletContentsFromTabs(palletTabs, sid) : null; } catch (e) { view = null; } // a problem hides the table, never the page
      d.appendChild(el('h3', { className: 'pallet-h', text: 'Also on pallet ' + sid + (view && view.n ? ' (' + view.n + ')' : '') }));
      d.appendChild(P.palletTable(view, { here: here, href: function (pid) { return 'batch.html?p=' + encodeURIComponent(pid); }, empty: 'No packages recorded for this pallet.' }));
    });
    return d;
  }

  /**
   * Design plan, slice 5: the charts are drawn at about the width they are shown at (a phone, or the 860px page on a laptop), so
   * their text is 12px everywhere. Before, one 640-wide drawing was stretched, and its labels grew with it on a laptop.
   */
  /** A chart's spoken name is set as text on the finished drawing, never written into its markup: the markup is built from numbers only. */
  function named(fig, label) { var svg = label ? fig.querySelector('svg') : null; if (svg) svg.setAttribute('aria-label', label); return fig; }
  function chartWidth() { return Math.max(280, Math.min(1040, (document.documentElement.clientWidth || 640) - 72)); } // app 1.39.0: the record pages are 1120 px wide

  function tempChart(checks, o) { // o (the story's small charts, one per ferment on the same scales): {w, h, small, days {lo, hi}, label, usual: [{day, low, high}]}
    var pts = checks.filter(function (c) { return c.day != null && (c.centre != null || c.top != null); });
    if (!pts.length) return null;
    o = o || {};
    var lay = tempLayers(o.usual);
    var W = o.w || chartWidth(), H = o.h || 220, m = { l: o.small ? 32 : 36, r: 12, t: 12, b: 26 };
    // the axis starts at the first day with a reading (model.js dayAxis): day 0 is shown only when something was read on day 0
    var ax = o.days || window.CH_MODEL.dayAxis(pts.map(function (c) { return c.day; })), minDay = ax.lo, maxDay = ax.hi, span = maxDay - minDay;
    var x = function (d) { return m.l + (d - minDay) / span * (W - m.l - m.r); };
    var y = function (t) { return H - m.b - (Math.max(20, Math.min(60, t)) - 20) / 40 * (H - m.t - m.b); };
    var line = function (k) {
      var p = pts.filter(function (c) { return c[k] != null; });
      return p.length ? '<polyline fill="none" stroke-width="2.5" class="l-' + k + '" points="' + p.map(function (c) { return x(c.day).toFixed(1) + ',' + y(c[k]).toFixed(1); }).join(' ') + '"/>' : '';
    };
    // app 1.42.0 (TRACE-2): the points, in time order (centre before top at one check), so Tab reaches them as the readings were taken
    var dots = [];
    pts.forEach(function (c) { ['centre', 'top'].forEach(function (k) { if (c[k] != null) dots.push({ c: c, k: k }); }); });
    var pointsSvg = dots.map(function (d) { return '<circle r="3.5" class="l-' + d.k + ' pt" tabindex="0" cx="' + x(d.c.day).toFixed(1) + '" cy="' + y(d.c[d.k]).toFixed(1) + '"/>'; }).join('');
    var grid = [20, 30, 40, 50, 60].map(function (t) {
      return '<line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(t) + '" y2="' + y(t) + '"/><text class="ax" x="' + (m.l - 6) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + t + '°</text>';
    }).join('');
    var days = '';
    var dstep = Math.max(1, Math.ceil(32 / ((W - m.l - m.r) / span))); // every day while there is room for the numbers, else every second or third
    for (var d = minDay; d <= maxDay; d += dstep) days += '<text class="ax" x="' + x(d) + '" y="' + (H - 8) + '" text-anchor="middle">' + (d === minDay ? 'Day ' + d : d) + '</text>';
    // app 1.39.0: behind the lines, the usual curve of past ferments, then the usual peak range as a band
    var usual = lay.usual ? usualPath(lay.usual, x, y, minDay, maxDay) : '';
    var band = lay.peak ? '<rect class="band peak" x="' + m.l + '" y="' + y(Math.min(60, lay.peak[1] != null ? lay.peak[1] : 60)).toFixed(1) + '" width="' + (W - m.r - m.l) + '" height="' + Math.max(0, y(Math.max(20, lay.peak[0] != null ? lay.peak[0] : 20)) - y(Math.min(60, lay.peak[1] != null ? lay.peak[1] : 60))).toFixed(1) + '"/>' : '';
    return readout(named(el('figure', { className: 'chart' }, [
      el('div', { html: '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Temperatures by day since loading">' + usual + band + grid + days + line('top') + line('centre') + pointsSvg + '</svg>' }),
      o.small ? null : el('figcaption', {}, [el('span', { className: 'key centre', text: 'Centre' }), el('span', { className: 'key top', text: 'Top' }), ' average of the readings at each check, °C, by day since loading']
        .concat(tempLegend(lay, !!usual))),
    ]), o.label), dots.map(function (d) {
      var all = (d.k === 'centre' ? d.c.centres : d.c.tops) || [];
      return pointWords(d.k === 'centre' ? 'Centre' : 'Top', f1(d.c[d.k]) + ' °C', all.length > 1 ? all.map(function (v) { return f1(v); }) : null, d.c.date, d.c.time, d.c.day);
    }), !o.small);
  }
  /*
   * app 1.42.0 (TRACE-2 2): the reading readout. Every point says its reading and when it was taken, on hover and on keyboard focus:
   * an SVG <title> on each point (what a pointer and a screen reader get), and on the big charts one line under the drawing that
   * follows the point hovered or focused. The words are set as text on the finished drawing, never written into its markup (the
   * markup is built from numbers only, as named() above): "Centre 47.5 °C (46.0, 47.5, 49.0) · Nov 14, 2:30 pm · day 3".
   */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function clockWords(t) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '').trim());
    if (!m) return '';
    var h = +m[1], ap = h < 12 ? 'am' : 'pm';
    return (h % 12 || 12) + ':' + m[2] + ' ' + ap;
  }
  function pointWords(what, value, readings, date, time, day) {
    var when = [P.short(String(date || '').slice(0, 10)), clockWords(time)].filter(Boolean).join(', ');
    return [what + ' ' + value + (readings ? ' (' + readings.join(', ') + ')' : ''), when, day != null ? 'day ' + day : ''].filter(Boolean).join(' · ');
  }
  function readout(fig, words, line) {
    var pts = fig.querySelectorAll('circle.pt');
    var out = line ? el('p', { className: 'chart-readout', 'aria-live': 'polite' }) : null;
    var rest = function () { if (out) out.textContent = '\u00a0'; };
    rest();
    [].forEach.call(pts, function (c, i) {
      var w = words[i] || '', t = document.createElementNS(SVGNS, 'title');
      t.textContent = w; c.appendChild(t);
      c.setAttribute('aria-label', w);
      if (!out) return;
      var say = function () { out.textContent = w; c.classList.add('is-on'); };
      var off = function () { c.classList.remove('is-on'); rest(); };
      c.addEventListener('mouseenter', say); c.addEventListener('focus', say);
      c.addEventListener('mouseleave', off); c.addEventListener('blur', off);
    });
    if (out) { var cap = fig.querySelector('figcaption'); if (cap) fig.insertBefore(out, cap); else fig.appendChild(out); }
    return fig;
  }
  /** The temperature chart's layers: {usual: the curve or null, peak: [low, high] or null, peakWords}. */
  function tempLayers(usual) {
    var o = rangeOf('peak_centre');
    return { usual: usual && usual.length ? usual : null, peak: o && (o.range[0] != null || o.range[1] != null) ? o.range : null, peakWords: o ? (o.guess ? 'Suggested peak ' : 'Usual peak ') + R.text(o.range, o.unit) : '' };
  }
  function tempLegend(lay, drawn) {
    return [drawn ? swatch('usual', 'Usual for past ferments') : null, lay.peak ? swatch('band', lay.peakWords) : null].filter(Boolean).map(function (n) { return [' ', n]; }).reduce(function (a, b) { return a.concat(b); }, []);
  }

  /**
   * app 1.42.0 (trace2b): a log table with what says nothing left out: a row with nothing but its date (and the day it gives), and a
   * column empty in every row. keep: the headings that only place a row in time ('Date', 'Day').
   */
  function trimmed(head, rows, keep) {
    var blank = function (v) { return v == null || v === '' || (v instanceof Node && !v.textContent.trim()); };
    var said = function (h) { return keep.indexOf(h.h) < 0; };
    var live = rows.filter(function (r) { return head.some(function (h) { return said(h) && !blank(h.f(r)); }); });
    return { head: head.filter(function (h) { return !said(h) || live.some(function (r) { return !blank(h.f(r)); }); }), rows: live };
  }
  function table(head, rows) {
    if (!rows.length) return null;
    return el('div', { className: 'table-wrap' }, [el('table', { className: 'table' }, [
      el('thead', {}, [el('tr', {}, head.map(function (h) { return el('th', { className: h.n ? 'n' : '', text: h.h }); }))]),
      el('tbody', {}, rows.map(function (r) { return el('tr', {}, head.map(function (h) { var v = h.f(r), c = h.n ? 'n' : h.nw ? 'nw' : ''; return v instanceof Node ? el('td', { className: c }, [v]) : el('td', { className: c, text: v == null ? '' : String(v) }); })); })), // nw (app 1.42.0): a date on one line
    ])]);
  }


  /* ---------- Moisture by day (2.4.0): the Drying check's readings, one line, money-free ---------- */
  var bandLow = null; // the Sheet's target_moisture_low (older scripts send none: then the target line alone, as before)
  function moistureChart(curve, o) { // o (the story's small charts, one per ferment on the same scales): {w, h, small, days {lo, hi}, top, label, usual}
    if (!curve || !curve.has) return null;
    o = o || {};
    var pts = curve.points, target = Number(curve.target); // 1.43.1 (health check item 17): only ever a number reaches the SVG markup
    var hasTarget = isFinite(target);
    var W = o.w || chartWidth(), H = o.h || 220, m = { l: o.small ? 32 : 36, r: 14, t: 14, b: 26 };
    var ax = o.days || window.CH_MODEL.dayAxis(pts.map(function (q) { return q.day; })), minDay = ax.lo, maxDay = ax.hi, span = maxDay - minDay; // from the first day with a reading
    // 2.4.2: the scale stops at 100% whatever the readings say (model.js leaves out readings outside 0 to 100), and the grid has a few lines at most
    var top = Math.ceil(Math.max.apply(null, pts.map(function (q) { return q.moisture; }).concat([hasTarget ? target : 0, o.top || 0])) / 10) * 10;
    top = isFinite(top) ? Math.min(100, Math.max(10, top)) : 100;
    var gstep = Math.max(10, Math.ceil(top / 5 / 10) * 10); // about a fifth of the scale, in whole tens: six lines at most
    var x = function (d) { return m.l + (d - minDay) / span * (W - m.l - m.r); };
    var y = function (v) { return H - m.b - Math.max(0, Math.min(top, v)) / top * (H - m.t - m.b); };
    var grid = '';
    for (var g = 0; g <= top; g += gstep) grid += '<line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text class="ax" x="' + (m.l - 6) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '%</text>';
    var days = '';
    var step = Math.max(span > 14 ? Math.ceil(span / 10) : 1, Math.ceil(32 / ((W - m.l - m.r) / span)));
    for (var d = minDay; d <= maxDay; d += step) days += '<text class="ax" x="' + x(d) + '" y="' + (H - 8) + '" text-anchor="middle">' + (d === minDay ? 'Day ' + d : d) + '</text>';
    var line = '<polyline fill="none" stroke-width="2.5" class="l-moist" points="' + pts.map(function (q) { return x(q.day).toFixed(1) + ',' + y(q.moisture).toFixed(1); }).join(' ') + '"/>';
    var dots = pts.map(function (q) { // app 1.42.0: each point takes keyboard focus, in time order, and says its reading (readout)
      return q.final ? '<circle r="6.5" class="l-final pt" tabindex="0" cx="' + x(q.day).toFixed(1) + '" cy="' + y(q.moisture).toFixed(1) + '"/>' : '<circle r="3.5" class="l-moist pt" tabindex="0" cx="' + x(q.day).toFixed(1) + '" cy="' + y(q.moisture).toFixed(1) + '"/>';
    }).join('');
    var band = window.CH_MODEL.targetBand(bandLow, target); // P1-C: a 6-8% band, shaded, when the script sent its lower end
    var shade = band.has_band ? '<rect class="band" x="' + m.l + '" y="' + y(band.high) + '" width="' + (W - m.r - m.l) + '" height="' + Math.max(0, y(band.low) - y(band.high)) + '"/>' : '';
    var tline = !hasTarget ? '' : shade + '<line class="target" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(target) + '" y2="' + y(target) + '"/><text class="ax" x="' + (m.l + 8) + '" y="' + (y(target) - 6) + '">' + (band.has_band ? 'Target ' + band.text : 'target ' + target + '%') + '</text>';
    var fin = curve.final ? ' The ringed point is the final moisture, ' + curve.final.moisture + '%.' : '';
    var reached = curve.days_to_target != null ? ' Reached ' + target + '% on day ' + curve.days_to_target + '.' : '';
    var usual = o.usual && o.usual.length ? usualPath(o.usual, x, y, minDay, maxDay) : ''; // app 1.39.0: the usual curve of past ferments, behind everything
    return readout(named(el('figure', { className: 'chart moisture' }, [
      el('div', { html: '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Moisture by day of drying">' + usual + grid + days + tline + line + dots + '</svg>' }),
      o.small ? null : el('figcaption', {}, [el('span', { className: 'key moist', text: 'Moisture' }), ' average of the readings each day, % by day of drying, counted from unloading.' + fin + reached].concat(usual ? [' ', swatch('usual', 'Usual for past ferments')] : [])),
    ]), o.label), pts.map(function (q) {
      var all = q.readings || [];
      return pointWords(q.final ? 'Final moisture' : 'Moisture', q.moisture + '%', !q.final && all.length > 1 ? all.map(function (v) { return f1(v); }) : null, q.date, '', q.day);
    }), !o.small);
  }

  /* ---------- Tasting notes (2.4.0): on every history page; flagged ones stand out ---------- */
  var M = window.CH_MODEL;
  /*
   * app 1.39.0 (NEXT-UX item 5.5): the four intensities a taster may give (Low, Medium or High), read here from the Tasting notes tab
   * by Note ID until model.js tastingNotes carries them. One line, after the flavour words: "Cocoa high · Acidity low · …". A note
   * without them shows exactly what it showed before.
   */
  var INTENSITY = ['Cocoa', 'Acidity', 'Bitterness', 'Astringency'], LEVELS = ['Low', 'Medium', 'High'];
  var intensityCache = null;
  function intensities(tabs, noteId) {
    if (!intensityCache || intensityCache.tabs !== tabs) {
      intensityCache = { tabs: tabs, by: Object.create(null) };
      ((tabs || {})['Tasting notes'] || []).forEach(function (r) {
        var words = INTENSITY.map(function (k) {
          var v = String(r[k] == null ? '' : r[k]).trim(), i = LEVELS.map(function (l) { return l.toLowerCase(); }).indexOf(v.toLowerCase());
          return i >= 0 ? k + ' ' + LEVELS[i].toLowerCase() : '';
        }).filter(Boolean);
        if (words.length && r['Note ID']) intensityCache.by[String(r['Note ID'])] = words.join(' · ');
      });
    }
    return intensityCache.by[String(noteId || '')] || '';
  }
  var noteTabs = null; // data.tabs of the page being drawn, for the intensities
  function noteCard(n, opts) {
    var link = !n.here && !n.orphan && M ? M.tastingLink(opts.tabs, n) : '';
    var about = n.here ? null : (link ? el('a', { href: link, text: n.about }) : el('span', { text: n.about + (n.orphan ? ' (no longer in the records)' : '') }));
    return el('li', { className: 'tnote' + (n.off ? ' off' : '') + (n.orphan ? ' orphan' : '') }, [
      el('div', { className: 'tnote-head' }, [
        el('strong', { text: P.long(n.date) || 'No date' }),
        n.sample ? el('span', { className: 'sub', text: n.sample }) : null,
        n.score != null ? el('span', { className: 'badge info', text: P.fmt(n.score, 1) + ' / 10' }) : null,
        n.off ? el('span', { className: 'badge bad', text: 'Something off' }) : null,
        about,
        n.by && freshAdmin ? el('span', { className: 'sub', text: 'by ' + n.by }) : null, // trace2c: who tasted, for a freshly confirmed admin only (as "By")
      ]),
      n.flavours.length ? el('p', { className: 'chips-row' }, n.flavours.map(function (w) { return el('span', { className: 'badge tasting', text: w }); })) : null,
      intensities(opts.tabs, n.id) ? el('p', { className: 'tn-int', text: intensities(opts.tabs, n.id) }) : null,
      n.notes ? el('p', { className: 'quote', text: '“' + n.notes + '”' }) : null,
    ]);
  }
  /** The "Tasting notes" section of a history page (kind: Ferment, Package or Batch), with the button that opens the form pre-filled. */
  function tastingCard(data, kind, ref) {
    if (!M) return null;
    var tabs = data.tabs || {};
    var notes = M.tastingTrail(tabs, kind, ref);
    var r = P.role(), may = r && r !== 'viewer';
    var key = kind.toLowerCase();
    var qs2 = 'kind=' + kind + '&' + key + '=' + encodeURIComponent(ref);
    var go = may ? el('a', { className: 'btn btn-primary', id: 'add-tasting', href: 'index.html#/form/tasting_note?' + qs2, text: 'Add a tasting note' }) : null;
    return el('section', { className: 'card tasting', id: 'tasting' }, [
      el('h2', { text: 'Tasting notes' }),
      notes.length ? el('ul', { className: 'tnotes' }, notes.map(function (n) { return noteCard(n, { tabs: tabs }); })) : el('p', { className: 'sub', text: 'No tasting notes yet.' }),
      go,
    ]);
  }

  var f1 = function (v) { return v == null ? '' : P.fmt(v, 1); };
  var batchNames = function (p) { return (p.uses || []).map(function (u) { return u.batch; }).filter(function (b, i, a) { return a.indexOf(b) === i; }).join(', '); };
  /** Where a package is now, most advanced step first: used in a batch, checked in, shipped, packed. */
  function where(p) {
    var used = p.uses || [];
    if (used.length) return (used.some(function (u) { return u.emptied; }) ? 'Used up in batch ' : 'Used in batch ') + batchNames(p);
    if (p.arrival) return 'Checked in' + (p.arrival.date ? ' ' + P.long(p.arrival.date) : '') + (p.arrival.problems.length ? ' · ' + p.arrival.problems.join(', ').toLowerCase() + ' not OK' : '');
    return p.shipment ? 'Shipped' + (p.ship_date ? ' ' + P.long(p.ship_date) : '') : 'Packed' + (p.pack_date ? ' ' + P.long(p.pack_date) : '');
  }
  function packageRows(list) {
    return table([
      { h: 'Package', f: function (p) { return p.id; } }, { h: 'Contents', f: function (p) { return p.contents; } }, { h: 'Type', f: function (p) { return p.type; } },
      { h: 'Lbs', n: 1, f: function (p) { return f1(p.lbs); } }, { h: 'Where it is', f: where },
    ].concat(list.some(function (p) { return p.arrival; }) ? [
      { h: 'Arrived lbs', n: 1, f: function (p) { return p.arrival && p.arrival.lbs != null ? f1(p.arrival.lbs) : ''; } },
      { h: 'Smell · taste · look', f: function (p) { return p.arrival ? p.arrival.checks.map(function (c) { return c.word || '–'; }).join(' · ') : ''; } },
    ] : []), list);
  }

  /** What happened to the package in Walpole: how it arrived, and the batches that used it. */
  function arrivalCard(v, p) {
    var a = v.arrival, r = P.role();
    var C = window.CH_CONFIG || {};
    var may = (r === 'walpole' || r === 'admin') && (!C.areaOn || C.areaOn('making')); // the same people who may send the Check in form (2.3.0: while Making is on)
    var go = may ? el('a', { className: 'btn btn-primary', id: 'check-in', href: 'index.html#/form/arrival?package=' + encodeURIComponent(pid), text: 'Check this package in' }) : null;
    if (!a) return el('section', { className: 'card', id: 'arrival' }, [el('h2', { text: 'Arrival check' }), el('p', { className: 'sub', text: 'Not checked in yet.' }), go]);
    var chip = function (c) { return el('span', { className: 'badge ' + (c.ok === false ? 'bad' : c.ok ? 'ok' : 'info'), text: c.what + ': ' + (c.word || 'not checked') }); };
    var change = a.change_lbs == null ? '' : (a.change_lbs > 0 ? '+' : '') + f1(a.change_lbs) + ' lbs' + (a.change_pct != null ? ' (' + (a.change_pct > 0 ? '+' : '') + a.change_pct + '%)' : '') + (p.lbs != null ? ' from ' + f1(p.lbs) + ' lbs packed' : '');
    return el('section', { className: 'card', id: 'arrival' }, [
      el('h2', { text: 'Arrival check' }),
      el('p', { className: 'chips-row' }, a.checks.map(chip)),
      facts([['Checked in', P.long(a.date)], ['Weight on arrival', a.lbs != null ? f1(a.lbs) + ' lbs' : ''], ['Change in weight', change]]),
      a.notes ? el('p', { className: 'quote', text: '“' + a.notes + '”' }) : null,
    ]);
  }
  function stateOf(v, p) {
    if (v.uses && v.uses.length) return v.uses.some(function (x) { return x.emptied; }) ? ['info', 'Used up'] : ['info', 'In use'];
    if (v.arrival) return v.arrival.problems.length ? ['warn', 'Checked in · check'] : ['ok', 'Checked in'];
    return p.shipment ? ['ok', 'Shipped'] : ['info', 'Packed'];
  }

  /** Roasting, winnowing, packing and shipping for this ferment. Never prices or payments. */
  function roastingCard(b) {
    if (!b.roasts.length) return el('section', { className: 'card later' }, [el('h2', { text: 'Roasting, packing and shipping' }), el('p', { className: 'sub', text: 'Not roasted yet.' })]);
    var m = function (v) { return v == null ? '' : v + ' min'; };
    var all = [];
    b.roasts.forEach(function (r) { all = all.concat(r.packages); });
    return el('section', { className: 'card', id: 'roasting' }, [
      el('h2', { text: 'Roasting and winnowing' }),
      table([
        // P2-A: a roast made with other ferments' beans says so, and how much of it was this ferment's
        { h: 'Roast', f: function (r) { return r.id + (r.mixed && b.id ? ' (with ' + r.ferments.filter(function (x) { return x !== b.id; }).join(', ') + ')' : ''); } }, { h: 'Date', f: function (r) { return P.short(r.date); } },
        { h: 'Beans in', n: 1, f: function (r) { return r.beans_in == null ? '' : r.mixed && b.id ? f1(r.from_lbs) + ' of ' + f1(r.beans_in) + ' lbs' : f1(r.beans_in) + ' lbs'; } },
        { h: 'To start temp', n: 1, f: function (r) { return m(r.mins_to_start); } }, { h: 'To max temp', n: 1, f: function (r) { return m(r.mins_to_max); } },
        { h: 'Max °C', n: 1, f: function (r) { return marked(r.max_temp, 'roast_max_temp', r.max_temp); } }, { h: 'Cooling', n: 1, f: function (r) { return m(r.cooling_min); } },
        { h: 'Nibs', n: 1, f: function (r) { return r.nib_lbs != null ? f1(r.nib_lbs) + ' lbs' : 'Not winnowed yet'; } },
        { h: 'Shells', n: 1, f: function (r) { return r.shell_lbs != null ? f1(r.shell_lbs) + ' lbs' : ''; } },
        { h: 'Nib yield', n: 1, f: function (r) { return r.nib_yield != null ? r.nib_yield + '%' : ''; } },
        { h: 'Lost', n: 1, f: function (r) { return r.loss_lbs != null ? f1(r.loss_lbs) + ' lbs · ' + r.loss_pct + '%' : ''; } },
        { h: 'Loads', n: 1, f: function (r) { return r.loads; } },
        { h: 'Notes', f: function (r) { return [r.plan, r.log_ref ? 'Log: ' + r.log_ref : '', r.notes, r.winnow_notes].filter(Boolean).join(' · '); } },
      ], b.roasts),
      el('h2', { className: 'sub-h', text: 'Packages' }),
      packageRows(all) || el('p', { className: 'sub', text: 'Nothing packed yet.' }),
    ]);
  }

  function renderPackage(data, stale) {
    bandLow = data.target_moisture_low; palletTabs = data.tabs || null; noteTabs = data.tabs || null; setPage(data);
    var v = P.packageView(data, pid);
    var b = P.batch(data, v && v.ferment ? v.ferment : id); // the package's own record first; the ferment read from the ID only if it is not there
    var banner = stale ? el('p', { className: 'notice warn', text: 'No connection: showing the copy saved on this device, from ' + new Date(data.at).toLocaleString() + '.' }) : null;
    if (!v) {
      show([banner, el('h1', { text: 'Package ' + pid }),
        el('p', { className: 'notice warn', text: 'This package is not in the records on this phone yet.' + (b ? ' Showing ferment ' + id + '.' : '') + ' If it was packed just now, connect to the internet and scan again.' })].concat(b ? bodyCards(b, data) : []));
      return;
    }
    var p = v.pkg || { id: pid, contents: '', lbs: null, type: '', pack_date: '', shipment: '', ship_date: '' };
    var r = v.roast;
    // P2-A: a package of a roast made from several ferments: every one is named ("3.4, 3.5"), the farms are worked out over all of them by
    // each ferment's share of the roast, and the full history below is the first ferment's (each has its own page)
    var many = (v.ferments || []).length > 1, others = many ? v.ferments.slice(1).map(function (f) { return P.batch(data, f); }) : [];
    var shares = many ? (P.roastLines(data.tabs || {})[p.roast || (r && r.id) || ''] || []) : [];
    show([banner,
      el('div', { className: 'head' }, [
        el('div', {}, [el('p', { className: 'eyebrow', text: 'Package · full story' }), el('h1', { text: 'Package ' + pid }),
          subLine([p.contents, p.lbs != null ? f1(p.lbs) + ' lbs' : '', P.long(p.pack_date)])]),
        el('span', { className: 'badge ' + stateOf(v, p)[0], text: stateOf(v, p)[1] }),
      ]),
      v.arrival ? null : arrivalCard(v, p), // not checked in yet: the button comes first, it is why the label was scanned
      traceCard(data, 'package', pid), // app 1.39.0: in place of "Used in" and "What it was made into"
      summaryCard(b, r, p, v, many ? [b].concat(others) : null, shares),
      v.arrival ? arrivalCard(v, p) : null,
      el('h2', { className: 'sub-h', text: 'Details' }),
      el('section', { className: 'card' }, [
        el('h2', { text: 'This package' }),
        facts([['Contents', p.contents], ['Net weight', p.lbs != null ? f1(p.lbs) + ' lbs' : ''], ['Type', p.type], ['Package', v.siblings ? v.place + ' of ' + v.siblings + (/^shells?$/i.test(p.contents) ? ' (shells)' : '') : ''],
          ['Packed', P.long(p.pack_date)], ['Shipped', P.long(p.ship_date)], ['Shipment', palletInline(p.shipment, pid), true], ['Checked in', P.long(v.arrival && v.arrival.date)], [many ? 'Ferments' : 'Ferment', (v.ferments || []).join(', ') || v.ferment], ['Roast', r ? r.id : ''],
          ['Roasted', r ? P.long(r.date) : ''], ['Winnowed', r ? P.long(r.winnow_date) : ''], ['Roast max temp', r && r.max_temp != null ? marked(r.max_temp + ' °C', 'roast_max_temp', r.max_temp) : ''], ['Nib yield', r && r.nib_yield != null ? r.nib_yield + '%' : '']]),
        p.notes ? el('p', { className: 'quote', text: '“' + p.notes + '”' }) : null,
      ]),
      r ? el('section', { className: 'card' }, [el('h2', { text: 'Its roast' }), roastingTable(r)]) : null,
      tastingCard(data, 'Package', pid),
      b ? el('h2', { className: 'sub-h', text: 'Full history of ferment ' + b.id }) : null,
      b && many ? el('p', { className: 'sub', id: 'other-ferments' }, ['This roast also took beans from '].concat([].concat.apply([], v.ferments.slice(1).map(function (f, i) {
        return [i ? ', ' : '', el('a', { href: 'batch.html?f=' + encodeURIComponent(f), text: 'ferment ' + f })];
      })), ['. Each has its own page.'])) : null,
    ].concat(b ? bodyCards(b, data) : []));
    document.title = 'Package ' + pid + ' · ' + ((window.CH_CONFIG || {}).company || 'Cocoahead');
  }
  /** The front of a package page: farms first, then the roast, the weight, fermentation and drying. Details follow underneath. */
  function summaryCard(b, r, p, v, all, shares) {
    var farmLbs = Object.create(null);
    if (b) b.farms.forEach(function (i) { farmLbs[i.farm] = (farmLbs[i.farm] || 0) + (i.lbs || 0); });
    var farms = Object.keys(farmLbs).sort(function (a, c) { return farmLbs[c] - farmLbs[a]; }).map(function (k) { return k + (b.wet ? ' (' + Math.round(farmLbs[k] / b.wet * 100) + '%)' : ''); }).join(', ');
    if (all) { // P2-A, a mixed roast: each farm's share of the wet beans in each ferment, times that ferment's share of the roast
      var pct = Object.create(null);
      all.forEach(function (x) {
        if (!x || !x.wet) return;
        var sh = shares.filter(function (l) { return l.ferment === x.id; }).reduce(function (t, l) { return t + l.share; }, 0);
        x.farms.forEach(function (i) { pct[i.farm] = (pct[i.farm] || 0) + sh * (i.lbs || 0) / x.wet; });
      });
      farms = Object.keys(pct).sort(function (a, c) { return pct[c] - pct[a]; }).map(function (k) { return k + ' (' + Math.round(pct[k] * 100) + '%)'; }).join(', ');
    }
    return el('section', { className: 'card summary' }, [
      el('h2', { text: 'Package summary' }),
      facts([
        ['Farms', farms || 'Not recorded', 1],
        ['Roast max temperature', r && r.max_temp != null ? marked(r.max_temp + ' °C', 'roast_max_temp', r.max_temp) : ''],
        ['Time to max temperature', r && r.mins_to_max != null ? r.mins_to_max + ' min' : ''],
        ['Cooling', r && r.cooling_min != null ? r.cooling_min + ' min' : ''],
        ['Package weight', p.lbs != null ? f1(p.lbs) + ' lbs ' + (p.contents || '').toLowerCase() : ''],
        ['Roast and winnow loss', r && r.loss_pct != null ? r.loss_pct + '% (' + f1(r.loss_lbs) + ' of ' + f1(r.beans_in) + ' lbs)' : ''],
        ['Days fermenting', b && !all ? marked(b.ferment_days, 'ferment_days', b.ferment_days) : ''], ['Days drying', b && !all ? b.drying_days : ''], ['Final moisture', b && !all && b.moisture != null ? marked(b.moisture + '%', 'final_moisture', b.moisture) : ''], // one ferment's figures only (a mixed roast: on each ferment's page)
        ['Ferments', all ? (v.ferments || []).join(', ') : ''],
        ['Where it is now', v && (v.arrival || (v.uses && v.uses.length)) ? where(p) : ''],
      ]),
    ]);
  }
  function roastingTable(r) { return roastingCard({ roasts: [r] }).children[1]; }

  /** Is this optional question asked (Settings → What you track)? A fact about one that is switched off is left out (app 1.42.0, as the dashboard's page did). */
  function asked(form, key) { var C = window.CH_CONFIG || {}; return !C.fieldOn || !!C.fieldOn(form, key); }
  function ask(form, key, row) { return asked(form, key) ? row : null; }
  var plainBadge = function (tone, text) { return el('span', { className: 'badge ' + tone, text: text }); };
  /** P1-C: the outside of the beans: the first dry day and how many days it took, with Too fast / Too slow (the Drying view's words). */
  function outsideFact(b, tabs) {
    if (!M || !M.outsideDry) return null;
    var o = M.outsideDry(tabs || {}, b.id, P.today()), days = function (n) { return plural(n, 'day'); };
    var pill = function (flag) { return flag === 'fast' ? plainBadge('warn', 'Too fast') : flag === 'slow' ? plainBadge('warn', 'Too slow') : null; };
    var withPill = function (text, p) { return p ? el('span', { className: 'with-mark' }, [text, ' ', p]) : text; };
    if (o.date) return ['Outside dry', withPill(P.long(o.date) + (o.days != null ? ' (' + days(o.days) + ')' : ''), pill(o.flag)), 2];
    if (b.stage === 'Drying' && o.waiting != null) return ['Outside dry', withPill('Not yet (' + days(o.waiting) + ' since unloading)', o.waiting >= M.DRY_OUTSIDE.slowFrom ? pill('slow') : null), 2];
    return null;
  }
  /*
   * A ferment's history, as on its own page and under a package's. app 1.42.0 (TRACE-2 2): this is the one ferment page; it gained
   * what the dashboard's ferment page had: the facts (a fact about a switched-off question left out), the deliveries table (in
   * place of the list of farms), and "By" on checks and drying. Never a price, a payment or a payee.
   */
  function fermentNodes(b, data, stale) {
    var tabs = data.tabs || {}, dried = M && M.dryingShown ? M.dryingShown(asked) : { outside: true, inside: true };
    var est = function (i) { return b.dry != null && b.wet && i.lbs != null ? i.lbs / b.wet * b.dry : null; };
    var daysFermenting = b.ferment_days == null && b.ferment_days_raw != null
      ? (freshAdmin ? 'Check entries for ' + b.id + ' (the dates give ' + b.ferment_days_raw + ' days)' : '') // an impossible number of days: an admin (the fresh answer says so) is told where to look
      : marked(b.ferment_days, 'ferment_days', b.ferment_days);
    var shape = plural(b.boxes, 'box', 'boxes') + (b.ferment_days != null ? ', ' + plural(b.ferment_days, 'day') : b.ferment_days_raw != null ? '' : ' so far');
    // trace2b: who logged each check is for a freshly confirmed admin only (the page is shown to buyers, workers and a QR scan)
    var byCol = freshAdmin ? { h: 'By', nw: 1, f: function (r) { return r.by; } } : null;
    var checks = trimmed([
      { h: 'Date', nw: 1, f: function (r) { return P.short(r.date); } }, { h: 'Day', n: 1, f: function (r) { return r.day; } },
      { h: 'Stage', f: function (r) { return r.stage === 'Turn' ? (r.turn ? 'Into box ' + (r.turn + 1) : 'Next box') : r.stage; } },
      { h: 'Centre °C', n: 1, f: function (r) { return f1(r.centre); } }, { h: 'Top °C', n: 1, f: function (r) { return f1(r.top); } },
      { h: 'Colour', f: function (r) { return r.colour; } }, { h: 'Smell', f: function (r) { return r.smell; } }, { h: 'Cut test', f: function (r) { return r.cut; } },
      { h: 'Notes', f: function (r) { return [r.problems ? 'Problems: ' + r.problems : '', r.added ? 'Added: ' + r.added : '', r.notes].filter(Boolean).join(' · '); } },
      byCol,
    ].filter(Boolean), b.checks, ['Date', 'Day']);
    var drying = trimmed([
      { h: 'Date', nw: 1, f: function (r) { return P.short(r.date); } }, { h: 'Where', f: function (r) { return r.location; } }, { h: 'Weather', f: function (r) { return r.weather; } },
      { h: 'Tent', f: function (r) { // 1.30.0: only when a reading was taken
        var t = r.tent_temp != null ? marked(r.tent_temp + ' °C', 'tent_temp', r.tent_temp) : '', hu = r.tent_humidity != null ? marked(r.tent_humidity + '% humidity', 'tent_humidity', r.tent_humidity) : '';
        if (!(t instanceof Node) && !(hu instanceof Node)) return [t, hu].filter(Boolean).join(' · ');
        return el('span', {}, [t, t && hu ? ' · ' : '', hu].filter(Boolean));
      } },
      { h: 'Outside', f: function (r) { return r.outside_state || (r.outside != null ? r.outside + '% dry' : ''); } }, { h: 'Inside', f: function (r) { return r.inside; } },
      { h: 'Moisture', n: 1, f: function (r) { return r.moisture != null ? r.moisture + '%' : ''; } }, { h: 'Mold or bloom', f: function (r) { return r.mold; } },
      { h: 'Notes', f: function (r) { return [r.treatment, r.note].filter(Boolean).join(' · '); } },
      byCol ? { h: 'By', nw: 1, f: function (r) { return r.by; } } : null,
    ].filter(Boolean), b.drying, ['Date']);
    var cardFacts = function (rows) { var d = facts(rows.filter(Boolean)); d.classList.add('card-facts'); return d.children.length ? d : null; };
    return [
      staleBanner(data, stale),
      el('div', { className: 'head' }, [
        el('div', {}, [el('p', { className: 'eyebrow', text: 'Season ' + b.season + ' · full story' }), el('h1', { text: 'Ferment ' + b.id }),
          subLine([b.load_date ? 'Loaded ' + P.long(b.load_date) : '', b.wet != null ? P.fmt(b.wet) + ' lbs wet' : ''])]),
        el('span', { className: 'badge ' + (b.stage === 'Bagged' ? 'ok' : 'info'), text: b.stage }),
      ]),
      // trace2b: ten facts at a glance; the rest sit at the top of the card they belong to
      el('section', { className: 'card', id: 'glance' }, [
        el('h2', { text: 'At a glance' }),
        facts([
          ['Loaded', P.long(b.load_date)], ['Unloaded', P.long(b.unload_date)], ['Days fermenting', daysFermenting],
          ask('ferment_check', 'centre', ['Peak centre', b.peak != null ? marked(f1(b.peak) + ' °C', 'peak_centre', b.peak) : '']),
          ['Wet beans', b.wet != null ? P.fmt(b.wet) + ' lbs' : ''], ['Dry beans', b.dry != null ? P.fmt(b.dry) + ' lbs' : ''], ['Yield', b.yield != null ? b.yield + '%' : ''],
          dried.inside ? ['Days drying', b.drying_days] : null,
          ask('finish_drying', 'moisture', ['Final moisture', b.moisture != null ? marked(b.moisture + '%', 'final_moisture', b.moisture) : '']), ['Bagged', P.long(b.bagged)],
        ].filter(Boolean)),
      ]),
      el('section', { className: 'card', id: 'deliveries' }, [
        el('h2', { text: 'Deliveries' }),
        table([
          { h: 'Delivery', f: function (i) { return i.id ? el('a', { href: 'batch.html?d=' + encodeURIComponent(i.id), text: i.id }) : ''; } },
          { h: 'Farm', f: function (i) { return i.named ? el('a', { href: 'batch.html?farm=' + encodeURIComponent(i.named), text: i.named }) : i.farm; } },
          { h: 'Wet lbs', n: 1, f: function (i) { return i.lbs != null ? P.fmt(i.lbs, i.lbs % 1 ? 1 : 0) : ''; } },
          { h: 'Share', n: 1, f: function (i) { return b.wet && i.lbs != null ? Math.round(i.lbs / b.wet * 1000) / 10 + '%' : ''; } },
          { h: 'Est. dry lbs', n: 1, f: function (i) { var v = est(i); return v != null ? '≈ ' + f1(v) : ''; } },
        ], b.farms) || el('p', { className: 'sub', text: 'No deliveries recorded.' }),
      ]),
      el('section', { className: 'card', id: 'fermentation' }, [
        el('h2', { text: 'Fermentation' }),
        cardFacts([['Shape', shape], ['Checks logged', b.checks_logged ? String(b.checks_logged) : ''], ask('new_ferment', 'juice', ['Juice', b.juice]),
          ask('new_ferment', 'additions', ['Additions', b.additions, 2]), ask('new_ferment', 'plan', ['Ferment plan', b.plan]), ask('new_ferment', 'box_type', ['Box type', b.box]),
          ask('new_ferment', 'station', ['Station', b.station]), ask('new_ferment', 'brix', ['Brix', marked(b.brix, 'brix', b.brix)])]),
        b.notes && asked('new_ferment', 'notes') ? el('p', { className: 'quote', text: '“' + b.notes + '”' }) : null,
        tempChart(b.checks, { usual: usualCurve(data.tabs, 'temp', b.id) }) || el('p', { className: 'sub', text: 'No temperatures recorded yet.' }),
        table(checks.head, checks.rows),
      ]),
      el('section', { className: 'card', id: 'drying' }, [
        el('h2', { text: 'Drying' }),
        cardFacts([dried.outside ? outsideFact(b, tabs) : null, dried.inside ? ['Inside dry', P.long(b.inside_dry)] : null, ask('ferment_check', 'drying_setup', ['Drying setup', b.drying_setup, 1]),
          ['Bags', b.bags != null ? b.bags + (b.labels && asked('finish_drying', 'bag_labels') ? ' · marked ' + b.labels : '') : '']]),
        moistureChart(M ? M.moistureCurve(data.tabs || {}, b.id, data.target_moisture) : null, { usual: usualCurve(data.tabs, 'moist', b.id) }),
        table(drying.head, drying.rows) || el('p', { className: 'sub', text: 'No drying notes yet.' }),
      ]),
      roastingCard(b),
    ];
  }
  /* ---------- The tree-to-bar story (app 1.19.0): batch.html?c=W26-001 ----------
   * One page for one chocolate batch, read as a timeline: the product and its tasting notes, how the chocolate was made, how each
   * package arrived, each roast, each ferment (fermentation and drying), and the farms. It starts at the bar and works back to the
   * farm, because the question it answers starts at the bar ("why does this one taste like this?"); "Farm first" turns it round.
   * Everything is worked out by model.js batchStory() from the copy of the records this page already has: no price or payment is read.
   */
  var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); };
  var dash = function () { return el('span', { className: 'none', title: 'Nothing recorded yet', text: '–' }); };
  var lbsOf = function (v) { return v == null ? '' : f1(v) + ' lbs'; };
  var degC = function (v) { return v == null ? '' : f1(v) + ' °C'; };
  // An ID as part of an anchor: letters, digits, dots and hyphens as they are, anything else by its code ("2.1 a" and "2.1/a" stay apart)
  var anchor = function (kind, id) { return kind + '-' + String(id).replace(/[^A-Za-z0-9.-]/g, function (ch) { return '_' + ch.charCodeAt(0).toString(16) + '_'; }); };
  /** "Nov 3, 2026", or "Nov 3 – Nov 12, 2026" (the year once when it is the same). */
  function span(a, b) {
    if (!a || !b || a === b) return P.long(a || b);
    return (a.slice(0, 4) === b.slice(0, 4) ? P.short(a) : P.long(a)) + ' – ' + P.long(b);
  }
  function storyOrder() { return P.load('ch.story.order', 'bar') === 'farm' ? 'farm' : 'bar'; }

  /** One tasting note as a row: the score first, then when, what and who, the flavour words, and what was written. */
  function storyNote(n) {
    return el('li', { className: 'tnote' + (n.off ? ' off' : '') + (n.orphan ? ' orphan' : '') }, [
      el('div', { className: 'tn-score' }, n.score != null ? [el('strong', { text: P.fmt(n.score, 1) }), el('small', { text: ' / 10' })] : [dash(), el('span', { className: 'sr-only', text: 'No score' })]),
      el('div', { className: 'tn-body' }, [
        el('p', { className: 'tn-meta' }, [
          el('strong', { text: P.long(n.date) || 'No date' }),
          n.sample ? el('span', { text: n.sample }) : null,
          n.by ? el('span', { text: 'by ' + n.by }) : null,
          n.off ? el('span', { className: 'badge bad', text: 'Something off' }) : null,
          n.orphan ? el('span', { text: '(about one no longer in the records)' }) : null,
        ]),
        n.flavours.length ? el('p', { className: 'tn-words', text: n.flavours.join(' · ') }) : null,
        intensities(noteTabs, n.id) ? el('p', { className: 'tn-int', text: intensities(noteTabs, n.id) }) : null,
        n.notes ? el('p', { className: 'quote', text: '“' + n.notes + '”' }) : null,
      ]),
    ]);
  }
  function storyNotes(notes, title) {
    if (!notes.length) return null;
    return el('div', { className: 'st-notes' }, [title ? el('h4', { text: title }) : null, el('ul', { className: 'tnotes' }, notes.map(storyNote))]);
  }
  function storyTable(cls, head, rows) {
    if (!rows.length) return null;
    return el('div', { className: 'tablebox' }, [el('div', { className: 'table-wrap' }, [el('table', { className: 'table ' + cls }, [
      el('thead', {}, [el('tr', {}, head.map(function (h) { return el('th', { className: h.n ? 'n' : '', scope: 'col', text: h.h }); }))]),
      el('tbody', {}, rows.map(function (r) {
        return el('tr', {}, head.map(function (h, i) {
          var v = h.f(r), td = el(i === 0 ? 'th' : 'td', { className: [h.n ? 'n' : '', h.w ? 'w' : ''].filter(Boolean).join(' '), scope: i === 0 ? 'row' : null, 'data-label': h.h });
          if (v instanceof Node) td.appendChild(v); else if (v == null || v === '') td.appendChild(dash()); else td.textContent = String(v);
          return td;
        }));
      })),
    ])])]);
  }
  function stat(label, value, unit, note, tip) {
    var blank = value == null || value === '';
    return el('li', {}, [
      el('span', { className: 'stat-l' }, [label, tip || null]), // tip (app 1.42.0): an (i) beside the label
      el('span', { className: 'stat-v' + (blank ? ' none' : '') }, blank ? ['–'] : [String(value), unit ? el('small', { text: unit }) : null]),
      note ? el('span', { className: 'stat-n', text: note }) : null,
    ]);
  }
  /** One place where the work happens (app 1.19.1): a bounded band with its name, what happens there and when. */
  function place(id, title, dot, sub, when, kids) {
    return el('section', { className: 'st-place', id: id, 'aria-labelledby': id + '-h' }, [
      el('header', { className: 'st-place-head' }, [
        el('h2', { id: id + '-h' }, [el('i', { className: 'st-dot ' + dot, 'aria-hidden': 'true' }), title]),
        el('span', { className: 'st-place-sub', text: sub }),
        when ? el('span', { className: 'st-when', text: when }) : null,
      ]),
      el('div', { className: 'st-place-body' }, kids),
    ]);
  }
  function section(id, title, when, kids) {
    return el('section', { className: 'st-sec', id: id, 'aria-labelledby': id + '-h' }, [
      el('div', { className: 'st-sec-head' }, [el('h3', { id: id + '-h', text: title }), when ? el('span', { className: 'st-when', text: when }) : null]),
    ].concat(kids));
  }
  function item(id, title, kids) { return el('article', { className: 'st-item', id: id }, [el('h4', { text: title })].concat(kids)); }

  /**
   * The columns of the story: one per ferment, largest share of the nibs first, each with its own roasts and its packages in this
   * batch. Every table of the story uses these same columns, so one ferment reads straight down the page: how its package arrived,
   * its roast, its drying, its fermentation, its farms.
   */
  function columnsOf(s) {
    return s.ferments.map(function (f) {
      return { f: f, roasts: s.roasts.filter(function (r) { return f.roasts.indexOf(r.id) >= 0; }), packs: s.packages.filter(function (p) { return p.ferments.indexOf(f.id) >= 0; }) }; // P2-A: a mixed roast and its packages are under each of its ferments
    });
  }
  /** The width one column's chart is shown at, so its text stays near 12px: the whole table on a phone, one column of it on a laptop. */
  function colChartW(n) {
    var vw = document.documentElement.clientWidth || 640, w = Math.min(vw, 1120) - 32;
    if (vw >= 1024) w -= 208; // the "jump to" list beside the story
    w -= vw > 640 ? 34 : 2; // the band's border and padding
    if (vw <= 640) return Math.round(Math.max(200, Math.min(560, w - 100 - 18)));
    if (n === 1) return Math.round(Math.max(200, Math.min(520, Math.min(w, vw >= 900 ? 736 : 640) - (vw >= 760 ? 176 : 120) - 24))); // one ferment: its chart has the line to itself
    w = Math.min(w, n === 2 ? 880 : w);
    return Math.round(Math.max(120, Math.min(520, (w - (vw >= 760 ? 176 : 120)) / n - 24)));
  }
  /**
   * A table with one column per ferment. lines: {grp: 'heading'} starts a group; {key, label, of: 'ferment' | 'roast' | 'pack', f}
   * is one line (f gives text or a node for one ferment, roast or package; a ferment with two roasts shows both, one under the
   * other); {chart: true, label, legend, f} is a line of small charts. A line with nothing in any column is left out, and so is a
   * group with no lines. marks: the figures "What stands out" names, by line, kind and ID.
   */
  function matrix(id, caption, cols, head, lines, marks) {
    var blank = function (v) { return v == null || v === ''; };
    var cells = lines.map(function (l) {
      if (l.grp) return null;
      return cols.map(function (c) {
        if (l.chart) return [{ v: l.f(c.f) }];
        var list = l.of === 'roast' ? c.roasts : l.of === 'pack' ? c.packs : [c.f];
        return list.map(function (x) { return { v: l.f(x, c), id: x.id }; }).filter(function (x) { return !blank(x.v); });
      });
    });
    var keep = lines.map(function (l, i) { return l.grp ? null : cells[i].some(function (c) { return c.length; }); });
    lines.forEach(function (l, i) { if (!l.grp) return; var any = false; for (var j = i + 1; j < lines.length && !lines[j].grp; j++) any = any || keep[j]; keep[i] = any; });
    var n = cols.length;
    var body = lines.map(function (l, i) {
      if (!keep[i]) return null;
      if (l.grp) return el('tr', { className: 'st-grp' }, [el('th', { colSpan: n + 1, scope: 'colgroup', text: l.grp })]);
      return el('tr', { className: l.chart ? 'st-chartrow' : (l.wrap ? 'st-wraprow' : ''), id: l.key ? 'row-' + l.key : null }, [
        el('th', { scope: 'row' }, [el('span', { text: l.label }), l.legend || null]),
      ].concat(l.chart ? [chartCell(cols, cells[i])] : cols.map(function (c, k) {
        var td = el('td', {});
        if (!cells[i][k].length) { td.appendChild(dash()); return td; }
        cells[i][k].forEach(function (x) {
          var m = marks && l.key && !l.chart ? marks[l.key + '|' + (l.of || 'ferment') + '|' + x.id] : null;
          var v = el('span', { className: 'st-v' + (m ? ' st-mark' : '') });
          if (x.v instanceof Node) v.appendChild(x.v); else v.textContent = String(x.v);
          if (m) v.appendChild(el('span', { className: 'st-arrow', title: m.hi ? 'Highest in this batch' : 'Lowest in this batch' }, [el('span', { 'aria-hidden': 'true', text: m.hi ? ' ▲' : ' ▼' }), el('span', { className: 'sr-only', text: m.hi ? ' (highest in this batch)' : ' (lowest in this batch)' })]));
          td.appendChild(v);
        });
        return td;
      })));
    });
    // a line of charts is one cell across every column, laid out as the columns are; on a phone the charts go one under the other, each named
    function chartCell(cols, list) {
      var box = el('div', { className: 'st-charts' }, cols.map(function (c, k) {
        var d = el('div', { 'data-label': 'Ferment ' + c.f.id }), v = list[k].length ? list[k][0].v : '';
        if (v instanceof Node) d.appendChild(v); else d.appendChild(dash());
        return d;
      }));
      box.style.setProperty('--n', String(cols.length));
      return el('td', { colSpan: cols.length, className: 'st-chartcell' }, [box]);
    }
    return el('div', { className: 'tablebox st-mxbox st-n' + Math.min(n, 4), id: id }, [el('div', { className: 'table-wrap' }, [el('table', { className: 'table st-mx' }, [
      el('caption', { className: 'sr-only', text: caption }),
      el('colgroup', {}, [el('col', { className: 'st-c0' })].concat(cols.map(function () { return el('col'); }))),
      el('thead', {}, [el('tr', {}, [el('th', { scope: 'col' }, [el('span', { className: 'sr-only', text: 'What' })])].concat(cols.map(function (c) { return el('th', { scope: 'col' }, head(c)); })))]),
      el('tbody', {}, body),
    ])])]);
  }
  /** The heading of one column: the ferment (a link to its own column at the farm, or the anchor itself there), then one more line. */
  function colHead(c, here, sub) {
    var name = here ? el('strong', { id: anchor('ferment', c.f.id), className: 'st-anchor', text: 'Ferment ' + c.f.id }) : el('a', { href: '#' + anchor('ferment', c.f.id) }, [el('strong', { text: 'Ferment ' + c.f.id })]);
    return [name].concat(sub.filter(Boolean).map(function (x) { return x instanceof Node ? x : el('small', { text: x }); }));
  }

  function productSection(s) {
    var b = s.batch, r = P.role(), may = r && r !== 'viewer';
    var flags = s.flags.map(function (f) {
      if (f.kind === 'arrival') return el('li', {}, [el('span', { className: 'badge warn', text: 'Arrival' }), el('a', { href: '#arrival', text: 'Package ' + f.ref + ' arrived with ' + f.problems.join(', ').toLowerCase() + ' not OK' })]);
      var where = f.where === 'Batch' ? 'this batch' : f.where.toLowerCase() + ' ' + f.ref;
      // where the note is shown: the batch's own notes, the ferment's notes, or the roast's (a package's note sits with its roast; with no roast known, its line under Arrival)
      var roastOf = f.where === 'Roast' ? f.ref : f.where === 'Package' ? (s.packages.filter(function (p) { return p.id === f.ref; })[0] || {}).roast || '' : '';
      var to = f.where === 'Batch' ? '#tasting' : f.where === 'Ferment' ? '#' + anchor('notes-ferment', f.ref) : roastOf ? '#' + anchor('notes-roast', roastOf) : '#arrival';
      return el('li', {}, [el('span', { className: 'badge bad', text: 'Something off' }), el('a', { href: to, text: 'A tasting note about ' + where + (f.date ? ', ' + P.long(f.date) : '') })]);
    });
    return section('product', 'The product', b.finished ? 'Finished ' + P.long(b.finish_date) : 'Not finished yet', [
      facts([['Made for', b.destination], ['Recipe', b.recipe], ['Bars or pieces', b.output_units], ['What came out', lbsOf(b.output_lbs)]]),
      flags.length ? el('div', { className: 'st-flagbox', id: 'flags' }, [el('h4', { text: 'Worth a look' }), el('ul', { className: 'st-flags' }, flags)]) : null,
      el('div', { className: 'st-notes', id: 'tasting' }, [
        el('h4', { text: 'Tasting notes about this batch' }),
        s.notes.length ? el('ul', { className: 'tnotes' }, s.notes.map(storyNote)) : el('p', { className: 'sub', text: 'No tasting notes about this batch yet.' }),
        may ? el('a', { className: 'btn btn-secondary btn-sm no-print', id: 'add-tasting', href: 'index.html#/form/tasting_note?kind=Batch&batch=' + encodeURIComponent(s.id), text: 'Add a tasting note' }) : null,
      ]),
    ]);
  }
  function makingSection(s) {
    var b = s.batch, hrs = function (v) { return v == null ? '' : v + ' h'; }, deg = function (v) { return v == null ? '' : v + ' ' + b.temp_unit; };
    var rows = [['Started', P.long(b.start_date)], ['Finished', P.long(b.finish_date)], ['Nibs in', lbsOf(b.nib_lbs)]].concat(b.shell_lbs ? [['Shells in', lbsOf(b.shell_lbs)]] : []);
    if (b.chocolate) rows = rows.concat([['Sugar', lbsOf(b.sugar)], ['Cocoa butter added', lbsOf(b.butter)], ['Nibs : sugar', b.ratio], ['Target fineness', b.target_micron != null ? marked(b.target_micron + ' microns', 'micron', b.target_micron) : ''],
      ['Time to reach the target', hrs(b.hours_to_target)], ['Fineness reached', b.final_micron != null ? marked(b.final_micron + ' microns', 'micron', b.final_micron) : ''],
      ['Conching time', marked(hrs(b.conche_hours), 'conche_hours', b.conche_hours)], ['Conching temperature', marked(deg(b.conche_temp), 'conche_temp', b.conche_temp)]]);
    else rows.push(['Grinder or press temperature', deg(b.process_temp)]);
    rows = rows.concat([['Anything else added', b.other ? b.other + (b.other_lbs != null ? ' · ' + f1(b.other_lbs) + ' lbs' : '') : ''],
      ['What came out', lbsOf(b.output_lbs)], ['Output as a share of what went in', b.out_pct != null ? b.out_pct + '%' : '']]);
    return section('making', b.chocolate ? 'Chocolate making' : 'Making', span(b.start_date, b.finish_date), [
      facts(rows),
      b.notes ? el('p', { className: 'quote', text: '“' + b.notes + '”' }) : null,
      b.finish_notes ? el('p', { className: 'quote', text: '“' + b.finish_notes + '”' }) : null,
      b.finished ? null : el('p', { className: 'sub', text: 'Not finished yet.' }),
    ]);
  }
  var packLink = function (p) { return el('a', { href: 'batch.html?p=' + encodeURIComponent(p.id), text: p.id }); };
  var changeOf = function (p) { return p.change_lbs == null ? '' : (p.change_lbs > 0 ? '+' : '') + f1(p.change_lbs) + ' lbs' + (p.change_pct != null ? ' (' + (p.change_pct > 0 ? '+' : '') + p.change_pct + '%)' : ''); };
  var checkedIn = function (p) { return p.arrival ? P.long(p.arrival.date) || 'Yes' : el('span', { className: 'st-miss', text: p.found ? 'Not checked in' : 'Not in the records' }); };
  function arrivalWords(p) {
    if (!p.arrival) return '';
    var a = p.arrival, w = [['Smell', a.smell], ['Taste', a.taste], ['Look', a.look]].filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ' ' + x[1]; }).join(' · ');
    return w ? el('span', {}, [a.problems.length ? el('span', { className: 'badge warn', text: 'Not OK' }) : null, ' ' + w]) : '';
  }
  function arrivalSection(s, cols) {
    var inCol = function (p) { return cols.some(function (c) { return c.packs.indexOf(p) >= 0; }); };
    var others = s.packages.filter(function (p) { return !inCol(p); }).concat(s.shell_packages);
    var all = s.packages.concat(s.shell_packages), dates = all.map(function (p) { return p.arrival ? p.arrival.date : ''; }).filter(Boolean).sort();
    return section('arrival', 'Arrival', span(dates[0], dates[dates.length - 1]), [
      cols.length ? matrix('mx-arrival', 'How each ferment\'s package arrived', cols, function (c) { return colHead(c, false, [c.f.pct != null ? c.f.pct + '% of the nibs' : '']); }, [
        { label: 'Package', of: 'pack', f: packLink },
        { label: 'Used in this batch', of: 'pack', f: function (p) { return lbsOf(p.used_lbs) + (p.emptied ? ' · emptied' : ''); } },
        { label: 'Checked in', of: 'pack', f: checkedIn },
        { label: 'Packed', of: 'pack', f: function (p) { return lbsOf(p.lbs); } },
        { label: 'Arrived', of: 'pack', f: function (p) { return p.arrival ? lbsOf(p.arrival.lbs) : ''; } },
        { label: 'Change', of: 'pack', f: changeOf },
        { label: 'Smell, taste, look', of: 'pack', wrap: 1, f: arrivalWords },
        { label: 'Notes', of: 'pack', wrap: 1, f: function (p) { return p.arrival ? p.arrival.notes : ''; } },
        { key: 'score', label: 'Tasted before making', f: function (f) { return f.score && f.score.avg != null ? P.fmt(f.score.avg, 1) + ' / 10' : ''; } },
      ]) : null,
      cols.some(function (c) { return c.f.score && c.f.score.avg != null; }) ? el('p', { className: 'sub st-cap', text: '"Tasted before making" is the average of the notes about the ferment, its roast and its packages in this batch.' }) : null,
      others.length ? el('h4', { text: cols.length ? (others.every(function (p) { return p.shells; }) ? 'Shells' : 'Other packages') : 'Packages' }) : null,
      storyTable('st-stack', [
        { h: 'Package', f: function (p) { return el('span', {}, [packLink(p), p.shells ? ' (shells)' : '']); } },
        { h: 'Used here', n: 1, f: function (p) { return lbsOf(p.used_lbs) + (p.emptied ? ' · emptied' : ''); } },
        { h: 'Checked in', f: checkedIn },
        { h: 'Packed', n: 1, f: function (p) { return lbsOf(p.lbs); } },
        { h: 'Arrived', n: 1, f: function (p) { return p.arrival ? lbsOf(p.arrival.lbs) : ''; } },
        { h: 'Change', n: 1, f: changeOf },
        { h: 'Smell, taste, look', w: 1, f: arrivalWords },
        { h: 'Notes', w: 1, f: function (p) { return p.arrival ? p.arrival.notes : ''; } },
      ], others),
      !all.length ? el('p', { className: 'sub', text: 'No packages recorded for this batch.' }) : null,
      s.shell_packages.length ? el('p', { className: 'sub st-cap', text: 'Shells went into this batch too. They are not nibs, so they are left out of the shares, roasts and ferments.' }) : null,
    ]);
  }
  function roastingSection(s, cols, marks) {
    var mins = function (v) { return v == null ? '' : v + ' min'; }, deg = function (v) { return v == null ? '' : v + ' °C'; };
    var dates = s.roasts.map(function (r) { return r.date || ''; }).filter(Boolean).sort();
    var notes = s.roasts.map(function (r) {
      var packs = s.packages.filter(function (p) { return p.roast === r.id; });
      var kids = [r.notes_text ? el('p', { className: 'quote', text: '“' + r.notes_text + '”' }) : null, r.winnow_notes ? el('p', { className: 'quote', text: 'Winnowing: “' + r.winnow_notes + '”' }) : null,
        storyNotes(r.notes, 'Tasting notes about this roast')].concat(packs.map(function (p) { return storyNotes(p.notes, 'Tasting notes about package ' + p.id); })).filter(Boolean);
      return kids.length ? item(anchor('notes-roast', r.id), 'Roast ' + r.id, kids) : null;
    }).filter(Boolean);
    var named = Object.create(null); // P2-A: a mixed roast heads each of its ferments' columns; its anchor (#roast-<id>) is on the first one only
    var head = function (c) {
      return colHead(c, false, c.roasts.map(function (r) {
        var first = !named[r.id]; named[r.id] = true;
        return el('small', first ? { id: anchor('roast', r.id), className: 'st-anchor' } : { className: 'st-anchor' }, ['Roast ' + r.id, r.mixed ? ' (mixed)' : null, r.found ? null : el('span', { className: 'st-miss', text: ' · not in the records on this device' })]);
      }));
    };
    return section('roasting', 'Roasting, winnowing and packing', span(dates[0], dates[dates.length - 1]), s.roasts.length ? [
      matrix('mx-roast', 'Each ferment\'s roast, winnowing and packing', cols, head, [
        { grp: 'Roasting' },
        { label: 'Roasted', of: 'roast', f: function (r) { return P.long(r.date); } },
        { label: 'Beans in', of: 'roast', f: function (r) { return lbsOf(r.beans_in); } },
        { label: 'Start temperature', of: 'roast', f: function (r) { return deg(r.start_temp); } },
        { key: 'roast_max', label: 'Max temperature', of: 'roast', f: function (r) { return marked(deg(r.max_temp), 'roast_max_temp', r.max_temp); } },
        { label: 'Time to start temperature', of: 'roast', f: function (r) { return mins(r.mins_to_start); } },
        { key: 'mins_to_max', label: 'Time to max temperature', of: 'roast', f: function (r) { return mins(r.mins_to_max); } },
        { label: 'Cooling', of: 'roast', f: function (r) { return mins(r.cooling_min); } },
        { label: 'Roaster', of: 'roast', f: function (r) { return r.roaster; } },
        { label: 'Roast plan', of: 'roast', f: function (r) { return r.plan; } },
        { label: 'Roaster loads', of: 'roast', f: function (r) { return r.loads; } },
        { label: 'Roaster log', of: 'roast', wrap: 1, f: function (r) { return r.log_ref; } },
        { grp: 'Winnowing' },
        { label: 'Winnowed', of: 'roast', f: function (r) { return r.winnowed ? P.long(r.winnow_date) || 'Yes' : r.found ? el('span', { className: 'st-miss', text: 'Not winnowed yet' }) : ''; } },
        { label: 'Nibs', of: 'roast', f: function (r) { return lbsOf(r.nib_lbs); } },
        { label: 'Shells', of: 'roast', f: function (r) { return lbsOf(r.shell_lbs); } },
        { key: 'nib_yield', label: 'Nib yield', of: 'roast', f: function (r) { return r.nib_yield != null ? r.nib_yield + '%' : ''; } },
        { label: 'Lost in roasting and winnowing', of: 'roast', f: function (r) { return r.loss_lbs != null ? f1(r.loss_lbs) + ' lbs · ' + r.loss_pct + '%' : ''; } },
        { grp: 'Packing and shipping' },
        { label: 'Package', of: 'pack', f: packLink },
        { label: 'Type', of: 'pack', f: function (p) { return p.type; } },
        { label: 'Packed', of: 'pack', f: function (p) { return P.long(p.pack_date); } },
        { label: 'Weight', of: 'pack', f: function (p) { return lbsOf(p.lbs); } },
        { label: 'Shipped', of: 'pack', f: function (p) { return p.shipment ? el('span', {}, [(P.long(p.ship_date) || 'Yes') + ' · ', palletInline(p.shipment, p.id)]) : P.long(p.ship_date); } },
      ], marks),
    ].concat(notes) : [el('p', { className: 'sub', text: 'No roast is recorded behind this batch.' })]);
  }
  function fermentsSection(s, cols, marks) {
    var fs = s.ferments, n = fs.length, w = colChartW(n), size = { w: w, h: w < 200 ? 132 : w < 320 ? 150 : 180, small: true };
    var loads = fs.map(function (f) { return f.load_date || ''; }).filter(Boolean).sort(), ends = fs.map(function (f) { return f.bagged_date || f.inside_dry || f.unload_date || ''; }).filter(Boolean).sort();
    // the same scales in every column, so the lines can be compared by eye
    var days = function (list) { return M.dayAxis(list); }; // one axis for every column: from the first day any of them has a reading
    var tDays = days([].concat.apply([], fs.map(function (f) { return (f.checks || []).filter(function (c) { return c.centre != null || c.top != null; }).map(function (c) { return c.day; }); })));
    var curves = fs.map(function (f) { return f.curve; }).filter(function (c) { return c && c.has; });
    var mDays = days([].concat.apply([], curves.map(function (c) { return c.points.map(function (q) { return q.day; }); })));
    var mTop = Math.max.apply(null, [0].concat.apply([0], curves.map(function (c) { return c.points.map(function (q) { return q.moisture; }).concat([c.target]); })));
    var target = (fs.filter(function (f) { return f.curve; })[0] || { curve: {} }).curve.target;
    var key = function (kids) { return el('small', { className: 'st-key' }, kids); };
    // app 1.39.0: the usual curves are named in the legend only when one of the columns draws one
    var tUsual = fs.some(function (f) { return f.found && usualCurve(story.tabs, 'temp', f.id).length > 1; }), mUsual = fs.some(function (f) { return f.found && f.has_drying && usualCurve(story.tabs, 'moist', f.id).length > 1; });
    var notes = fs.map(function (f) {
      var kids = [f.notes_text ? el('p', { className: 'quote', text: '“' + f.notes_text + '”' }) : null, storyNotes(f.notes, 'Tasting notes about ferment ' + f.id)].filter(Boolean);
      return kids.length ? item(anchor('notes-ferment', f.id), 'Ferment ' + f.id, kids) : null;
    }).filter(Boolean);
    var head = function (c) {
      var f = c.f;
      return colHead(c, true, [[f.pct != null ? f.pct + '% of the nibs' : '', lbsOf(f.lbs)].filter(Boolean).join(' · '), f.found ? null : el('small', { className: 'st-miss', text: 'Not in the records on this device' })]);
    };
    return section('ferments', 'Fermentation and drying', span(loads[0], ends[ends.length - 1]), fs.length ? [
      matrix('compare', 'Each ferment\'s fermentation, drying and farms', cols, head, [
        { grp: 'Fermentation' },
        { label: 'Loaded', f: function (f) { return P.long(f.load_date); } },
        { label: 'Unloaded', f: function (f) { return P.long(f.unload_date); } },
        { key: 'ferment_days', label: 'Days fermenting', f: function (f) { return marked(f.ferment_days, 'ferment_days', f.ferment_days); } },
        { label: 'Box moves', wrap: 1, f: function (f) { return !f.found ? '' : f.moves.length ? plural(f.moves.length, 'move') + ' (' + f.moves.map(function (m) { return m.day != null ? 'day ' + m.day : P.short(m.date); }).join(', ') + ')' : (f.has_checks ? 'None logged' : ''); } },
        { key: 'peak_centre', label: 'Peak centre', f: function (f) { return f.peak_centre != null ? marked(degC(f.peak_centre) + (f.peak_day != null ? ' on day ' + f.peak_day : ''), 'peak_centre', f.peak_centre) : ''; } },
        { label: 'Wet beans', f: function (f) { return f.wet != null ? P.fmt(f.wet) + ' lbs' : ''; } },
        { label: 'Station', f: function (f) { return f.station; } },
        { label: 'Box', f: function (f) { return f.box_type; } },
        { label: 'Plan', wrap: 1, f: function (f) { return f.plan; } },
        { chart: true, label: 'Temperatures', legend: key([el('span', { className: 'key centre', text: 'Centre' }), el('span', { className: 'key top', text: 'Top' }), ' °C by day since loading'].concat(tempLegend(tempLayers(null), tUsual))),
          f: function (f) { return !f.found ? '' : tempChart(f.checks, { w: size.w, h: size.h, small: true, days: tDays, label: 'Ferment ' + f.id + ': temperatures by day since loading', usual: usualCurve(story.tabs, 'temp', f.id) }) || el('span', { className: 'st-miss', text: f.has_checks ? 'No temperatures were recorded at the checks.' : 'No fermentation checks are recorded for this ferment.' }); } },
        { grp: 'Drying' },
        { key: 'drying_days', label: 'Days drying', f: function (f) { return f.drying_days; } },
        { label: 'Where', wrap: 1, f: function (f) { return f.found ? f.places.join(', ') : ''; } },
        { key: 'final_moisture', label: 'Final moisture', f: function (f) { return f.final_moisture != null ? marked(f.final_moisture + '%', 'final_moisture', f.final_moisture) : ''; } },
        { label: 'Reached ' + (target != null ? target + '%' : 'the target'), f: function (f) { return f.days_to_target != null ? 'Day ' + f.days_to_target : ''; } },
        { label: 'Bagged', f: function (f) { return P.long(f.bagged_date); } },
        { label: 'Dry beans', f: function (f) { return f.dry != null ? P.fmt(f.dry) + ' lbs' : ''; } },
        { label: 'Wet to dry', f: function (f) { return f.yield != null ? f.yield + '%' : ''; } },
        { chart: true, label: 'Moisture', legend: key([el('span', { className: 'key moist', text: 'Moisture' }), ' % by day of drying. The ringed point is the final moisture; the dashed line is the target.'].concat(mUsual ? [' ', swatch('usual', 'Usual for past ferments')] : [])),
          f: function (f) {
            if (!f.found) return '';
            if (!f.has_drying) return el('span', { className: 'st-miss', text: 'No drying entries are recorded for this ferment.' });
            return moistureChart(f.curve, { w: size.w, h: size.h, small: true, days: mDays, top: mTop, label: 'Ferment ' + f.id + ': moisture by day of drying', usual: usualCurve(story.tabs, 'moist', f.id) }) || el('span', { className: 'sub', text: 'No moisture readings were taken while it dried.' });
          } },
        { grp: 'The farms' },
        { label: 'Beans from', wrap: 1, f: function (f) { return f.found && f.farms.length ? el('span', { className: 'st-lines' }, f.farms.map(function (x) { return el('span', { text: x.farm + (x.pct != null ? ' ' + Math.round(x.pct) + '%' : '') }); })) : ''; } },
        { label: 'Every entry', wrap: 1, f: function (f) { return /^\d+\.\d+$/.test(f.id) && f.found ? el('a', { className: 'st-more no-print', href: 'batch.html?f=' + encodeURIComponent(f.id), text: 'Open ' + f.id }) : ''; } },
      ], marks),
    ].concat(notes) : [el('p', { className: 'sub', text: 'No ferment is recorded behind this batch.' })]);
  }
  function farmsSection(s) {
    return section('farms', 'Where the beans came from', '', [
      s.farms.length ? el('ul', { className: 'st-farms' }, s.farms.map(function (x) {
        var bar = el('i'); bar.style.width = Math.max(1, Math.min(100, x.pct)) + '%';
        return el('li', {}, [
          el('span', { className: 'f-name' + (x.unknown ? ' st-miss' : ''), text: x.unknown ? 'Not known' : x.farm }),
          el('span', { className: 'f-n', text: x.pct + '% · ' + f1(x.lbs) + ' lbs' }),
          el('span', { className: 'f-bar', 'aria-hidden': 'true' }, [bar]),
          el('span', { className: 'f-via', text: x.unknown ? 'No deliveries are recorded for these nibs.' : 'Through ' + (x.ferments.length === 1 ? 'ferment ' : 'ferments ') + x.ferments.join(', ') }),
        ]);
      })) : el('p', { className: 'sub', text: 'No farms recorded for these packages.' }),
      s.farms.length ? el('p', { className: 'sub st-cap', text: 'Each farm\'s share of the ' + f1(s.nib_lbs) + ' lbs of nibs in this batch: its share of the wet beans in each ferment, times that ferment\'s share of the nibs.' }) : null,
    ]);
  }
  /** "What stands out": the comparisons model.js works out, each linking to the line of the page it is about. Nothing when there is nothing to compare. */
  function standoutSection(list) {
    if (!list.length) return null;
    return el('section', { className: 'st-standout', id: 'standout', 'aria-labelledby': 'standout-h' }, [
      el('h2', { id: 'standout-h', text: 'What stands out' }),
      el('ul', {}, list.map(function (x) { return el('li', {}, [el('a', { href: '#row-' + x.row, text: x.text })]); })),
      el('p', { className: 'sub st-cap' }, ['Differences between this batch\'s ferments and roasts. The figures named here are marked ', el('span', { className: 'st-arrow', 'aria-hidden': 'true', text: '▲' }), ' highest or ', el('span', { className: 'st-arrow', 'aria-hidden': 'true', text: '▼' }), ' lowest below.']),
    ]);
  }

  /** batch.html?c=W26-001: the whole story of one batch. */
  var story = { tabs: null }; // the tabs the story is drawn from (the usual curves)
  function renderBatch(data, stale) {
    bandLow = data.target_moisture_low; palletTabs = data.tabs || null; noteTabs = data.tabs || null; story.tabs = data.tabs || {}; setPage(data);
    var s = M ? M.batchStory(data.tabs || {}, cid, { target: data.target_moisture }) : null;
    var banner = stale ? el('p', { className: 'notice warn', text: 'No connection: showing the copy saved on this device, from ' + new Date(data.at).toLocaleString() + '.' }) : null;
    if (!s) { show([banner, el('h1', { text: 'Batch ' + cid }), el('p', { className: 'notice warn', text: 'This batch is not in the records' + (stale ? ' saved on this phone' : '') + '. If it was started just now, connect to the internet and scan again.' })]); return; }
    var b = s.batch, C = window.CH_CONFIG || {};
    var insights = M.storyInsights(s), marks = Object.create(null), trace = traceCard(data, 'batch', cid);
    insights.forEach(function (x) { x.marks.forEach(function (k) { marks[x.row + '|' + k.kind + '|' + k.id] = k; }); });
    function draw() {
      var order = storyOrder(), farmFirst = order === 'farm', cols = columnsOf(s);
      var turn = function (a) { return farmFirst ? a.slice().reverse() : a; };
      var roastDates = s.roasts.map(function (r) { return r.date || ''; }).concat(s.packages.map(function (p) { return p.ship_date || p.pack_date || ''; })).filter(Boolean).sort();
      var farmDates = s.ferments.map(function (f) { return f.load_date || ''; }).concat(s.ferments.map(function (f) { return f.bagged_date || f.inside_dry || f.unload_date || ''; })).filter(Boolean).sort();
      var makeDates = s.packages.concat(s.shell_packages).map(function (p) { return p.arrival ? p.arrival.date : ''; }).concat([b.start_date, b.finish_date]).filter(Boolean).sort();
      // the three places, each with the parts of the story that happen there
      var places = turn([
        { id: 'place-maker', name: 'Chocolate maker', dot: 's-making', sub: ['Arrival, making and tasting', C.shipTo ? 'in ' + C.shipTo : ''].filter(Boolean).join(' '), when: span(makeDates[0], makeDates[makeDates.length - 1]),
          parts: [['product', 'The product'], ['making', b.chocolate ? 'Chocolate making' : 'Making'], ['arrival', 'Arrival']],
          kids: function () { return turn([el('div', { className: 'st-pair' }, turn([productSection(s), makingSection(s)])), arrivalSection(s, cols)]); } },
        { id: 'place-factory', name: 'Factory', dot: 's-roast', sub: 'Roasting, winnowing, packing and shipping', when: span(roastDates[0], roastDates[roastDates.length - 1]),
          parts: [['roasting', 'Roasting']],
          kids: function () { return [roastingSection(s, cols, marks)]; } },
        { id: 'place-farm', name: 'Farm and fermentary', dot: 's-ferm', sub: 'Drying, fermentation and the farms', when: span(farmDates[0], farmDates[farmDates.length - 1]),
          parts: [['ferments', 'Fermentation and drying'], ['farms', 'Farms']],
          kids: function () { return turn([fermentsSection(s, cols, marks), farmsSection(s)]); } },
      ]);
      var pick = function (k, word) {
        return el('button', { type: 'button', className: 'btn btn-secondary btn-sm', 'aria-pressed': order === k ? 'true' : 'false', 'data-order': k, text: word,
          onclick: function () { if (storyOrder() === k) return; P.save('ch.story.order', k); draw(); var again = document.querySelector('.st-order [data-order="' + k + '"]'); if (again) again.focus(); } });
      };
      var made = b.output_units != null ? [P.fmt(b.output_units), 'bars or pieces', b.output_lbs != null ? f1(b.output_lbs) + ' lbs' : ''] : [b.output_lbs != null ? f1(b.output_lbs) : '', 'lbs', b.finished ? '' : 'Not finished yet'];
      var jump = (insights.length ? [el('li', {}, [el('a', { href: '#standout', text: 'What stands out' })])] : []).concat(places.map(function (p) {
        return el('li', {}, [el('a', { href: '#' + p.id, text: p.name }), el('ul', {}, turn(p.parts).map(function (x) { return el('li', {}, [el('a', { href: '#' + x[0], text: x[1] })]); }))]);
      }));
      show([banner,
        el('p', { className: 'st-printhead' }, [el('span', { 'data-brand': 'company' }), ' · batch story · printed ' + P.long(P.today())]),
        el('div', { className: 'head' }, [
          el('div', {}, [el('p', { className: 'eyebrow', text: (b.destination || 'Batch') + ' · full story' }), el('h1', { text: 'Batch ' + s.id }),
            el('p', { className: 'st-lede', text: [b.recipe, b.finished ? 'Finished ' + P.long(b.finish_date) : b.start_date ? 'Started ' + P.long(b.start_date) : ''].filter(Boolean).join(' · ') })]),
          el('span', { className: 'badge ' + (b.finished ? 'ok' : 'info'), text: b.finished ? 'Finished' : 'In progress' }),
        ]),
        trace, // app 1.39.0: drawn once, kept when the order of the story is turned round
        el('ul', { className: 'statstrip st-glance', id: 'glance' }, [
          stat('Tasting score', s.score.avg != null ? P.fmt(s.score.avg, 1) : '', '/ 10', s.score.notes ? plural(s.score.notes, 'note') + (s.score.off ? ' · ' + s.score.off + ' with something off' : '') : 'No tasting notes yet'),
          b.chocolate ? stat('Nibs : sugar', b.ratio, '', lbsOf(b.nib_lbs) + ' of nibs') : stat('Nibs in', b.nib_lbs ? f1(b.nib_lbs) : '', 'lbs', b.shell_lbs ? f1(b.shell_lbs) + ' lbs of shells' : ''),
          stat('Made', made[0], made[1], made[2]),
          stat('From', s.ferments.length ? String(s.ferments.length) : '', s.ferments.length === 1 ? 'ferment' : 'ferments', ''), // app 1.39.0: the count of farms, roasts and packages is the Trace card's
        ]),
        el('div', { className: 'st-body' }, [
          el('nav', { className: 'st-jump no-print', 'aria-label': 'Jump to' }, [
            el('p', { className: 'st-jump-l', id: 'jump-l', text: 'Jump to' }),
            el('ul', { 'aria-labelledby': 'jump-l' }, jump),
            el('div', { className: 'st-tools' }, [
              el('div', { className: 'st-order', role: 'group', 'aria-label': 'Which end the story starts from' }, [pick('bar', 'Bar first'), pick('farm', 'Farm first')]),
              el('button', { type: 'button', className: 'btn btn-secondary btn-sm', id: 'story-print', text: 'Print', onclick: function () { window.print(); } }),
            ]),
          ]),
          el('div', { className: 'st-flow', id: 'story', 'data-order': order }, [standoutSection(insights)].concat(places.map(function (p) { return place(p.id, p.name, p.dot, p.sub, p.when, p.kids()); }))),
        ]),
      ]);
      if (C.applyBrand) C.applyBrand($('main'));
    }
    $('main').classList.add('story');
    draw();
    document.title = 'Batch ' + s.id + ' · ' + (C.company || 'Cocoahead');
  }

  function bodyCards(b, data) { return fermentNodes(b, data || { at: '' }, false).slice(2); }
  function render(data, stale) {
    bandLow = data.target_moisture_low; noteTabs = data.tabs || null; setPage(data);
    var b = P.batch(data, id);
    if (!b) {
      show([el('h1', { text: 'Ferment ' + id }), el('p', { className: 'notice warn', text: 'This ferment is not in the records' + (stale ? ' saved on this phone' : '') + '. Check the label, or open the dashboard.' })]);
      return;
    }
    var nodes = fermentNodes(b, data, stale);
    // NEXT-UX 1.9: title and status, Trace, At a glance, readings and charts, then tasting notes. The Trace card took the place of
    // "What it was made into": the batches are in it, with the rest of the chain both ways.
    nodes.splice(2, 0, traceCard(data, 'ferment', b.id));
    nodes.push(tastingCard(data, 'Ferment', b.id));
    // app 1.42.0 (TRACE-2 2): this is the one ferment page. For an admin (the read says so): Print labels by the title, and the photos last
    if (freshAdmin) {
      nodes[1].appendChild(el('div', { className: 'rec-actions no-print' }, [el('a', { className: 'btn btn-secondary btn-sm', id: 'labels-link', href: 'labels.html?f=' + encodeURIComponent(b.id), text: 'Print labels' })]));
      nodes.push(photosCard(b.id));
    }
    show(nodes);
    document.title = 'Ferment ' + b.id + ' · ' + ((window.CH_CONFIG || {}).company || 'Cocoahead');
  }

  /**
   * P4-A, on this page since app 1.42.0: a ferment's photos for an admin while photos are switched on (CH_CONFIG.photos). Read from
   * the server, which checks the reader is an admin; drawn once per ferment, so the fresh read does not fetch them again.
   */
  var photosOf = null, photosNode = null;
  function photosCard(fid) {
    var C = window.CH_CONFIG || {}, conn = P.connection();
    if (!C.photos || !window.CH_PHOTOS || !C.ask || !conn) return null;
    if (photosOf !== fid || !photosNode) {
      var ask = function (body) { body.key = conn.key; return C.ask(conn.url, body).then(function (r) { return r.json(); }); };
      photosOf = fid;
      photosNode = el('section', { className: 'card no-print', id: 'photos' }, [el('h2', { text: 'Photos' }), CH_PHOTOS.view({ ask: ask, ferment: fid }).node]);
    }
    return photosNode;
  }

  /* ---------- app 1.39.0: the record pages of a delivery, a roast and a pallet (NEXT-UX chunk F) ----------
   * Each is the same shape as the others: the title, one line under it and the status; the Trace card; At a glance; the details.
   * Drawn from the tabs this page already reads; nothing new is asked of the server and no money column is read, except the one
   * link a person who may see money gets on a delivery (spec 1.7): "Payments to this payee", only when the read says money: true.
   */
  /** The Trace card, or nothing when trace.js is not there (an older copy of the site on this phone). A problem hides the card, never the page. */
  function traceCard(data, kind, ref) {
    var T = window.CH_TRACE;
    if (!T || !T.card) return null;
    try { return T.card(data.tabs || {}, kind, ref, { today: P.today() }); } catch (e) { if (window.console) console.error(e); return null; }
  }
  /** The one line under a record's title ("Farm A · Nov 12, 2026 · 240 lbs wet"); nothing when every part is empty. */
  function subLine(parts) { var t = parts.filter(function (x) { return x !== '' && x != null; }).join(' · '); return t ? el('p', { className: 'rec-sub', text: t }) : null; }
  function staleBanner(data, stale) { return stale ? el('p', { className: 'notice warn', text: 'No connection: showing the copy saved on this device, from ' + new Date(data.at).toLocaleString() + '.' }) : null; }
  function head(kind, title, sub, badge) {
    return el('div', { className: 'head' }, [
      el('div', {}, [el('p', { className: 'eyebrow', text: kind + ' · full story' }), el('h1', { text: title }), sub]),
      badge ? el('span', { className: 'badge ' + badge[0], text: badge[1] }) : null,
    ]);
  }
  function notFound(data, stale, kind, ref) {
    show([staleBanner(data, stale), el('h1', { text: kind + ' ' + ref }),
      el('p', { className: 'notice warn', id: 'not-found', text: 'This ' + kind.toLowerCase() + ' is not in the records on this phone. Connect to the internet and open it again.' })]);
    document.title = kind + ' ' + ref + ' · ' + ((window.CH_CONFIG || {}).company || 'Cocoahead');
  }
  var lbsWord = function (v, w) { return v == null ? '' : P.fmt(Math.round(v * 10) / 10, v % 1 ? 1 : 0) + ' lbs' + (w ? ' ' + w : ''); };
  var fermentLink = function (f) { return f ? el('a', { href: 'batch.html?f=' + encodeURIComponent(f), text: f }) : ''; };
  function linkList(ids, href) {
    if (!ids.length) return '';
    return el('span', {}, [].concat.apply([], ids.map(function (x, i) { return [i ? ', ' : '', el('a', { href: href(x.id), text: x.text || x.id })]; })));
  }

  /** batch.html?d=I031: one delivery. */
  function renderDelivery(data, stale) {
    setPage(data);
    var T = data.tabs || {};
    var row = (T['Intakes'] || []).filter(function (r) { return String(r['Intake ID'] == null ? '' : r['Intake ID']) === did; })[0];
    if (!row) { notFound(data, stale, 'Delivery', did); return; }
    var fid = String(row['Ferment ID'] == null ? '' : row['Ferment ID']), b = fid ? P.batch(data, fid) : null, wet = P.num(row['Wet lbs']);
    var share = b && b.wet && wet != null ? Math.round(wet / b.wet * 1000) / 10 : null;
    // the payee: a money column. Only a read that answered money: true carries it, and only then is the one link drawn (spec 1.7).
    // Who is paid is "Paid to", else the farm, as Finances groups deliveries (Code.gs finPayeeOf_), so the link opens the same person.
    var txt = function (v) { return String(v == null ? '' : v).trim(); };
    var payee = data.money === true ? txt(row['Paid to']) || txt(row['Farm']) : '';
    var season = /^\d+\.\d+$/.test(fid) ? fid.split('.')[0] : '';
    var pay = payee ? el('p', { className: 'links' }, [el('a', { className: 'btn btn-secondary btn-sm', id: 'payee-link', href: 'finances.html?view=payees' + (season ? '&season=' + encodeURIComponent(season) : '') + '#payee=' + encodeURIComponent(payee), text: 'Payments to this payee' })]) : null;
    show([staleBanner(data, stale),
      head('Delivery', 'Delivery ' + did, subLine([String(row['Farm'] || ''), P.long(String(row['Date added'] || '').slice(0, 10)), lbsWord(wet, 'wet')]), b ? [b.stage === 'Bagged' ? 'ok' : 'info', b.stage] : null),
      traceCard(data, 'delivery', did),
      el('section', { className: 'card', id: 'glance' }, [
        el('h2', { text: 'At a glance' }),
        facts([['Farm', String(row['Farm'] || '')], ['Delivered', P.long(String(row['Date added'] || '').slice(0, 10))], ['Picked', String(row['Pick dates'] || '')],
          ['Wet beans', lbsWord(wet)], ['Buckets', row['Buckets'] == null ? '' : String(row['Buckets'])],
          ['Ferment', fid ? fermentLink(fid) : 'Not recorded'], ['Share of the ferment', share != null ? share + '%' : ''], ['Ferment stage', b ? b.stage : '']]),
        row['Note'] ? el('p', { className: 'quote', text: '“' + row['Note'] + '”' }) : null,
        pay,
      ]),
    ]);
    document.title = 'Delivery ' + did + ' · ' + ((window.CH_CONFIG || {}).company || 'Cocoahead');
  }

  /*
   * batch.html?farm=Farm%20A (app 1.42.0, TRACE-2 3.4): one farm's origin history, a season at a time. The name matches exactly as
   * written ("Farm A" and "Farm-A" are two farms). The figures, the Trace card (trace-model.js, kind 'farm': the farm's deliveries
   * and everything they went into), the deliveries and the tasting notes about the lots that hold its beans. Reads no money:
   * never Paid to, a price or an amount.
   */
  var farmSeason = null, farmData = null;
  function infoTip(about, text) { var T = window.CH_TRACE; return T && T.infoTip ? T.infoTip(about, text) : null; }
  function emptyNote(title, hint, idv) { return el('div', { className: 'empty', id: idv || null }, [el('p', { className: 'empty-title', text: title }), el('p', { className: 'empty-hint', text: hint })]); }
  /** The farm's tasting notes: the 3 newest, then Show all N (trace2b); a ferment's page keeps its notes in full. */
  function farmNotes(notes, T) {
    var FIRST = 3, ul = el('ul', { className: 'tnotes' }, notes.slice(0, FIRST).map(function (n) { return noteCard(n, { tabs: T }); }));
    var more = notes.length > FIRST ? el('button', { type: 'button', className: 'btn btn-secondary btn-sm', id: 'notes-more', text: 'Show all ' + notes.length, onclick: function () {
      notes.slice(FIRST).forEach(function (n) { ul.appendChild(noteCard(n, { tabs: T })); });
      more.remove(); var next = ul.children[FIRST] && ul.children[FIRST].querySelector('a'); if (next) next.focus();
    } }) : null;
    return el('section', { className: 'card tasting', id: 'tasting' }, [el('h2', { text: 'Tasting notes' }),
      notes.length ? ul : el('p', { className: 'sub', text: 'No tasting notes yet.' }), more]);
  }
  function renderFarm(data, stale) {
    setPage(data); noteTabs = data.tabs || null; farmData = { data: data, stale: stale };
    var T = data.tabs || {}, name = farmName, txt = function (v) { return v == null ? '' : String(v); };
    var mine = (T['Intakes'] || []).filter(function (r) { return txt(r['Farm']) === name && name !== ''; });
    var title = el('div', { className: 'head' }, [el('div', {}, [el('p', { className: 'eyebrow', text: 'Farm · full story' }), el('h1', { text: name || 'Farm' })])]);
    document.title = (name || 'Farm') + ' · ' + ((window.CH_CONFIG || {}).company || 'Cocoahead');
    if (!mine.length) { show([staleBanner(data, stale), title, emptyNote('This farm is not in the records.', 'Check the spelling, or search on Trace.', 'not-found')]); return; }
    var seasonOfRow = function (r) { var f = txt(r['Ferment ID']); return /^\d+\.\d+$/.test(f) ? f.split('.')[0] : ''; };
    var seasons = [];
    mine.forEach(function (r) { var x = seasonOfRow(r); if (x && seasons.indexOf(x) < 0) seasons.push(x); });
    // the current season (Settings), else the newest season of any ferment, as the dashboard's Home works it out
    var newest = (T['Ferments'] || []).map(function (r) { var f = txt(r['Ferment ID']); return /^\d+\.\d+$/.test(f) ? f.split('.')[0] : ''; }).filter(Boolean).sort(function (a, b) { return +b - +a; })[0];
    var cur = txt(data.current_season) || newest || seasons.slice().sort(function (a, b) { return +b - +a; })[0] || 'all';
    if (cur !== 'all' && seasons.indexOf(cur) < 0) seasons.push(cur);
    seasons.sort(function (a, b) { return +b - +a; });
    var want = farmSeason || qs.get('season') || cur;
    if (want !== 'all' && seasons.indexOf(want) < 0) want = cur;
    farmSeason = want;
    var sel = el('select', { id: 'farm-season', name: 'season', 'aria-label': 'Season' }, seasons.map(function (x) { return el('option', { value: x, text: x }); }).concat([el('option', { value: 'all', text: 'All seasons' })]));
    sel.value = want;
    sel.addEventListener('change', function () {
      farmSeason = sel.value;
      var q = new URLSearchParams(location.search); q.set('season', farmSeason);
      try { history.replaceState(null, '', location.pathname + '?' + q.toString() + location.hash); } catch (e) { /* a file page */ }
      renderFarm(farmData.data, farmData.stale);
      var again = $('farm-season'); if (again) again.focus();
    });
    var picker = el('div', { className: 'tablebar farm-bar' }, [el('label', { className: 'filter' }, ['Season ', sel])]);
    var rows = mine.filter(function (r) { return want === 'all' || seasonOfRow(r) === want; });
    if (!rows.length) { show([staleBanner(data, stale), title, picker, emptyNote('No deliveries in ' + want, 'Choose another season.', 'farm-none')]); return; }
    // each delivery's share of its ferment's dry weight (beans are mixed in the box: an estimate, by wet weight)
    var fermentOf = Object.create(null);
    (T['Ferments'] || []).forEach(function (r) { var fid = txt(r['Ferment ID']); if (fid) fermentOf[fid] = { dry: P.num(r['Dry lbs']), wet: 0 }; });
    (T['Intakes'] || []).forEach(function (r) { var f = fermentOf[txt(r['Ferment ID'])]; if (f) f.wet += P.num(r['Wet lbs']) || 0; });
    var estDry = function (r) { var f = fermentOf[txt(r['Ferment ID'])], w = P.num(r['Wet lbs']); return f && f.dry != null && f.wet > 0 && w != null ? w / f.wet * f.dry : null; };
    var wet = 0, dryW = 0, dry = 0;
    rows.forEach(function (r) { var w = P.num(r['Wet lbs']) || 0, d = estDry(r); wet += w; if (d != null) { dry += d; dryW += w; } });
    var yieldPct = dryW > 0 ? Math.round(dry / dryW * 1000) / 10 : null;
    var TM = window.CH_TRACE_MODEL, t = null;
    try { t = TM ? TM.trace(T, 'farm', name, { today: P.today(), season: want }) : null; } catch (e) { if (window.console) console.error(e); }
    // the tasting notes about the lots that hold this farm's beans (its ferments and everything made from them)
    var lots = Object.create(null);
    if (t) t.nodes.forEach(function (n) { if (n.side === 'down') lots[n.kind + '|' + n.id] = 1; });
    var notes = M ? M.tastingNotes(T).filter(function (n) { return !n.orphan && lots[n.kind.toLowerCase() + '|' + n.ref]; }) : [];
    var scored = notes.filter(function (n) { return n.score != null; });
    var score = scored.length ? Math.round(scored.reduce(function (a, n) { return a + n.score; }, 0) / scored.length * 10) / 10 : null;
    var C = window.CH_CONFIG || {};
    var card = null;
    try { card = window.CH_TRACE && CH_TRACE.card && t ? CH_TRACE.card(T, 'farm', name, { today: P.today(), trace: t }) : null; } catch (e2) { if (window.console) console.error(e2); }
    show([staleBanner(data, stale), title, picker,
      el('ul', { className: 'statstrip', id: 'farm-glance' }, [
        stat('Deliveries', String(rows.length)), stat('Wet lbs', P.fmt(Math.round(wet * 10) / 10, wet % 1 ? 1 : 0)), // trace2b: four figures (the Trace card's line counts the ferments)
        stat('Dry yield', yieldPct != null ? '≈ ' + yieldPct + '%' : '', '', '', infoTip('Dry yield', 'Beans are mixed in the box, so a farm\'s dry weight is its share of the wet weight. It is an estimate.')),
        stat('Score', score != null ? P.fmt(score, 1) : '', '', notes.length ? plural(notes.length, 'note') : '', infoTip('Score', 'Average of the tasting notes about lots that hold this farm\'s beans.')),
      ]),
      card,
      el('section', { className: 'card', id: 'deliveries' }, [
        el('h2', { text: 'Deliveries' }),
        table([
          { h: 'Delivery', f: function (r) { var i = txt(r['Intake ID']); return i ? el('a', { href: 'batch.html?d=' + encodeURIComponent(i), text: i }) : ''; } },
          { h: 'Date', nw: 1, f: function (r) { var d = txt(r['Date added']).slice(0, 10); return d ? el('span', {}, [el('span', { className: 'd-long', text: P.long(d) }), el('span', { className: 'd-short', text: P.short(d) })]) : ''; } }, // trace2c: "Apr 30" on a phone, so the five columns fit
          { h: 'Wet lbs', n: 1, f: function (r) { var w = P.num(r['Wet lbs']); return w != null ? P.fmt(w, w % 1 ? 1 : 0) : ''; } },
          { h: 'Ferment', f: function (r) { return fermentLink(txt(r['Ferment ID'])); } },
          { h: 'Est. dry lbs', n: 1, f: function (r) { var d = estDry(r); return d != null ? '≈ ' + f1(d) : ''; } },
        ], rows.slice().sort(function (a, b) { var x = txt(a['Date added']), y = txt(b['Date added']); return x < y ? 1 : x > y ? -1 : 0; })),
      ]),
      farmNotes(notes, T),
    ]);
    if (C.applyBrand) try { C.applyBrand($('main')); } catch (e3) { /* the plain name stays */ }
  }

  /** batch.html?r=R3.4: one roast (an old number, 3.4-R2, as well). */
  function renderRoast(data, stale) {
    setPage(data); noteTabs = data.tabs || null;
    var T = data.tabs || {};
    var r = M ? M.roasts(T).filter(function (x) { return x.id === rid; })[0] : null;
    if (!r) { notFound(data, stale, 'Roast', rid); return; }
    var mins = function (v) { return v == null ? '' : v + ' min'; }, deg = function (v) { return v == null ? '' : v + ' °C'; };
    var ferments = r.inputs.length > 1 ? r.inputs.map(function (x) { return { id: x.ferment, text: x.ferment + ' (' + Math.round(x.share * 100) + '%)' }; }) : r.ferments.map(function (f) { return { id: f }; });
    var state = r.closed ? ['ok', 'Packed'] : r.packages.length ? ['info', 'Partly packed'] : r.winnowed ? ['info', 'Winnowed'] : ['info', 'Roasted'];
    var quotes = [r.notes, r.quality_note].filter(Boolean).map(function (t) { return el('p', { className: 'quote', text: '“' + t + '”' }); });
    var roastFacts = [['Roaster', r.roaster], ['Roast plan', r.plan], ['Bean size', r.bean_size], ['Start temperature', deg(r.start_temp)], ['Time to start temperature', mins(r.mins_to_start)],
      ['Time to max temperature', mins(r.mins_to_max)], ['Cooling', mins(r.cooling_min)], ['Roasted beans', lbsWord(r.roasted_lbs)], ['Roaster loads', r.loads == null ? '' : String(r.loads)],
      ['Bags opened', r.bags_opened == null ? '' : String(r.bags_opened)], ['Smell', r.smell], ['Taste', r.taste], ['Look', r.look], ['Profile achieved', r.profile_achieved], ['Roaster log', r.log_ref]]
      .filter(function (x) { return x[1] !== '' && x[1] != null; });
    show([staleBanner(data, stale),
      head('Roast', 'Roast ' + rid, subLine([P.long(r.date), lbsWord(r.beans_in, 'in'), r.mixed ? 'mixed' : '']), state),
      traceCard(data, 'roast', rid),
      el('section', { className: 'card', id: 'glance' }, [
        el('h2', { text: 'At a glance' }),
        facts([['Roasted', P.long(r.date)], ['Beans in', lbsWord(r.beans_in)], [r.ferments.length > 1 ? 'Ferments' : 'Ferment', ferments.length ? linkList(ferments, function (f) { return 'batch.html?f=' + encodeURIComponent(f); }) : 'Not recorded'],
          ['Max temperature', r.max_temp != null ? marked(deg(r.max_temp), 'roast_max_temp', r.max_temp) : ''], ['Roast time', r.roast_minutes != null ? marked(mins(r.roast_minutes), 'roast_minutes', r.roast_minutes) : ''],
          ['Nibs', lbsWord(r.nib_lbs)], ['Nib yield', r.nib_yield != null ? r.nib_yield + '%' : ''], ['Lost in roasting and winnowing', r.loss_lbs != null ? f1(r.loss_lbs) + ' lbs · ' + r.loss_pct + '%' : '']]),
      ]),
      roastFacts.length || quotes.length ? el('section', { className: 'card', id: 'roasting' }, [
        el('h2', { text: 'Roasting' }),
        roastFacts.length ? facts(roastFacts) : null,
      ].concat(quotes)) : null, // nothing more was recorded: no empty card
      el('section', { className: 'card', id: 'winnowing' }, [
        el('h2', { text: 'Winnowing' }),
        r.winnowed ? facts([['Winnowed', P.long(r.winnow_date)], ['Nibs', lbsWord(r.nib_lbs)], ['Shells', lbsWord(r.shell_lbs)], ['Nib yield', r.nib_yield != null ? r.nib_yield + '%' : '']]) : el('p', { className: 'sub', text: 'Not winnowed yet.' }),
        r.winnow_notes ? el('p', { className: 'quote', text: '“' + r.winnow_notes + '”' }) : null,
      ]),
      tastingCard(data, 'Roast', rid),
    ]);
    document.title = 'Roast ' + rid + ' · ' + ((window.CH_CONFIG || {}).company || 'Cocoahead');
  }

  /** batch.html?s=S26-01: one pallet (a Shipments row). */
  var PALLET_STATE = { 'at port': ['info', 'At the port'], 'on the water': ['warn', 'On the water'], arriving: ['info', 'Arriving'], arrived: ['ok', 'Arrived'] };
  function renderPallet(data, stale) {
    setPage(data);
    var T = data.tabs || {};
    var s = M ? M.pallets(T, P.today()).filter(function (x) { return x.id === sid; })[0] : null;
    if (!s) { notFound(data, stale, 'Pallet', sid); return; }
    var st = PALLET_STATE[s.state] || ['info', s.state];
    var n = s.n + (s.n === 1 ? ' package' : ' packages');
    show([staleBanner(data, stale),
      head('Pallet', 'Pallet ' + sid, subLine([s.to_port ? 'To port ' + P.long(s.to_port) : '', n, s.lbs ? lbsWord(s.lbs) : '']), [st[0], st[1] + (s.state === 'on the water' && s.days != null ? ' · ' + s.days + (s.days === 1 ? ' day' : ' days') : '')]),
      traceCard(data, 'pallet', sid),
      el('section', { className: 'card', id: 'glance' }, [
        el('h2', { text: 'At a glance' }),
        facts([['To port', P.long(s.to_port)], ['Left the port', P.long(s.left_port)], ['Destination', s.destination], ['Carrier', s.carrier], ['Tracking', s.tracking],
          ['Packages', String(s.n)], ['Weight', lbsWord(s.lbs)], ['Checked in', s.n ? s.arrived_n + ' of ' + s.n : ''], ['Ferments', s.ferments]]),
        s.notes ? el('p', { className: 'quote', text: '“' + s.notes + '”' }) : null,
      ]),
    ]);
    document.title = 'Pallet ' + sid + ' · ' + ((window.CH_CONFIG || {}).company || 'Cocoahead');
  }

  // P2-A: a new package number (R3.1-P1) names no ferment, but it is still a package page
  if (!id && !cid && !pid && !did && !rid && !sid && farmName == null) { show([el('h1', { text: 'Full story' }), el('p', { className: 'sub', text: 'Scan the QR code on a bag, or open this page from the dashboard.' })]); return; }
  if (P.badLink) { show([el('h1', { text: 'Full story' }), el('p', { className: 'notice warn', text: 'That link does not belong to this app, so it was not used. Ask ' + ((window.CH_CONFIG || {}).contact || 'Jake') + ' for a new one.' })]); return; }
  var what = cid ? 'Batch ' + cid : pid ? 'Package ' + pid : did ? 'Delivery ' + did : rid ? 'Roast ' + rid : sid ? 'Pallet ' + sid : farmName != null ? farmName : 'Ferment ' + id;
  $('main').classList.add('record'); // app 1.39.0: the record pages are as wide as the batch story (1120 px), for the Trace diagram
  var draw = function (data, stale) {
    if (cid) renderBatch(data, stale); else if (pid) renderPackage(data, stale); else if (did) renderDelivery(data, stale);
    else if (rid) renderRoast(data, stale); else if (sid) renderPallet(data, stale); else if (farmName != null) renderFarm(data, stale); else render(data, stale);
  };
  show([el('p', { className: 'sub', text: 'Loading ' + (farmName != null ? what : what.toLowerCase()) + '…' })]);
  // 2.7.1: the copy on this device first (only when it has what was asked for: a ferment, package or batch made since then
  // waits for the fresh read instead of saying "not in the records"), then the fresh answer replaces it
  var has = function (data, tab, col, v) { return ((data.tabs || {})[tab] || []).some(function (r) { return String(r[col]) === v; }); };
  P.getData(function (copy) {
    if (cid ? !has(copy, 'Batches', 'Batch ID', cid) : pid ? !has(copy, 'Packages', 'Package ID', pid) : did ? !has(copy, 'Intakes', 'Intake ID', did)
      : rid ? !has(copy, 'Roasts', 'Roast ID', rid) : sid ? !has(copy, 'Shipments', 'Shipment ID', sid) : farmName != null ? !has(copy, 'Intakes', 'Farm', farmName) : !has(copy, 'Ferments', 'Ferment ID', id)) return;
    draw(copy, false);
  }).then(function (r) {
    // 2.4.2: a page that cannot be drawn says so plainly (it is not a connection problem, and nothing here is lost)
    try { freshAdmin = !r.stale && !!r.data && r.data.admin === true; draw(r.data, r.stale); if (freshAdmin) adminShell(r.data); } catch (e) {
      if (window.console) console.error(e);
      show([el('h1', { text: what }), el('p', { className: 'notice bad', id: 'draw-failed', text: 'Something went wrong showing this page. Try again later, or ask ' + ((window.CH_CONFIG || {}).contact || 'Jake') + '.' })]);
    }
  }, function (err) {
    if (err.paused) {
      show([el('h1', { text: what }), el('p', { className: 'notice warn', text: err.message })]);
    } else if (err.notConnected) {
      show([el('h1', { text: what }), el('p', { className: 'notice warn', text: 'This phone is not connected yet. Open the invite link you were sent (email, text or WhatsApp) on this phone once, on wifi, then scan the code again. No link yet? Ask ' + ((window.CH_CONFIG || {}).contact || 'Jake') + ' to invite you.' })]);
    } else if (err.expired) { // 1.43.1 (review N1): the kept copy is past its week (config.js keptCopy deleted it)
      show([el('h1', { text: what }), el('p', { className: 'notice warn', id: 'copy-expired', text: 'The copy on this phone is over a week old. Connect to see it again.' })]);
    } else {
      show([el('h1', { text: what }), el('p', { className: 'notice bad', text: 'No connection (' + (err.message || err) + ') and nothing is saved on this phone yet.' })]);
    }
  });
})();
