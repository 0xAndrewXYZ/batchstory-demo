/*
 * Cocoahead dashboard. Reads the master Sheet through the sync script (same connection
 * as the field app) and works out yields, days and temperatures from the raw entries.
 */
(function () {
  'use strict';
  // app 1.42.0 (TRACE-2 3.8): the old ferment page's address (#ferments/<id>) replaces itself with the ferment's story page, so Back
  // skips it. The ID is text, exactly as written (2.10 is not 2.1).
  var oldFerment = /^#ferments\/(.+)$/.exec(location.hash);
  if (oldFerment) {
    var oldId; try { oldId = decodeURIComponent(oldFerment[1]); } catch (e) { oldId = oldFerment[1]; }
    location.replace('batch.html?f=' + encodeURIComponent(oldId));
    return;
  }
  // Trace's old addresses: ?kind= (the chips, gone) is dropped; ?bq= (the old list's own search) fills the one search box as ?find=
  (function () {
    var q = new URLSearchParams(location.search), was = q.toString();
    q.delete('kind');
    if (q.has('bq')) { if (!q.get('find') && q.get('bq')) q.set('find', q.get('bq')); q.delete('bq'); }
    if (q.toString() !== was) try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash); } catch (e) { /* a file page */ }
  })();

  /* ---------- connection ---------- */
  var load = window.CH_PAGE.load, save = window.CH_PAGE.save; // refactor 2.1: the shared page helpers (common.js)
  // refactor 2.1: CH_PAGE.el (also the H.el the Roasting, Making and Tasting views get). This page's own wrote true as "true"
  // and false as "false"; it passes only hidden: true and disabled: true (the same meaning), and null to leave one out.
  var el = window.CH_PAGE.el;
  var settings = load('ch.settings', {});
  var adminLink = load('ch.admin', null); // the admin link (set by the Entries page) or an admin's sign-in (signin.js)
  // Prefer the admin link when this browser has one: only it sees prices, payments and held entries.
  if (adminLink && adminLink.url && adminLink.key) settings = { url: adminLink.url, key: adminLink.key, admin: true };
  var badLinkSeen = false;
  function goodUrl(u) { return window.CH_CONFIG && CH_CONFIG.goodScriptUrl ? CH_CONFIG.goodScriptUrl(u) : /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(u || '')); }
  function readConnect(text) {
    var m = String(text || '').match(/#connect=([A-Za-z0-9_\-=]+)/);
    if (!m) return false;
    try {
      var b = m[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      var j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b), function (c) { return c.charCodeAt(0); }))) /* UTF-8, so names like José survive */;
      if (!j.url || !j.key) return false;
      if (!goodUrl(j.url)) { badLinkSeen = true; return false; } // a link that points anywhere but our server is never kept
      var s = load('ch.settings', {}) || {};
      s.url = j.url; s.key = j.key; save('ch.settings', s);
      if (!settings.admin) { settings.url = j.url; settings.key = j.key; }
      return true;
    } catch (e) { return false; }
  }
  if (readConnect(location.hash)) history.replaceState(null, '', location.pathname);
  function badLinkNote() {
    if (!badLinkSeen) return;
    badLinkSeen = false;
    if (/#connect=/.test(location.hash)) history.replaceState(null, '', location.pathname);
    var p = document.getElementById('problem'), t = document.getElementById('problem-text');
    if (p && t) { t.textContent = 'That link does not belong to this app, so it was not used. Ask for a new one.'; p.hidden = false; }
  }
  if (badLinkSeen) document.addEventListener('DOMContentLoaded', badLinkNote); // the page is drawn by then

  /* ---------- formatting ---------- */
  var fmt = d3.format(','), fmt1 = d3.format(',.1f');
  // 1.24.1: one rule wherever lbs are shown on Home's strip, Inventory and Season's stages: up to one decimal, a trailing .0 dropped (1,200 · 111.3 · 88)
  var lbsF = function (v) { return fmt1(v).replace(/\.0$/, ''); };
  var pct = function (v) { return v == null ? '' : d3.format('.1f')(v) + '%'; };
  var day0 = function (s) { return s ? Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) : null; };
  var daysBetween = function (a, b) { return a && b ? Math.round((day0(b) - day0(a)) / 864e5) : null; };
  var short = function (s) { return s ? CH_PAGE.dayText(new Date(day0(s)), true) : ''; }; // the year shows whenever it is not this year
  var long = function (s) { return s ? d3.utcFormat('%b %-d, %Y')(new Date(day0(s))) : ''; };
  var todayIso = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var txt = function (v) { return v == null ? '' : String(v); };
  var idKey = CH_MODEL.idKey; // refactor 2.1: model.js's rule
  var season = CH_MODEL.seasonOf; // refactor 2.1 (review L1): model.js's rule, the same

  /* ---------- data ---------- */
  function num(v) { return v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v); }
  function str(v) { return v === null || v === undefined ? '' : String(v); }
  /** 2.20.0 (answers audit step 4): by meaning (config.js C.means). */
  function means(key, v) { var C = window.CH_CONFIG; return C && C.means ? C.means(key, v) : str(v).replace(/\s+/g, ' ').trim().toLowerCase() === ({ outside_dry: 'dry', inside_dry: 'dry' })[key]; }
  function avg(a) { return a.length ? Math.round(d3.mean(a) * 10) / 10 : null; }

  function shape(p) {
    var T = p.tabs || {};
    var intakes = (T['Intakes'] || []).map(function (r) {
      return { id: str(r['Intake ID']), ferment: str(r['Ferment ID']), date: str(r['Date added']), farm: str(r['Farm']) || 'Not stated',
        paid_to: str(r['Paid to']), lbs: num(r['Wet lbs']), price: num(r['Price per lb (XCD)']), paid: num(r['Amount paid (XCD)']), note: str(r['Note']) };
    });
    var checks = (T['Ferment checks'] || []).map(function (r) {
      var top = [1, 2, 3, 4, 5].map(function (i) { return num(r['Top ' + i + ' °C']); });
      var centre = [1, 2, 3, 4, 5].map(function (i) { return num(r['Centre ' + i + ' °C']); });
      var t = top.filter(function (x) { return x != null; }), c = centre.filter(function (x) { return x != null; });
      return { id: str(r['Check ID']), ferment: str(r['Ferment ID']), date: str(r['Date']), time: str(r['Time']), stage: str(r['Stage']),
        turn: num(r['Turn #']), top: top, centre: centre, top_avg: avg(t), centre_avg: avg(c), centre_max: c.length ? d3.max(c) : null,
        colour: str(r['Colour']), smell: str(r['Smell']), interior: str(r['Interior (cut test)']), problems: str(r['Problems']), added: str(r['Added']), notes: str(r['Notes']), by: str(r['Recorded by']) };
    });
    var drying = (T['Drying log'] || []).map(function (r) {
      return { id: str(r['Drying entry ID']), ferment: str(r['Ferment ID']), date: str(r['Date']), location: str(r['Location']), weather: str(r['Weather']),
        outside_pct: num(r['Exterior dry %']), outside_state: str(r['Exterior state']), inside: str(r['Inside dryness']), speed: str(r['Drying speed']),
        dryness: [str(r['Exterior state']) ? 'outside ' + str(r['Exterior state']).toLowerCase() : r['Exterior dry %'] != null ? r['Exterior dry %'] + '% outside dry' : '', r['Inside dryness'] ? 'inside ' + String(r['Inside dryness']).toLowerCase() : '', str(r['Exterior / dryness']), r['Sticky'] === 'Yes' ? 'sticky' : '', r['Drying speed'] ? 'drying ' + String(r['Drying speed']).toLowerCase() : ''].filter(Boolean).join(', '),
        mold: str(r['Mold or bloom']), treatment: str(r['Treatment']), moisture: num(r['Moisture %']), note: str(r['Observation']), by: str(r['Recorded by']) };
    });
    var ferments = (T['Ferments'] || []).map(function (r) {
      var id = str(r['Ferment ID']);
      var mine = intakes.filter(function (i) { return i.ferment === id; });
      var wet = mine.length ? d3.sum(mine, function (i) { return i.lbs || 0; }) : num(r['Wet lbs']);
      var dry = num(r['Dry lbs']);
      var fc = checks.filter(function (c) { return c.ferment === id; });
      return {
        id: id, season: season(id), station: str(r['Station']), box_type: str(r['Box type']), load_date: str(r['Load date']), unload_date: str(r['Unload date']),
        wet_lbs: wet, dry_lbs: dry, yield_pct: wet && dry ? Math.round(dry / wet * 1000) / 10 : null,
        ferment_days: CH_MODEL.saneDays(daysBetween(str(r['Load date']), str(r['Unload date']))), ferment_days_raw: daysBetween(str(r['Load date']), str(r['Unload date'])), // an impossible number of days (a typo'd date) is not counted
        // Box 1 is the loading box; each move goes one box on, so boxes = moves + 1 (moves are saved as Turn #).
        boxes: 1 + (d3.max(fc.filter(function (c) { return c.stage === 'Turn'; }), function (c) { return c.turn; }) || 0),
        plan: str(r['Ferment plan']),
        juiced: r['Juice lbs'] != null || r['Juice litres'] != null || r['Juice gallons'] != null,
        checks: fc.filter(function (c) { return c.stage !== 'Unload'; }).length,
        peak_centre: d3.max(fc, function (c) { return c.centre_avg != null ? Math.round(c.centre_avg * 10) / 10 : null; }) || null, // app 1.40.0: the highest check average, as the batch page and the usual range (spec 2.8)
        juice: [r['Juice lbs'] != null ? r['Juice lbs'] + ' lbs' : '', r['Juice litres'] != null ? r['Juice litres'] + ' L' : '', r['Juice gallons'] != null ? r['Juice gallons'] + ' gal' : ''].filter(Boolean).join(', '),
        brix: num(r['Brix']), additions: str(r['Additions']), drying_setup: str(r['Drying setup']),
        exterior_dry: str(r['Exterior dry date']), interior_dry: str(r['Interior dry date']), bagged: str(r['Bagged date']),
        moisture: num(r['Final moisture %']), notes: str(r['Notes']), bags: num(r['Bags']), bag_labels: str(r['Bag labels']),
        farms: Array.from(new Set(mine.map(function (i) { return i.farm; }))).join(', '),
      };
    });
    intakes.forEach(function (i) {
      var f = ferments.filter(function (x) { return x.id === i.ferment; })[0];
      i.share = f && f.wet_lbs ? Math.round((i.lbs || 0) / f.wet_lbs * 1000) / 10 : null;
      i.est_dry = f && f.dry_lbs && i.share != null ? Math.round(i.share / 100 * f.dry_lbs * 10) / 10 : null;
    });
    checks.forEach(function (c) {
      var f = ferments.filter(function (x) { return x.id === c.ferment; })[0];
      c.day = f ? daysBetween(f.load_date, c.date) : null;
    });
    ferments.forEach(function (f) {
      var dl = drying.filter(function (d) { return d.ferment === f.id; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var outDay = f.exterior_dry || (dl.filter(function (d) { return d.outside_pct === 100 || means('outside_dry', d.outside_state); })[0] || {}).date || '';
      var inDay = f.interior_dry || (dl.filter(function (d) { return means('inside_dry', d.inside); })[0] || {}).date || '';
      f.days_out_dry_raw = daysBetween(f.unload_date, outDay); f.days_in_dry_raw = daysBetween(f.unload_date, inDay);
      f.days_out_dry = CH_MODEL.saneDays(f.days_out_dry_raw); f.days_in_dry = CH_MODEL.saneDays(f.days_in_dry_raw);
    });
    return { ferments: ferments, intakes: intakes, checks: checks, drying: drying, review: p.review || [], asks: p.asks || [], pins: p.pins || [], photo_alerts: p.photo_alerts || [], paper_photos: Number(p.paper_photos) || 0, admin: !!p.admin, setup: p.setup && typeof p.setup === 'object' ? p.setup : null, at: p.at, current_season: str(p.current_season), tabs: T, target_moisture: p.target_moisture, target_moisture_low: p.target_moisture_low };
  }

  /*
   * 2.3.0: what the company tracks (Settings → What you track, kept by config.js). A chart, tile, fact or column that depends
   * only on questions the company switched off is left out; a dashboard tab of an area that is off is hidden. Numbers that
   * come from core questions never change. on(form, key): is that optional question asked? areaOn(area).
   */
  var CONF = window.CH_CONFIG || {};
  var on = function (form, key) { return !CONF.fieldOn || CONF.fieldOn(form, key); };
  var areaOn = function (a) { return !CONF.areaOn || CONF.areaOn(a); };
  /** Show or hide a card; a two-card row with one hidden lets the other take the whole width. */
  var showCard = function (node, show) {
    node.hidden = !show;
    var row = node.parentNode;
    if (row && row.classList && row.classList.contains('grid2')) row.classList.toggle('one-col', [].some.call(row.children, function (c) { return c.hidden; }));
  };

  /* ---------- state ---------- */
  var stageSel = null; // Inventory: the stage whose contents are listed (#inventory/<stage>, app 1.24.0)
  var ADDR = { stock: 'inventory' }; // a view's name in the address ("Stock" became "Inventory"; #stock still opens it)
  var picked = null, pickFocus = false; // picked: the one ferment the Season view is narrowed to (#season/<id>, app 1.22.2); pickFocus: put the keyboard back on its bar after the redraw
  var D = null, sel = null, curSeason = null; // sel: the ferment in colour on the Season charts
  var UI = CH_ADMIN.ui; // the shared components (design plan, slice 2)
  var $ = function (id) { return document.getElementById(id); };

  /*
   * "Needs attention", the first thing on Home (design plan, slice 5): entries held for checking, people who asked for a new link
   * (2.0.0; once any admin resends it, every admin sees who did it and when), ferments with no check for too long, and the
   * "your sign-in email was changed" banner (signin.js makes it; here it only moves into this list). What is listed is worked out by
   * docs/model.js from what the data read gave this viewer: held entries and asks reach admins only (Code.gs decides).
   */
  /*
   * The setup checklist (app 1.40.0, NEXT-UX 6): the first card on Home for a company HQ added, while the server says it is due. The
   * page never decides who sees it: the data read carries "setup" only for a named signed-in admin of such a company (Code.gs), so a
   * viewer, the shared admin link and every company from before (Cocoahead) get no card. Each step is ticked from the records; Forms
   * and Production defaults are ticked when an admin opens them (setup_step "forms" / "defaults", sent by settings.js).
   * When the server says all six required steps are done, the card is replaced, once, by "Setup complete." and this page sends
   * setup_step "done" (the server never closes it from a read). ⋯ → Hide checklist, confirmed in the card, sends "hide". Either way
   * the checklist never comes back. No money, no personal data.
   */
  var SETUP_STEPS = [
    { key: 'company', label: 'Company details', href: 'settings.html#sec-names' },
    { key: 'logo', label: 'Logo', href: 'settings.html#sec-logo', optional: true },
    { key: 'forms', label: 'Work areas and forms', href: 'settings.html#track' },
    { key: 'farms', label: 'Farms', href: 'settings.html?list=Farm#track' },
    { key: 'defaults', label: 'Production defaults', href: 'settings.html#sec-defaults' },
    { key: 'people', label: 'People', href: 'people.html' },
    { key: 'entry', label: 'First entry', href: 'index.html', button: 'Open the field app' },
    { key: 'quickbooks', label: 'QuickBooks', href: 'settings.html#qb-settings', optional: true },
  ];
  var setupIds = Object.create(null), setupGone = false, setupDoneSent = false, setupAsking = false, setupConfirming = false; // setupConfirming: the Hide confirm is open (kept when the page draws again)
  var uuid = window.CH_PAGE.uuid;
  /** One setup_step: one entry ID per step for this page (a retry is recorded once). Resolves to the server's answer. */
  function setupStep(step) {
    var id = setupIds[step] || (setupIds[step] = uuid());
    return CONF.ask(settings.url, { key: settings.key, action: 'setup_step', entry_id: id, step: step }).then(function (r) { return r.json(); });
  }
  /** The checklist is closed (hidden or done): gone from this page and from the copy kept in this browser, so a reload shows nothing. */
  function forgetSetup() {
    setupGone = true;
    if (D) D.setup = null;
    var c = keptCopy();
    if (c && c.setup && CONF.keepCopy) { delete c.setup; CONF.keepCopy('ch.dash', c, settings.url, settings.key); }
    drawSetup();
  }
  function drawSetup() {
    var card = $('setup-card'), s = D && D.setup;
    if (!card) return;
    if (!s || setupGone) { card.hidden = true; card.replaceChildren(); return; }
    card.hidden = false;
    if (s.complete === true) {
      // replaced, once, by "Setup complete."; this page closes the checklist on the server (it never closes itself from a read)
      card.className = 'setup-done';
      var x = el('button', { type: 'button', className: 'btn btn-ghost btn-icon btn-sm', 'aria-label': 'Close', onclick: function () { setupGone = true; drawSetup(); } }, [CH_ADMIN.icon('x', 16)]);
      card.replaceChildren(el('div', { className: 'notice ok', role: 'status' }, [CH_ADMIN.icon('circle-check', 20), el('div', { className: 'notice-body' }, [el('span', { className: 'notice-title', id: 'setup-h', text: 'Setup complete.' })]), x]));
      if (!setupDoneSent) {
        setupDoneSent = true;
        setupStep('done').then(function (a) {
          if (a && (a.ok === true || a.closed)) { var c = keptCopy(); if (c && c.setup && CONF.keepCopy) { delete c.setup; CONF.keepCopy('ch.dash', c, settings.url, settings.key); } }
          // not recorded (no connection): once per page load only (review); the next page load shows it again and sends it again
        }).catch(function () { /* the same */ });
      }
      return;
    }
    card.className = 'card setup-card';
    var need = SETUP_STEPS.filter(function (x) { return !x.optional; }), done = need.filter(function (x) { return s[x.key] === true; }).length;
    var lead = need.filter(function (x) { return s[x.key] !== true; })[0]; // the one primary button: the first required step not done
    var brand = (CONF.brand && CONF.brand.company) || CONF.company || '';
    var dots = el('button', { type: 'button', className: 'btn btn-ghost btn-icon btn-sm', 'aria-label': 'Checklist actions' }, [CH_ADMIN.icon('ellipsis', 18)]);
    var confirmBox = el('div', { className: 'setup-confirm' });
    UI.menu(dots, [{ label: 'Hide checklist', onSelect: function () { // flaky2: the card on the page now (fresh data may have drawn it again while the menu was open)
      var box = card.querySelector('.setup-confirm') || confirmBox;
      if (!card.contains(box)) { setupConfirming = false; return; } // no checklist on the page any more: nothing to ask
      askHide(box);
    } }]);
    var rows = SETUP_STEPS.map(function (x) {
      var ok = s[x.key] === true;
      var go = ok ? null : el('a', { className: 'btn ' + (x === lead ? 'btn-primary' : 'btn-secondary') + ' btn-sm', href: x.href, text: x.button || 'Open', 'aria-label': (x.button || 'Open') + ': ' + x.label,
      }); // Forms and Production defaults are recorded as opened by the Settings page itself (settings.js setupSeenStep)
      return el('li', { className: 'setup-step' + (ok ? ' is-done' : ''), 'data-step': x.key }, [
        el('span', { className: 'setup-mark' + (ok ? ' ok' : '') }, ok ? [CH_ADMIN.icon('circle-check', 18), el('span', { className: 'sr-only', text: 'Done:' })] : [el('span', { className: 'sr-only', text: 'To do:' })]),
        el('span', { className: 'setup-name', text: x.label }),
        el('span', { className: 'setup-opt' }, x.optional ? [el('span', { className: 'muted', text: 'Optional' })] : []),
        el('span', { className: 'setup-go' }, go ? [go] : []),
      ]);
    });
    card.replaceChildren(
      el('div', { className: 'card-head' }, [el('h2', { id: 'setup-h', text: 'Set up ' + brand }), el('span', { className: 'setup-count meta', text: done + ' of ' + need.length + ' done' }), dots]),
      confirmBox,
      el('ul', { className: 'setup-steps' }, rows));
    if (setupConfirming) askHide(confirmBox, true); // fresh data drew the card again: the question stays open
  }
  /** ⋯ → Hide checklist: confirmed in the card, never with the browser's own box. */
  function askHide(box, again) {
    if (setupAsking && !again) return;
    setupConfirming = true;
    var msg = el('p', { className: 'err', role: 'alert', hidden: true });
    var cancel = el('button', { type: 'button', className: 'btn btn-secondary btn-sm', 'data-act': 'cancel', text: 'Cancel', disabled: setupAsking || null, onclick: function () { setupConfirming = false; box.replaceChildren(); } });
    var hide = el('button', { type: 'button', className: 'btn btn-danger-quiet btn-sm', 'data-act': 'hide', text: 'Hide', disabled: setupAsking || null, onclick: function () {
      hide.disabled = true; cancel.disabled = true; setupAsking = true; msg.hidden = true;
      setupStep('hide').then(function (a) {
        setupAsking = false;
        if (a && (a.ok === true || a.closed)) { setupConfirming = false; forgetSetup(); return; }
        throw Object.assign(new Error(a && a.error ? a.error : ''), { said: true });
      }).catch(function (e) {
        setupAsking = false;
        // flaky3 (review L3): fresh data may have drawn the card (and this question) again meanwhile: the buttons and the words on the page now
        var c = $('setup-card'), now = (c && c.querySelector('.setup-confirm')) || box;
        var h = now.querySelector('[data-act="hide"]') || hide, k = now.querySelector('[data-act="cancel"]') || cancel, m = now.querySelector('.confirm .err') || msg;
        h.disabled = false; k.disabled = false;
        m.textContent = e && e.said && e.message ? e.message : 'Not hidden: no connection. Press Hide again.'; m.hidden = false;
      });
    } });
    box.replaceChildren(el('div', { className: 'confirm' }, [
      el('div', { className: 'confirm-title', tabindex: '-1', text: 'Hide the setup checklist?' }),
      el('span', { text: 'It will not come back.' }),
      el('div', { className: 'confirm-actions' }, [cancel, hide]), msg,
    ]));
    if (!again) box.querySelector('.confirm-title').focus();
  }
  function drawAsks() {
    var list = $('attn');
    if (!list || !D) return;
    var a = CH_MODEL.needsAttention({ tabs: D.tabs, review: D.review, asks: D.asks, pins: D.pins, photos: D.photo_alerts, paper: D.paper_photos, season: D.current_season, today: todayIso(), on: on }); // app 1.40.2: work waiting for a person only (model.js needsAttention; no readings); 1.41.0: paper forms to check
    var banner = $('email-changed');
    if (banner && banner.parentNode !== $('attn-banner')) $('attn-banner').appendChild(banner);
    var when = function (t) { var d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
    var lis = a.items.map(function (x) {
      var why = x.kind === 'ask' ? (when(x.at) ? 'Asked ' + when(x.at) + '. Their old link has run out.' : 'Their old link has run out.') : x.why;
      var li = el('li', { className: 'is-' + x.tone, 'data-kind': x.kind }, [
        el('span', { className: 'dot' }),
        el('span', { className: 'what' }, [x.what, el('span', { className: 'why', text: why })]),
        !x.action || ((x.kind === 'check' || x.kind === 'drying') && $('tab-ferments').hidden) ? null : el('a', { className: 'btn btn-secondary btn-sm', href: x.action.href, text: x.action.label, 'aria-label': x.action.label + ': ' + x.what }),
      ]);
      return li;
    });
    list.replaceChildren.apply(list, lis);
    list.hidden = !a.items.length;
    $('attn-none').hidden = !!a.items.length || !!banner;
    var done = $('attn-done');
    done.hidden = !a.done.length;
    done.replaceChildren.apply(done, a.done.map(function (x) { return el('li', { className: 'ask-done', text: x.name + ': resent by ' + x.by + (when(x.at) ? ' at ' + when(x.at) : '') + '.' }); }));
    $('attn-wait').replaceChildren();
    if (D.admin && CH_ADMIN.navHeld) CH_ADMIN.navHeld((D.review || []).length); // the count beside Entries in the sidebar (admin.js remembers it for the other pages)
  }

  function fetchData() {
    if (!settings.url || !settings.key) { $('connect').hidden = false; $('take').textContent = 'Connect this browser to see the data.'; return; }
    $('connect').hidden = true;
    var was = $('updated').textContent; // 2.4.6: a copy already drawn stays marked as such while a fresh one loads
    $('updated').textContent = /^Offline copy/.test(was) ? was.replace(/ · loading…$/, '') + ' · loading…' : 'Loading…';
    // By POST to this site's server (config.js), so the key never goes in a web address.
    var C = window.CH_CONFIG;
    // 2.5.0: with the stamp of the copy this browser may use (keptCopy's rules), so an unchanged Sheet answers a few bytes
    var have = C && C.withCopy ? keptCopy() : null;
    var read = function (since) {
      return (C && C.read ? C.read(settings.url, settings.key, 'data', since)
        : fetch(settings.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: settings.key, action: 'read', what: 'data' }) }))
        .then(function (r) { return r.json(); });
    };
    // 2.7.1: the sign-in answer carried this copy a moment ago (signin-page.js): drawn as it is, with no request of its own
    var fresh = have && have.tabs && have.ok === true && settings.admin && C.justRead && C.justRead('ch.dash', settings.key);
    (fresh ? Promise.resolve(have) : read(have && C.sinceOf(have)).then(function (p) {
      if (!p || p.unchanged !== true) return p;
      return C.withCopy(p, have) || read(null); // not for this copy: read it in full
    })).then(function (p) {
      if (settings.admin && window.CH_SIGNIN) return CH_SIGNIN.guard(p); // a sign-in that has ended: sign in again (or Cancel to use this browser's setup link)
      return p;
    }).then(function (p) {
      if (p.suspended) { // the company is paused by Batchstory: no dashboard, not even the last copy on this computer
        try { localStorage.removeItem('ch.dash'); } catch (e) { /* ignore */ }
        if (window.CH_ADMIN && CH_ADMIN.memo) CH_ADMIN.memo.clear();
        throw Object.assign(new Error(p.error || 'Paused.'), { paused: true });
      }
      if (!p.ok) throw new Error(p.error || 'The Sheet refused the request.');
      if (!settings.admin && p.company && CONF.setCompany) CONF.setCompany(p.company); // 2.3.0: what the company tracks (admins: CH_SIGNIN.guard keeps it)
      if (CONF.keepCopy) CONF.keepCopy('ch.dash', p, settings.url, settings.key); else save('ch.dash', p); // 2.4.6: with where it came from
      $('problem').hidden = true;
      use(p, false);
      var M = window.CH_ADMIN && CH_ADMIN.memo;
      // an admin: the Entries page's quick copy of the data (2.7.1: no read for the other pages from here any more: Google runs
      // two requests at once side by side and each slows the other, so every page sends exactly one request as it opens)
      if (M && p.admin) M.put('data', settings.key, p);
    }).catch(function (err) {
      if (err && err.paused) { $('problem').hidden = false; $('problem-text').textContent = err.message; $('updated').textContent = ''; return; }
      var cached = keptCopy();
      $('problem').hidden = false;
      $('problem-text').textContent = 'Could not load fresh data (' + (err.message || err) + ').' + (cached ? ' Showing the last copy, from ' + new Date(cached.at).toLocaleString() + '.' : '');
      if (cached) use(cached, true); else $('updated').textContent = '';
    });
  }

  function use(p, stale) {
    D = shape(p);
    D.money = p.money !== false; // false for an ordinary setup link: the Sheet leaves prices and payments out
    if (window.CH_ADMIN && CH_ADMIN.navRole) CH_ADMIN.navRole(D.money); // P3-A: the Finances link, for admins and "Can see money" (tidiness: Code.gs decides)
    $('no-money-note').hidden = D.money;
    var seasons = Array.from(new Set(D.ferments.map(function (f) { return f.season; }))).sort(function (a, b) { return b - a; });
    if (!curSeason || (curSeason !== 'all' && seasons.indexOf(curSeason) < 0)) curSeason = seasons[0] || 'all';
    $('season').replaceChildren.apply($('season'), seasons.map(function (s) { return new Option('Season ' + s, s); }).concat([new Option('All seasons', 'all')]));
    $('season').value = curSeason;
    $('updated').textContent = (stale ? 'Offline copy · ' : 'Updated ') + new Date(p.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    draw();
  }

  function inSeason(f) { return curSeason === 'all' || f.season === curSeason; }

  /* ---------- drawing ---------- */
  var plural = function (n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); };
  var hrefOf = function (id) { return 'batch.html?f=' + encodeURIComponent(id); }; // app 1.42.0 (TRACE-2): a ferment's one page is its story page (the ID is text: 2.1 is not 2.10)
  /**
   * A table. cols: {h, k or f(r), n (number), nw, t, id, fill (one line, cut with … past its limit; takes the spare width only as the last column), grow (takes the spare width; wraps only when it must), bar, p2 (second line of the row on a phone), label (said before it there),
   * sort ('id' | 'num' | 'text': the heading sorts), v(r) (the raw value to sort by)}.
   * opts: hideEmpty; ownSort (the caller runs UI.sortable itself); noPages; label (the table's name for the pager); link(r) (the first cell is a real link to the record and the whole row opens it); attrs(r) (data- attributes of the row).
   */
  function table(t, cols, rows, opts) {
    opts = opts || {};
    var head = el('tr', {}, cols.map(function (c) {
      return el('th', { className: (c.n ? 'n' : '') + (c.bar ? ' bar-cell' : ''), 'data-sort': c.sort || null, text: c.h });
    }).concat(opts.link ? [el('th', { className: 'go' }, [el('span', { className: 'sr-only', text: 'Open' })])] : []));
    var body = el('tbody', {}, rows.map(function (r) {
      var href = opts.link ? opts.link(r) : '';
      var tr = el('tr', { className: href ? 'is-link' : '' });
      if (opts.attrs) { var a = opts.attrs(r); Object.keys(a).forEach(function (k) { tr.setAttribute(k, a[k]); }); }
      if (href) tr.addEventListener('click', function (ev) { if (!ev.target.closest('a, button, input, label, select')) tr.querySelector('a.rowlink').click(); }); // app 1.40.0: a compare box in the row is a control of its own
      cols.forEach(function (c, i) {
        var v = c.f ? c.f(r) : r[c.k];
        var td = el('td', { className: [c.n ? 'n' : '', c.nw ? 'nw' : '', c.t ? 't' : '', c.id ? 'id' : '', c.fill ? 'ell-fill' + (i === cols.length - 1 ? ' ell-last' : '') : '', c.grow ? 'grow' : '', c.bar ? 'bar-cell' : ''].filter(Boolean).join(' '),
          'data-p': c.p2 ? '2' : null, 'data-label': c.label || null, 'data-v': c.v ? (function (x) { return x == null ? '' : String(x); })(c.v(r)) : null });
        if (v instanceof Node) td.appendChild(v);
        else if (i === 0 && href) td.appendChild(el('a', { className: 'rowlink', href: href, text: v == null ? '' : String(v) }));
        else td.textContent = v == null ? '' : v;
        // No value yet shows a muted dash; a real 0 shows as 0 (see CH_ADMIN.none in admin.js)
        if (!(v instanceof Node) && td.textContent === '') CH_ADMIN.none(td);
        if (c.fill && td.textContent) td.title = td.textContent; // full list on hover; the cell shows one line
        tr.appendChild(td);
      });
      if (href) tr.appendChild(el('td', { className: 'go' }, [CH_ADMIN.icon('chevron-right', 18)]));
      return tr;
    }));
    t.replaceChildren(el('thead', {}, [head]), body);
    if (opts.hideEmpty) hideEmptyColumns(t, cols);
    // app 1.25.0: every table sorts by its marked headings (kept when it is drawn again) and pages past 25 rows (admin.js)
    if (!opts.ownSort && cols.some(function (c) { return c.sort; })) UI.sortable(t, { keep: true });
    if (!opts.noPages) UI.paged(t, { label: opts.label });
  }
  /** A column with no value in any row is hidden (a column of dashes says nothing). Never the first column. */
  function hideEmptyColumns(t, cols) {
    var rows = [].slice.call(t.tBodies[0].rows);
    if (!rows.length) return;
    cols.forEach(function (c, i) {
      if (i === 0) return;
      var empty = rows.every(function (r) { return r.cells[i].classList.contains('none'); });
      if (!empty) return;
      t.tHead.rows[0].cells[i].hidden = true;
      rows.forEach(function (r) { r.cells[i].hidden = true; });
    });
  }
  /**
   * One figure of a stat strip (ui.css .statstrip): label, figure, one line of context. No value shows the muted dash; a real 0 is
   * shown as 0 and muted (o.zero). o: {dot (a stage's colour), href (the label links to the list behind it), vs (a second line), zero}.
   */
  function stat(label, value, unit, note, o) {
    o = o || {};
    var blank = value == null || value === '' || value === '–';
    var v = el('span', { className: 'stat-v' }, blank ? [] : [String(value), unit ? el('small', { text: unit }) : null, o.mark ? ' ' : null, o.mark || null]); // o.mark (app 1.40.0): a reading's High or Low badge, on the number's line
    if (blank) CH_ADMIN.none(v);
    return el('li', { className: o.zero ? 'is-zero' : '' }, [
      el('span', { className: 'stat-l' }, [o.dot ? el('i', { className: 'dot ' + o.dot }) : null, o.href ? el('a', { href: o.href, text: label }) : label]),
      v,
      note ? el('span', { className: 'stat-n', text: note }) : null,
      o.vs ? el('span', { className: 'stat-n vs', text: o.vs }) : null,
    ]);
  }

  /*
   * The views: Home (#now), Stock, Season, Ferments, Roasting, Making and Trace. One shows at a
   * time and the choice is kept in the address. On a laptop the sidebar chooses (admin.js presses these tabs); on a phone or tablet the
   * strip under the title does. Roasting and Making only show once a roast / a batch exists, and only while their area is on (see draw).
   */
  var VIEWS = ['now', 'stock', 'ferments', 'roasting', 'making', 'batches', 'season']; // 1.24.0: now, then the order the cocoa moves, then the season's trends
  var offered = function (v) { return VIEWS.indexOf(v) >= 0 && !$('tab-' + v).hidden; };
  var view = 'now';
  function showView(name, noDraw) {
    if (!offered(name)) name = 'now';
    if (name !== 'season') picked = null;
    if (name !== 'stock') stageSel = null;
    view = name;
    $('content').setAttribute('data-at', name);
    VIEWS.forEach(function (v) {
      $('view-' + v).hidden = v !== name;
      var t = $('tab-' + v);
      t.setAttribute('aria-selected', v === name ? 'true' : 'false'); t.tabIndex = v === name ? 0 : -1;
    });
    var strip = $('dash-tabs'), cur = $('tab-' + name); // a phone's strip scrolls sideways: keep the chosen view showing in it
    if (strip.scrollWidth > strip.clientWidth) strip.scrollLeft = Math.max(0, cur.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2);
    try { history.replaceState(null, '', location.pathname + location.search + '#' + (ADDR[name] || name) + (picked ? '/' + encodeURIComponent(picked) : stageSel ? '/' + stageSel : '')); } catch (e) { /* ignore */ }
    if (!noDraw) draw(); // charts are sized from their box, so they are drawn once their view is showing
  }
  /** The view (and ferment) an address names, or null. A ferment's ID is taken as text, exactly as written. */
  function readAddress(hash) {
    var m = String(hash || '').match(/^#(now|stock|inventory|season|ferments|roasting|making|batches|trace)(?:\/(.+))?$/);
    if (!m) return null;
    if (m[1] === 'inventory') m[1] = 'stock';
    if (m[1] === 'trace') m[1] = 'batches'; // app 1.40.0: Trace is the Batches view renamed; #batches stays its address
    var id = null;
    if ((m[1] === 'ferments' || m[1] === 'season') && m[2]) { try { id = decodeURIComponent(m[2]); } catch (e) { id = m[2]; } }
    return { view: m[1], rec: m[1] === 'ferments' ? id : null, pick: m[1] === 'season' ? id : null, stage: m[1] === 'stock' && /^[a-z]+$/.test(m[2] || '') ? m[2] : null };
  }
  /** Opens one ferment's page: its story page (app 1.42.0). A real change of address, so the browser's Back button returns to where you were. */
  function pick(id) {
    if (!id || !offered('ferments')) return; // 2.3.0: Fermentation is switched off: no ferment pages to open
    location.href = hrefOf(id);
  }
  /** app 1.42.0 (TRACE-2 3.8): the old ferment page's address (#ferments/<id>) replaces itself with the story page, so Back skips it. */
  function toStory(id) { try { location.replace(hrefOf(id)); } catch (e) { location.href = hrefOf(id); } }
  /**
   * Season: narrows the page to one ferment, or (no id) goes back to the whole season. A real change of address (#season/<id>), so
   * Back steps through what was looked at and the link can be shared. Picking the picked ferment again lets go of it.
   */
  function select(id) {
    if (id && id === picked) id = null;
    var to = '#season' + (id ? '/' + encodeURIComponent(id) : '');
    if (location.hash !== to) location.hash = to;
  }
  function route() {
    var a = readAddress(location.hash);
    if (!a) return;
    if (a.rec) { toStory(a.rec); return; }
    var stay = (view === 'season' && a.view === 'season') || (view === 'stock' && a.view === 'stock'); // picking a ferment on Season, or a stage on Inventory, keeps the page where it is
    stageSel = a.view === 'stock' ? a.stage : null;
    if (a.view === 'season') { picked = a.pick; if (picked) sel = picked; }
    wantRoasting = a.view === 'roasting' && !offered('roasting'); wantMaking = a.view === 'making' && !offered('making'); wantBatches = a.view === 'batches' && !offered('batches');
    showView(a.view);
    if (stay) return;
    window.scrollTo(0, 0);
  }

  /* ---------- charts ---------- */
  var axisStyle = function (g) {
    g.attr('font-size', null).attr('font-family', null);
    g.selectAll('text').attr('fill', 'var(--text-3)').style('font-size', '12px');
    g.selectAll('.domain').remove();
    g.selectAll('line').attr('stroke', 'var(--chart-grid)');
  };
  function tipFor(box) {
    var t = box.querySelector('.tip');
    if (!t) { t = el('div', { className: 'tip' }); t.hidden = true; }
    return t;
  }
  function showTip(box, tip, ev, head, lines) {
    tip.replaceChildren(el('div', { className: 'h', text: head }));
    lines.filter(Boolean).forEach(function (l) { tip.appendChild(el('div', { text: l })); });
    tip.hidden = false;
    var r = box.getBoundingClientRect();
    var x = ev.clientX - r.left + 12, y = ev.clientY - r.top + 12;
    if (x + tip.offsetWidth > r.width) x = Math.max(0, ev.clientX - r.left - tip.offsetWidth - 12);
    if (y + tip.offsetHeight > r.height) y = Math.max(0, ev.clientY - r.top - tip.offsetHeight - 12);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  /** A chart with nothing to draw yet: one plain sentence, not empty axes. */
  function noChart(box, text) { box.classList.add('is-none'); box.replaceChildren(el('p', { className: 'chart-none', text: text })); }
  function chartIn(box, svg, tip) { box.classList.remove('is-none'); box.replaceChildren(svg.node(), tip); }
  var chartW = function (box) { return Math.max(300, box.clientWidth); };

  function drawYield(fs, seasonYield) {
    var box = $('yield-chart');
    var rows = fs.filter(function (f) { return f.yield_pct != null; }).sort(function (a, b) { return idKey(a.id) - idKey(b.id); });
    if (!rows.length) { noChart(box, 'No finished ferments yet.'); return; }
    var w = chartW(box), h = 240, m = { t: 12, r: 12, b: 26, l: 36 };
    var x = d3.scaleBand(rows.map(function (r) { return r.id; }), [m.l, w - m.r]).padding(0.25);
    var y = d3.scaleLinear([0, 50], [h - m.b, m.t]);
    var svg = d3.create('svg').attr('width', '100%').attr('viewBox', '0 0 ' + w + ' ' + h).attr('role', 'group').attr('aria-label', 'Yield by ferment. Arrow keys move between ferments, Enter picks one, Escape goes back to the whole season.');
    svg.append('g').attr('transform', 'translate(' + m.l + ',0)').call(d3.axisLeft(y).tickValues([0, 10, 20, 30, 40, 50]).tickFormat(function (v) { return v + '%'; }).tickSize(-(w - m.l - m.r))).call(axisStyle);
    var step = Math.ceil(30 / Math.max(1, x.step()));
    svg.append('g').attr('transform', 'translate(0,' + (h - m.b) + ')').call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(function (d, i) { return i % step === 0 ? d : ''; })).call(axisStyle);
    var tip = tipFor(box), bw = Math.min(x.bandwidth(), 48);
    var on = rows.some(function (r) { return r.id === sel; }) ? sel : rows[rows.length - 1].id; // pl2: the picked ferment, or the newest one with a yield, so one bar is always in colour
    // 1.22.2: a bar is a button. A click (or Enter) picks its ferment and stays on Season; one bar is in the Tab order and the arrow keys move along them.
    var bars = svg.append('g').selectAll('rect').data(rows).join('rect')
      .attr('x', function (d) { return x(d.id) + (x.bandwidth() - bw) / 2; }).attr('width', bw).attr('y', function (d) { return y(d.yield_pct); })
      .attr('height', function (d) { return y(0) - y(d.yield_pct); }).attr('rx', 2)
      .attr('fill', function (d) { return d.id === on ? 'var(--chart-1)' : 'var(--chart-bar)'; }).style('cursor', 'pointer')
      .attr('class', 'bar').attr('data-id', function (d) { return d.id; }).attr('role', 'button').attr('tabindex', function (d) { return d.id === on ? 0 : -1; })
      .attr('aria-pressed', function (d) { return d.id === picked ? 'true' : 'false'; })
      .attr('aria-label', function (d) { return 'Ferment ' + d.id + ', yield ' + pct(d.yield_pct); })
      .on('click', function (ev, d) { pickFocus = document.activeElement === this; select(d.id); })
      .on('keydown', function (ev, d) {
        var i = rows.indexOf(d), to = ev.key === 'ArrowRight' ? i + 1 : ev.key === 'ArrowLeft' ? i - 1 : ev.key === 'Home' ? 0 : ev.key === 'End' ? rows.length - 1 : null;
        if (to !== null) { ev.preventDefault(); var n = bars.nodes()[Math.max(0, Math.min(rows.length - 1, to))]; bars.attr('tabindex', -1); n.setAttribute('tabindex', 0); n.focus(); return; }
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pickFocus = true; select(d.id); }
        else if (ev.key === 'Escape' && picked) { ev.stopPropagation(); pickFocus = true; select(null); }
      })
      .on('mousemove', function (ev, d) { showTip(box, tip, ev, 'Ferment ' + d.id + ' · ' + short(d.load_date), ['Yield ' + pct(d.yield_pct), fmt(d.wet_lbs) + ' lbs wet → ' + fmt(d.dry_lbs) + ' lbs dry', d.farms]); })
      .on('mouseleave', function () { tip.hidden = true; });
    if (seasonYield != null) {
      var yy = y(seasonYield);
      svg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', yy).attr('y2', yy).attr('stroke', 'var(--text-3)').attr('stroke-dasharray', '4 4').attr('pointer-events', 'none');
      // The label sits over the bars: full-strength text with a halo in the card's colour, so it reads against any bar.
      svg.append('text').attr('x', w - m.r).attr('y', yy - 7).attr('text-anchor', 'end').attr('fill', 'var(--text)')
        .attr('stroke', 'var(--surface)').attr('stroke-width', 5).attr('stroke-linejoin', 'round').attr('paint-order', 'stroke')
        .style('font-size', '12px').style('font-weight', '600').attr('pointer-events', 'none').text('Season ' + pct(seasonYield));
    }
    chartIn(box, svg, tip);
    if (pickFocus) { pickFocus = false; var back = bars.filter(function (d) { return d.id === on; }).node(); if (back) back.focus({ preventScroll: true }); }
  }

  function drawTemps(checks, ids) {
    var box = $('temp-chart');
    var pts = checks.filter(function (c) { return c.centre_avg != null && c.day != null && ids.indexOf(c.ferment) >= 0; });
    if (!pts.length) { noChart(box, 'No centre temperatures logged yet.'); legendOf(box, []); return; }
    var w = chartW(box), h = 240, m = { t: 12, r: 48, b: 30, l: 36 };
    var ax = CH_MODEL.dayAxis(pts.map(function (c) { return c.day; }), { least: 0, room: w < 500 ? 4 : 8 }); // starts at the first day with a reading
    var x = d3.scaleLinear([ax.lo, ax.hi], [m.l, w - m.r]);
    var y = d3.scaleLinear([25, 56], [h - m.b, m.t]);
    var svg = d3.create('svg').attr('width', '100%').attr('viewBox', '0 0 ' + w + ' ' + h).attr('role', 'img').attr('aria-label', 'Centre temperature by day');
    svg.append('g').attr('transform', 'translate(' + m.l + ',0)').call(d3.axisLeft(y).ticks(5).tickFormat(function (v) { return v + '°'; }).tickSize(-(w - m.l - m.r))).call(axisStyle);
    svg.append('g').attr('transform', 'translate(0,' + (h - m.b) + ')').call(d3.axisBottom(x).tickValues(ax.ticks).tickFormat(function (v) { return 'Day ' + v; }).tickSize(0).tickPadding(8)).call(axisStyle);
    var said = rangeLayers(svg, x, y, m.l, w - m.r, usualCurve('temp', null), rangeOf('peak_centre')); // app 1.40.0: behind the lines
    var groups = d3.groups(pts, function (c) { return c.ferment; }).map(function (g) { return [g[0], g[1].sort(function (a, b) { return a.day - b.day; })]; });
    // pl2: the picked ferment, or the newest one with readings, so one line is always in colour
    var lit = groups.some(function (g) { return g[0] === sel; }) ? sel : groups.slice().sort(function (a, b) { return idKey(a[0]) - idKey(b[0]); })[groups.length - 1][0];
    groups.sort(function (a, b) { return (a[0] === lit) - (b[0] === lit); });
    var line = d3.line().x(function (c) { return x(c.day); }).y(function (c) { return y(c.centre_avg); });
    var tip = tipFor(box);
    groups.forEach(function (g) {
      var on = g[0] === lit;
      svg.append('path').attr('d', line(g[1])).attr('fill', 'none').attr('stroke', on ? 'var(--chart-1)' : 'var(--chart-muted)')
        .attr('stroke-width', on ? 2 : 1.25).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
      if (on) {
        svg.append('g').selectAll('circle').data(g[1]).join('circle').attr('cx', function (c) { return x(c.day); }).attr('cy', function (c) { return y(c.centre_avg); }).attr('r', 3).attr('fill', 'var(--chart-1)');
        var last = g[1][g[1].length - 1];
        svg.append('text').attr('x', x(last.day) + 8).attr('y', y(last.centre_avg) + 4).attr('fill', 'var(--text)').style('font-size', '12px').text(g[0]);
      }
    });
    svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', function (c) { return x(c.day); }).attr('cy', function (c) { return y(c.centre_avg); })
      .attr('r', 7).attr('fill', 'transparent').style('cursor', 'pointer')
      .on('click', function (ev, c) { select(c.ferment); })
      .on('mousemove', function (ev, c) { showTip(box, tip, ev, 'Ferment ' + c.ferment + ' · day ' + c.day, ['Centre avg ' + fmt1(c.centre_avg) + ' °C', c.stage + (c.turn ? ' ' + c.turn : '') + ' · ' + short(c.date)]); })
      .on('mouseleave', function () { tip.hidden = true; });
    chartIn(box, svg, tip);
    legendOf(box, said);
  }

  /* ---------- Home: where the beans are, as one strip in the order of the work ---------- */
  var placeWord = function () { return CONF.shipTo ? 'At ' + CONF.shipTo : 'Arrived'; }; // where packages are shipped to (Company settings)
  var lbs0 = function (v, f) { return v ? f(v) : '0'; }; // a real zero is "0", never "0.0" and never a dash
  /** The stages, each {key, area, dot, label, lbs (text), zero, unit, n (how many), note, href}. Worked out by docs/model.js, never kept as a count. */
  function stages(inv) {
    var rst = inv.roasting, mk = inv.making;
    var to = function (v, key) { return '#inventory/' + key; }; // 1.24.0: every stage opens its own contents on Inventory
    // what each stage's lbs are a weight OF (Inventory's "Counted as"): said from what is actually weighed at that step
    var COUNTED = { fermenting: 'wet beans, as delivered', drying: 'wet beans, as delivered', bagged: 'dry beans', roasted: 'roasted beans, not yet winnowed (beans in, where not weighed after roasting)', nibs: 'nibs, not yet packed',
      packed: 'nibs, in packages', local: 'nibs, left in packages kept for local use', shipped: 'nibs, in packages', arrived: 'nibs, left in checked-in packages', batches: 'nibs, used so far' };
    var s = function (key, area, dot, label, v, f, unit, n, note, href) { return { key: key, area: area, dot: dot, label: label, counted: COUNTED[key], lbs: lbs0(v, f), zero: !v, unit: unit, n: n, note: note || '', href: href }; };
    return [
      s('fermenting', 'fermentation', 's-ferm', 'Fermenting', inv.fermenting.wet, lbsF, 'wet', plural(inv.fermenting.n, 'ferment'), '', '#inventory/fermenting'),
      s('drying', 'fermentation', 's-dry', 'Drying', inv.drying.wet, lbsF, 'wet', plural(inv.drying.n, 'ferment'), inv.drying.n ? 'About ' + lbsF(inv.drying.expected_dry) + ' lbs dry to expect, at ' + fmt1(inv.yield) + '% yield' : '', '#inventory/drying'),
      s('bagged', 'fermentation', 's-bag', 'Bagged', inv.bagged.dry, lbsF, 'dry', plural(inv.bagged.n, 'ferment'),
        [inv.bagged.bags ? plural(inv.bagged.bags, 'bag') : '', inv.bagged.roasted ? lbsF(inv.bagged.roasted) + ' lbs roasted so far' : ''].filter(Boolean).join(' · '), '#inventory/bagged'),
      s('roasted', 'roasting', 's-roast', 'Roasted', rst.roasted_waiting.lbs, lbsF, 'to winnow', plural(rst.roasted_waiting.n, 'roast'), '', to('roasting', 'roasted')),
      s('nibs', 'roasting', 's-roast', 'Nibs', rst.nibs_waiting.lbs, lbsF, 'to pack', plural(rst.nibs_waiting.n, 'roast'), '', to('roasting', 'nibs')),
      s('packed', 'roasting', 's-roast', 'Packed', rst.packed.lbs, lbsF, 'nibs', plural(rst.packed.n, 'package'), rst.packed.shell_lbs ? lbsF(rst.packed.shell_lbs) + ' lbs shells' : '', to('roasting', 'packed')),
      rst.local && rst.local.n ? s('local', 'roasting', 's-roast', 'Kept for local use', rst.local.lbs, lbsF, 'nibs', plural(rst.local.n, 'package'), rst.local.shell_lbs ? lbsF(rst.local.shell_lbs) + ' lbs shells' : '', to('roasting', 'local')) : null, // P2-F: only when there is any
      s('shipped', 'roasting', 's-roast', 'Shipped', rst.shipped.lbs, lbsF, 'nibs', plural(rst.shipped.n, 'package'), plural(rst.shipped.shipments, 'shipment'), to('roasting', 'shipped')),
      // what arrived and was not yet used in a batch (stage 3); counted here instead of "Shipped" once checked in
      s('arrived', 'making', 's-making', placeWord(), mk.lbs, lbsF, 'nibs', plural(mk.n, 'package'), ['Arrived, not used up', mk.shell_lbs ? lbsF(mk.shell_lbs) + ' lbs shells' : ''].filter(Boolean).join(' · '), to('making', 'arrived')),
      // the same lbs of nibs as the batches add up to (shells apart); a package used but never checked in is said, not hidden
      s('batches', 'making', 's-making', 'In batches', mk.used.lbs, lbsF, 'nibs', mk.used.batches + (mk.used.batches === 1 ? ' batch' : ' batches'),
        [mk.open_batches + ' not finished', mk.used.shell_lbs ? lbsF(mk.used.shell_lbs) + ' lbs shells' : '',
          mk.flags.used_not_checked_in.length ? plural(mk.flags.used_not_checked_in.length, 'package') + ' used but never checked in: ' + mk.flags.used_not_checked_in.join(', ') : ''].filter(Boolean).join(' · '), to('making', 'batches')),
    ].filter(Boolean);
  }
  /** A view with nothing logged yet (Roasting, Making, Batches): one sentence in place of empty tables and charts. */
  function emptyView(name, empty, title, hint) {
    var box = $('view-' + name), note = box.querySelector(':scope > .view-empty');
    [].forEach.call(box.children, function (c) { if (c !== note) c.classList.toggle('is-hidden-empty', !!empty); });
    if (!empty) { if (note) note.remove(); return; }
    if (!note) { note = el('div', { className: 'view-empty tablebox' }); box.insertBefore(note, box.firstChild); }
    note.replaceChildren(UI.empty(title, hint));
  }
  /**
   * Inventory: what is in the stage that was picked (#inventory/<stage>), under the table of stages. model.js stageItems() lists it,
   * and its lbs add up to the stage's own figure. A ferment, package or batch opens its own page.
   */
  // P2-A: a roast (and its packages) can hold beans from several ferments: "3.4, 3.5", and the row opens the first
  var fermentsOf = function (r) { return (r.ferments && r.ferments.length ? r.ferments : [r.ferment]).filter(Boolean); };
  var fermentCol = { h: 'Ferment', p2: 1, sort: 'id', v: function (r) { return fermentsOf(r)[0] || ''; }, f: function (r) { return fermentsOf(r).join(', '); } };
  var STAGE_COLS = {
    ferment: function (key) { return [{ h: 'Ferment', k: 'id', id: 1, sort: 'id' }, { h: 'Farms', fill: 1, f: function (r) { var x = D.ferments.filter(function (y) { return y.id === r.id; })[0]; return x ? x.farms : ''; } },
      { h: key === 'bagged' ? 'Bagged on' : key === 'drying' ? 'Unloaded' : 'Loaded', nw: 1, p2: 1, f: function (r) { return short(key === 'bagged' ? r.bagged_date : key === 'drying' ? r.unload_date : r.load_date); } },
      { h: key === 'bagged' ? 'Left to roast (lbs)' : 'Wet lbs', n: 1, p2: 1, label: '·', sort: 'num', v: function (r) { return r.lbs; }, f: function (r) { return lbsF(r.lbs); } }]; },
    roast: function (key) { return [{ h: 'Roast', k: 'id', id: 1, sort: 'id' }, fermentCol, { h: key === 'nibs' ? 'Winnowed' : 'Roasted', nw: 1, sort: 'text', v: function (r) { return r.date; }, f: function (r) { return short(r.date); } },
      { h: key === 'nibs' ? 'Nibs to pack (lbs)' : 'Lbs', n: 1, p2: 1, label: '·', sort: 'num', v: function (r) { return r.lbs; }, f: function (r) { return lbsF(r.lbs); } },
      key === 'roasted' ? { h: 'Weight is', f: function (r) { return r.weighed ? 'roasted beans' : 'beans in (not weighed after roasting)'; } } : null].filter(Boolean); },
    package: function (key) { return [{ h: 'Package', k: 'id', id: 1, sort: 'id' }, fermentCol, { h: 'Roast', k: 'roast', sort: 'id' }, key === 'shipped' ? { h: 'Shipment', k: 'shipment', sort: 'id' } : null,
      { h: key === 'arrived' ? 'Arrived' : 'Packed', nw: 1, sort: 'text', v: function (r) { return r.date; }, f: function (r) { return short(r.date); } }, { h: key === 'arrived' || key === 'local' ? 'Nibs left (lbs)' : 'Nibs (lbs)', n: 1, p2: 1, label: '·', sort: 'num', v: function (r) { return r.lbs; }, f: function (r) { return lbsF(r.lbs); } }].filter(Boolean); },
    batch: function () { return [{ h: 'Batch', k: 'id', id: 1, sort: 'id' }, { h: 'Product', k: 'product', p2: 1, sort: 'text' }, { h: 'Started', nw: 1, sort: 'text', v: function (r) { return r.date; }, f: function (r) { return short(r.date); } },
      { h: 'Status', sort: 'text', f: function (r) { return r.finished ? 'Finished' : 'In progress'; } }, { h: 'Nibs used (lbs)', n: 1, p2: 1, label: '·', sort: 'num', v: function (r) { return r.lbs; }, f: function (r) { return lbsF(r.lbs); } }]; },
  };
  function drawStage(inv, rows) {
    var box = $('stage-sec'), st = stageSel ? rows.filter(function (r) { return r.key === stageSel; })[0] : null;
    if (stageSel && !st) { stageSel = null; try { history.replaceState(null, '', location.pathname + location.search + '#inventory'); } catch (e) { /* ignore */ } }
    box.hidden = !st;
    $('live-card').classList.toggle('is-hidden-empty', !!st); $('bags-sec').classList.toggle('is-hidden-empty', !!st); // the stage's own list takes their place
    if (!st) return;
    var items = (CH_MODEL.stageItems(inv)[st.key] || []).slice().sort(function (a, b) { return a.id < b.id ? 1 : a.id > b.id ? -1 : 0; });
    $('stage-h').replaceChildren(el('i', { className: 'dot ' + st.dot }), st.label);
    $('stage-sum').textContent = st.lbs + ' lbs · ' + st.n;
    var kind = items.length ? items[0].kind : '';
    var link = { ferment: function (r) { return offered('ferments') ? hrefOf(r.id) : ''; }, roast: function (r) { return fermentsOf(r).length ? 'batch.html?f=' + encodeURIComponent(fermentsOf(r)[0]) : ''; },
      'package': function (r) { return 'batch.html?p=' + encodeURIComponent(r.id); }, batch: function (r) { return 'batch.html?c=' + encodeURIComponent(r.id); } }[kind];
    $('stage-table').closest('.table-wrap').hidden = !items.length; $('stage-none').hidden = !!items.length;
    $('stage-none').textContent = 'Nothing in this stage now.';
    if ($('stage-table').__stage !== st.key) { $('stage-table').__sort = null; $('stage-table').__stage = st.key; } // another stage: its own order and first page
    if (items.length) table($('stage-table'), STAGE_COLS[kind](st.key), items, { link: link, label: st.label });
  }
  /** Season: "Through the stages". model.js seasonFlow() gives the lbs and each yield with what it is of; a dash where it cannot be said. */
  function drawFlow() {
    var sec = $('flow-sec');
    if (!sec) return;
    var show = areaOn('roasting') || areaOn('making');
    sec.hidden = !show;
    if (!show) return;
    var x = CH_MODEL.seasonFlow(D.tabs, curSeason);
    var lb = function (v) { return v == null ? '' : lbsF(v); }, n = function (c, one) { return plural(c, one); };
    var rows = [
      { step: 'Wet beans delivered', lbs: lb(x.wet), pct: '', of: n(x.ferments, 'ferment') },
      { step: 'Dry beans', lbs: x.finished ? lb(x.dry) : '', pct: pct(x.dry_pct), of: x.finished ? 'dry lbs ÷ wet lbs, ' + n(x.finished, 'finished ferment') : 'no ferment finished yet' },
      { step: 'Into the roaster', lbs: x.roasts ? lb(x.beans_in, fmt1) : '', pct: '', of: x.roasts ? n(x.roasts, 'roast') : '' },
      { step: 'Roasted beans', lbs: lb(x.roasted_out, fmt1), pct: pct(x.roast_pct), of: x.roasts ? (x.weighed_roasts ? 'roasted lbs ÷ beans in, ' + x.weighed_roasts + ' of ' + n(x.roasts, 'roast') + ' weighed after roasting' : 'no roast weighed after roasting') : '' },
      { step: 'Nibs', lbs: lb(x.nibs, fmt1), pct: pct(x.nib_pct), of: x.roasts ? (x.winnowed_roasts ? 'nib lbs ÷ beans in, ' + x.winnowed_roasts + ' of ' + n(x.roasts, 'roast') + ' winnowed' : 'no roast winnowed yet') : '' },
      { step: 'Packed', lbs: x.packages ? lb(x.packed, fmt1) : '', pct: '', of: x.packages ? n(x.packages, 'package') + ' of nibs' : '' },
      { step: 'Shipped', lbs: x.packages ? lb(x.shipped, fmt1) : '', pct: '', of: '' },
      areaOn('making') ? { step: placeWord(), lbs: x.packages ? lb(x.arrived, fmt1) : '', pct: '', of: x.packages ? 'weight at check-in' : '' } : null,
      areaOn('making') ? { step: 'Used in batches', lbs: x.packages ? lb(x.used, fmt1) : '', pct: '', of: '' } : null,
    ].filter(Boolean);
    table($('flow-table'), [{ h: 'Step', k: 'step' }, { h: 'Lbs', k: 'lbs', n: 1 }, { h: 'Yield', k: 'pct', n: 1 }, { h: 'Yield is', k: 'of', t: 1 }], rows, {});
  }
  function drawStock() {
    var inv = CH_MODEL.inventory(D.tabs, { season: D.current_season });
    var shown = CH_MODEL.stockShown(inv, areaOn); // 2.3.0: an area that is off keeps its figures only while they are not all zero
    var rst = inv.roasting, mk = inv.making;
    // 1.24.0: every stage of a work area that is switched on shows from day one, a real 0 as a muted 0, so the whole pipeline is always in view
    var has = { fermentation: shown.fermentation, roasting: shown.roasting, making: shown.making };
    var all = stages(inv);
    var group = function (id, area) {
      var box = $(id), mine = all.filter(function (s) { return s.area === area; });
      box.hidden = !has[area];
      box.style.setProperty('--n', String(mine.length));
      box.replaceChildren.apply(box, box.hidden ? [] : mine.map(function (s) {
        return stat(s.label, s.lbs, 'lbs', s.unit + ' · ' + s.n, { dot: s.dot, href: s.href, zero: s.zero }); // 1.22.2: the unit sits beside the figure
      }));
    };
    group('stock', 'fermentation'); group('stock-roast', 'roasting'); group('stock-making', 'making');
    $('flow-wait').replaceChildren();

    // the Stock view: the same stages with their detail, what is in progress, and the bagged ferments waiting to roast
    var rows = all.filter(function (s) { return has[s.area]; });
    table($('stock-stages'), [
      { h: 'Stage', f: function (r) { return el('a', { className: 'stage-name', href: '#inventory/' + r.key, 'aria-current': stageSel === r.key ? 'true' : null }, [el('i', { className: 'dot ' + r.dot }), r.label]); } },
      { h: 'Lbs', n: 1, f: function (r) { return r.lbs; } }, { h: 'Counted as', k: 'counted' },
      { h: 'How many', k: 'n' }, { h: 'Note', k: 'note', t: 1 },
    ], rows, { hideEmpty: true, attrs: function (r) { return { 'class': (r.zero ? 'is-zero' : '') + (stageSel === r.key ? ' is-picked' : ''), 'data-stage': r.key }; } });
    drawStage(inv, rows);
    // 1.22.2: said only when it changes how a figure reads (the season is in the line under the title)
    $('stock-note').textContent = rst.n ? 'Bagged counts what is left to roast: the weight bagged, less what has gone into the roaster.' : '';
    $('stock-note').hidden = !rst.n;
    var today = todayIso();
    $('bags-sec').hidden = !shown.fermentation;
    table($('stock-bags'), [
      { h: 'Ferment', k: 'id', id: 1, sort: 'id' }, { h: 'Bagged on', nw: 1, p2: 1, label: 'Bagged', sort: 'text', v: function (r) { return r.bagged_date; }, f: function (r) { return short(r.bagged_date); } },
      { h: 'Days since bagging', n: 1, sort: 'num', v: function (r) { return r.bagged_date ? daysBetween(r.bagged_date, today) : ''; }, f: function (r) { return r.bagged_date ? txt(daysBetween(r.bagged_date, today)) : ''; } },
      { h: inv.bagged.roasted ? 'Left to roast' : 'Dry lbs', n: 1, p2: 1, label: inv.bagged.roasted ? '· left to roast' : '· dry', sort: 'num', v: function (r) { return inv.bagged.roasted ? r.left : r.dry; }, f: function (r) { var v = inv.bagged.roasted ? r.left : r.dry; return v != null ? fmt(v) : ''; } },
      inv.bagged.roasted ? { h: 'Bagged lbs', n: 1, sort: 'num', v: function (r) { return r.dry; }, f: function (r) { return r.dry != null ? fmt(r.dry) : ''; } } : null,
      { h: 'Bags', n: 1, sort: 'num', v: function (r) { return r.bags; }, f: function (r) { return r.bags != null ? String(r.bags) : ''; } }, { h: 'Marked as', f: function (r) { var m = String(r.labels == null ? '' : r.labels).trim(); return m && m !== r.id ? el('span', { className: 'note', text: m }) : ''; } } /* 1.24.1: only when the bags are marked with something other than the ferment's own ID */,
    ].filter(Boolean), inv.bagged.ferments.slice().sort(function (a, b) { return idKey(b.id) - idKey(a.id); }), { hideEmpty: true, label: 'Bagged ferments', link: offered('ferments') ? function (r) { return hrefOf(r.id); } : null });
    $('bags-h').textContent = areaOn('roasting') ? 'Bagged, waiting to roast' : 'Bagged'; // 1.22.2: "in store" is retired (decisions.md)
    $('bags-count').textContent = inv.bagged.n ? plural(inv.bagged.n, 'ferment') + ' · ' + fmt(inv.bagged.dry) + ' lbs' : '';
    $('stock-bags').closest('.table-wrap').hidden = !inv.bagged.n;
    $('bags-none').hidden = !!inv.bagged.n;
    $('bags-none').textContent = inv.fermenting.n || inv.drying.n ? 'No bagged ferments this season.' : 'No ferments this season.';
    return inv;
  }

  /** Ferments not yet bagged, newest first (the Stock view). A check that looks overdue is said in the amber pill; Home lists it too. */
  function drawLive(open) {
    var today = todayIso();
    $('live-card').hidden = !open.length;
    var rows = open.slice().sort(function (a, b) { return idKey(b.id) - idKey(a.id); }).map(function (f) {
      var drying = !!f.unload_date;
      var lastC = D.checks.filter(function (c) { return c.ferment === f.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; })[0];
      var lastD = D.drying.filter(function (d) { return d.ferment === f.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; })[0];
      var last = drying ? (lastD || lastC) : lastC;
      var lastDate = last ? last.date : (drying ? f.unload_date : f.load_date);
      // first turn is usually ~2 days after loading; drying is checked daily
      var stale = daysBetween(lastDate, today) > (drying ? 1 : 2);
      var detail = !last ? 'No checks yet' : last.centre_avg != null && on('ferment_check', 'centre') ? 'Centre ' + fmt1(last.centre_avg) + ' °C' + (last.colour ? ' · ' + last.colour : '') : last.dryness || last.note || 'Checked';
      var lastNote = last ? (last.notes || last.note || '') : '';
      return { id: f.id, f: f, stage: (drying ? 'Drying' : 'Fermenting') + ' · day ' + daysBetween(drying ? f.unload_date : f.load_date, today), stale: stale,
        last: last ? short(lastDate) + ' · ' + detail + (stale ? ' (nothing since)' : '') : detail + (stale ? ' since ' + short(lastDate) : ''),
        probs: Array.from(new Set(D.checks.filter(function (c) { return c.ferment === f.id && c.problems; }).map(function (c) { return c.problems; }).join(', ').split(', ').filter(Boolean))).join(', '),
        note: lastNote.length > 90 ? lastNote.slice(0, 88) + '…' : lastNote };
    });
    table($('live'), [
      { h: 'Ferment', k: 'id', id: 1, sort: 'id' }, { h: 'Stage', p2: 1, sort: 'text', v: function (r) { return r.stage; }, f: function (r) { return UI.pill(r.stale ? 'warn' : 'info', r.stage); } },
      { h: 'Wet lbs', n: 1, sort: 'num', v: function (r) { return r.f.wet_lbs || 0; }, f: function (r) { return fmt(r.f.wet_lbs || 0); } }, { h: 'Farms', t: 1, f: function (r) { return r.f.farms; } },
      { h: 'Last check', k: 'last', grow: 1, p2: 1 }, // 1.22.2: the long text takes the spare width, so it sits on one line where there is room
      { h: 'Problems', k: 'probs', t: 1 }, { h: 'Last note', k: 'note', t: 1 },
    ], rows, { hideEmpty: true, label: 'Ferments in progress', link: offered('ferments') ? function (r) { return hrefOf(r.id); } : null });
  }

  // Money columns only when the Sheet sent prices (admins and people who can see money); "Paid to" too.
  function noMoney(c) { return D.money || !(c.money || c.k === 'paid_to'); }

  /*
   * Usual ranges (app 1.40.0, NEXT-UX 2.6), the same rules as the record pages (batch.js): a reading outside its range gets a word
   * beside it, never colour alone: "High" or "Low" (.badge.warn). In range shows nothing. A reading whose questions are all switched
   * off gets nothing. The two guessed defaults (peak centre, days fermenting: ranges.js INFO guess) count only once an admin saved a
   * range for them (CH_CONFIG.rangeSaved); until then an admin sees "Above suggested" / "Below suggested" (.badge.plain) and nobody
   * gets a Needs attention row for them. Final moisture follows Target moisture (ranges.js moistureRange).
   */
  var R = window.CH_RANGES || null;
  function rangeOf(key) {
    if (!R || !D) return null;
    if (key === 'final_moisture') return { range: R.moistureRange(D.target_moisture_low, D.target_moisture), unit: '%', guess: false };
    var info = R.INFO[key];
    if (!info || !CONF.range) return null;
    if (CONF.fieldOn && info.questions.every(function (q) { return CONF.fieldOn(q[0], q[1]) === false; })) return null;
    var r = CONF.range(key), guess = !!info.guess && !(CONF.rangeSaved && CONF.rangeSaved(key));
    if (!r || (guess && !D.admin)) return null;
    return { range: r, unit: R.unitOf(key), guess: guess };
  }
  /** The badge for one reading, or null in range (or with no range or no number). */
  function mark(key, value) {
    var o = rangeOf(key), v = o ? R.judge(key, value, o.range) : 'unknown';
    if (v !== 'low' && v !== 'high') return null;
    var range = R.text(o.range, o.unit);
    if (o.guess) return el('span', { className: 'badge plain range-mark', 'data-range': key, title: 'Suggested range ' + range + '. Set a usual range in Settings.', text: v === 'high' ? 'Above suggested' : 'Below suggested' });
    var why = R.words(v, o.range, o.unit); // "High. Usual 45 to 50 °C."
    return el('span', { className: 'badge warn range-mark', 'data-range': key, title: why }, [v === 'high' ? 'High' : 'Low', el('span', { className: 'sr-only', text: ' ' + why.replace(/^(High|Low)\. /, '') })]);
  }
  /** A reading's text with its badge after it (a node), or the plain text. */
  function marked(text, key, value) {
    if (text === '' || text == null) return text;
    var m = mark(key, value);
    return m ? el('span', { className: 'with-mark' }, [String(text), ' ', m]) : text;
  }
  /*
   * The usual curve (spec 2.3): the middle 80 % of past finished ferments, by day, shaded behind the temperature and moisture lines.
   * ranges.js envelope over the newest 20; a day needs 8 ferments. Temperatures: ferments that were unloaded; moisture: bagged ones.
   */
  var usualCache = null;
  function usualSources() {
    if (usualCache && usualCache.tabs === D.tabs) return usualCache;
    var byF = Object.create(null);
    D.checks.forEach(function (c) { if (c.centre_avg != null && c.day != null) (byF[c.ferment] = byF[c.ferment] || []).push({ day: c.day, value: c.centre_avg }); });
    var temps = D.ferments.filter(function (f) { return f.load_date && f.unload_date; }).sort(function (a, b) { return a.load_date < b.load_date ? -1 : a.load_date > b.load_date ? 1 : 0; })
      .map(function (f) { return { id: f.id, points: byF[f.id] || [] }; });
    var moist = [];
    try { moist = CH_MODEL.moistureCurves(D.tabs, { finished: true }).reverse().map(function (c) { return { id: c.ferment, points: c.points.map(function (p) { return { day: p.day, value: p.moisture }; }) }; }); } catch (e) { moist = []; }
    usualCache = { tabs: D.tabs, temps: temps, moist: moist };
    return usualCache;
  }
  /** [{day, low, high}] for the temperature ('temp') or moisture ('moist') chart; fid: a ferment left out of its own usual curve. */
  function usualCurve(kind, fid) {
    if (!R || !D) return [];
    var src = usualSources()[kind === 'temp' ? 'temps' : 'moist'];
    return R.envelope(src.filter(function (c) { return c.id !== fid; }).map(function (c) { return c.points; }), { allowed: kind === 'temp' ? [0, 80] : [0, 100] });
  }
  /** Draw the usual curve (an area) and the usual peak range (a dashed band) behind a d3 chart; returns the legend's words. */
  function rangeLayers(svg, x, y, x0, x1, usual, peak) {
    var said = [];
    var e = (usual || []).filter(function (p) { return x(p.day) >= x0 - 0.5 && x(p.day) <= x1 + 0.5; });
    if (e.length > 1) {
      svg.append('path').attr('class', 'usual').attr('d', d3.area().x(function (p) { return x(p.day); }).y0(function (p) { return y(p.low); }).y1(function (p) { return y(p.high); })(e));
      said.push(['usual', 'Usual for past ferments']);
    }
    if (peak) {
      var dom = y.domain(), lo = peak.range[0] != null ? Math.max(dom[0], peak.range[0]) : dom[0], hi = peak.range[1] != null ? Math.min(dom[1], peak.range[1]) : dom[1];
      if (hi > lo) { svg.append('rect').attr('class', 'band peak').attr('x', x0).attr('width', Math.max(0, x1 - x0)).attr('y', y(hi)).attr('height', Math.max(0, y(lo) - y(hi))); said.push(['band', (peak.guess ? 'Suggested peak ' : 'Usual peak ') + R.text(peak.range, peak.unit)]); }
    }
    return said;
  }
  /**
   * "Readings: All / Outside range" above All roasts and All batches (spec 2.6): rows carry data-<the select's name>="out" when one of
   * their readings has a badge. The bar shows only while a row has one (a filter that can only say "none" is left out, rule 3.6).
   */
  var readingFilters = Object.create(null);
  function readingsBar(t, sel, count, bar, noun) {
    var any = !!t.querySelector('tbody tr[data-' + sel.name + '="out"]');
    bar.hidden = !any;
    if (!any) sel.value = '';
    if (readingFilters[t.id]) readingFilters[t.id].run();
    else if (any) readingFilters[t.id] = UI.filter(t, { filters: [sel], count: count, noun: noun });
  }
  /** The legend under a chart: a swatch and its words for each layer drawn. */
  function legendOf(box, said) {
    var card = box.closest('.card') || box.parentNode, leg = card.querySelector(':scope > .chart-legend');
    if (!said.length) { if (leg) leg.remove(); return; }
    if (!leg) { leg = el('p', { className: 'chart-legend' }); box.after(leg); }
    leg.replaceChildren.apply(leg, said.map(function (x) { return el('span', { className: 'key-sw' }, [el('i', { className: 'sw ' + x[0], 'aria-hidden': 'true' }), x[1]]); }));
  }

  /** One season's figures (or every season's), worked out the same way for this season and the one before it. */
  function figures(list) {
    var done = list.filter(function (f) { return f.yield_pct != null; });
    var wet = d3.sum(done, function (f) { return f.wet_lbs; }), dry = d3.sum(done, function (f) { return f.dry_lbs; });
    var timed = list.filter(function (f) { return f.ferment_days != null; }), dried = list.filter(function (f) { return f.days_in_dry != null; });
    return { n: list.length, done: done, wet: wet, dry: dry, sy: wet ? Math.round(dry / wet * 1000) / 10 : null,
      open: list.filter(function (f) { return !f.bagged && f.dry_lbs == null; }), dried: dried.length,
      days: timed.length ? d3.mean(timed, function (f) { return f.ferment_days; }) : null, dry_days: dried.length ? d3.mean(dried, function (f) { return f.days_in_dry; }) : null };
  }
  var stageOf = function (f) { return f.bagged || f.dry_lbs != null ? 'bagged' : f.unload_date ? 'drying' : f.load_date ? 'fermenting' : 'planned'; }; // as docs/model.js ferments()
  var STAGE_WORD = { bagged: 'Bagged', drying: 'Drying', fermenting: 'Fermenting', planned: 'Not loaded yet' };
  var STAGE_TONE = { bagged: 'ok', drying: 'info', fermenting: 'info', planned: '' };

  /** The title, the line under it, the breadcrumb and which header tools show: they follow the view. */
  function header(F) {
    var title = { stock: 'Inventory', season: 'Season', ferments: 'Ferments', roasting: 'Roasting', making: 'Making', batches: 'Trace' }[view];
    var take = $('take'), s = curSeason === 'all' ? 'all seasons' : 'season ' + curSeason;
    if (view === 'now') {
      // Home's heading is the date; what needs attention comes straight under it
      title = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
      var hs = D.current_season || (D.ferments.map(function (x) { return x.season; }).sort(function (a, b) { return b - a; })[0] || '');
      var H = figures(D.ferments.filter(function (x) { return x.season === hs; }));
      take.textContent = hs ? 'Season ' + hs + ' · ' + H.done.length + ' finished ' + (H.done.length === 1 ? 'ferment' : 'ferments') + ' · ' + H.open.length + ' in progress' : 'No ferments yet.';
    } else if (view === 'season') {
      if (curSeason !== 'all') title = 'Season ' + curSeason;
      var lo = d3.least(F.done, function (x) { return x.yield_pct; }), hi = d3.greatest(F.done, function (x) { return x.yield_pct; });
      take.replaceChildren.apply(take, F.done.length ? [
        el('b', { text: String(F.done.length) }), ' finished ferments turned ', el('b', { text: fmt(F.wet) }), ' lbs of wet cocoa into ', el('b', { text: fmt(F.dry) }),
        ' lbs of dry beans (' + pct(F.sy) + '). Yield ran from ' + pct(lo.yield_pct) + ' (' + lo.id + ') to ' + pct(hi.yield_pct) + ' (' + hi.id + ').' + (F.open.length ? ' ' + F.open.length + ' in progress.' : ''),
      ] : [document.createTextNode(F.open.length ? F.open.length + ' ferments in progress, none finished yet this season.' : 'No ferments this season yet.')]);
    } else if (view === 'ferments') {
      take.textContent = F.n ? plural(F.n, 'ferment') + ' in ' + s + ' · ' + F.open.length + ' in progress' : 'No ferments in ' + s + ' yet.';
    } else if (view === 'stock') {
      var ss = D.current_season || (D.ferments.map(function (x) { return x.season; }).sort(function (a, b) { return b - a; })[0] || '');
      take.textContent = ss ? 'Where season ' + ss + '\'s beans are right now.' : 'Where the beans are right now.';
    } else if (view === 'batches') {
      take.textContent = 'Find a lot or farm, or start from how it tasted.'; // app 1.42.0 (TRACE-2 3.5)
    } else take.textContent = view === 'making' ? 'Every batch, from every season.' : 'Roasts of ' + (curSeason === 'all' ? 'every season\'s' : 'season ' + curSeason + '\'s') + ' ferments.';
    take.hidden = !take.textContent;
    $('page-title').textContent = title;
    // the season picker only where it changes what is shown (Home and Stock are about the current season; Making shows every batch)
    $('season').hidden = !(view === 'season' || view === 'roasting' || view === 'ferments');
  }

  function draw() {
    if (!D) return;
    // which views there are: an area the company switched off (2.3.0) loses its views, the data stays; Roasting and Making
    // appear once there is a roast / a batch (stages 2 and 3)
    $('tab-season').hidden = !areaOn('fermentation'); $('tab-ferments').hidden = !areaOn('fermentation');
    var anyRoast = CH_DASH_ROAST.has(D.tabs) && areaOn('roasting'), anyBatch = CH_DASH_MAKING.has(D.tabs) && areaOn('making');
    // 1.24.0: Roasting, Making and Batches are there from day one while their work area is on; with nothing logged they say what will appear
    var onRoast = areaOn('roasting'), onMake = areaOn('making');
    var onTrace = areaOn('fermentation') || onRoast || onMake; // app 1.40.0: Trace (was Batches) is there while any area is on; with nothing logged it says so
    $('tab-roasting').hidden = !onRoast; $('tab-making').hidden = !onMake; $('tab-batches').hidden = !onTrace;
    if (onRoast && wantRoasting) { wantRoasting = false; showView('roasting', true); }
    if (onMake && wantMaking) { wantMaking = false; showView('making', true); }
    if (onTrace && wantBatches) { wantBatches = false; showView('batches', true); }
    if (!offered(view)) showView('now', true);

    // Season narrowed to one ferment (#season/<id>): its season is shown; an ID that is not in the records is let go of
    var pf = picked ? D.ferments.filter(function (x) { return x.id === picked; })[0] || null : null; // by its exact text: 2.1 is not 2.10
    if (picked && !pf) { picked = null; if (view === 'season') { try { history.replaceState(null, '', location.pathname + location.search + '#season'); } catch (e) { /* ignore */ } } }
    if (pf && !inSeason(pf)) { curSeason = pf.season; $('season').value = curSeason; }
    if (pf) sel = picked;
    var fs = D.ferments.filter(inSeason);
    var ids = fs.map(function (f) { return f.id; });
    if (!sel || ids.indexOf(sel) < 0) sel = fs.slice().sort(function (a, b) { return idKey(b.id) - idKey(a.id); }).map(function (f) { return f.id; })[0] || null;
    var F = figures(fs), done = F.done, sy = F.sy;
    header(F);

    // Home
    drawSetup();
    drawAsks();
    var inv = drawStock();
    drawLive(D.ferments.filter(function (f) { return f.season === inv.season && !f.bagged && f.dry_lbs == null; }));
    CH_DASH_TASTING.recent(helpers(), D);

    // Season: the stat strip. The four key figures first (wet, dry, yield with weight loss, ferments), each against the season before when there is one
    var seasons = Array.from(new Set(D.ferments.map(function (f) { return f.season; })));
    var before = CH_MODEL.seasonBefore(seasons, curSeason), B = before ? figures(D.ferments.filter(function (f) { return f.season === before; })) : null;
    var vs = function (now, was, kind) {
      var v = B ? CH_MODEL.vsLast(now, was, before, kind !== 'total') : null;
      if (!v) return '';
      var name = 'Season ' + v.season;
      if (kind === 'total') return name + ': ' + fmt(v.value);
      var was1 = kind === 'pct' ? pct(v.value) : fmt1(v.value);
      if (!v.diff) return 'The same as ' + name + ' (' + was1 + ')';
      if (kind === 'pct') return fmt1(Math.abs(v.diff)) + (Math.abs(v.diff) === 1 ? ' point ' : ' points ') + (v.diff > 0 ? 'above ' : 'below ') + name + ' (' + was1 + ')';
      return fmt1(Math.abs(v.diff)) + (Math.abs(v.diff) === 1 ? ' day ' : ' days ') + (v.diff > 0 ? 'longer' : 'shorter') + ' than ' + name + ' (' + was1 + ')';
    };
    $('tiles-h').textContent = (curSeason === 'all' ? 'All seasons' : 'Season ' + curSeason) + ' in numbers';
    $('tiles-in').replaceChildren.apply($('tiles-in'), ([
      stat('Wet beans', fmt(F.wet), 'lbs', 'finished ferments', { zero: !F.wet, vs: vs(F.wet, B && B.done.length ? B.wet : null, 'total') }),
      stat('Dry beans', fmt(F.dry), 'lbs', 'finished ferments', { zero: !F.dry, vs: vs(F.dry, B && B.done.length ? B.dry : null, 'total') }),
      stat('Yield', pct(sy), '', sy != null ? 'dry ÷ wet · ' + d3.format('.1f')(100 - sy) + '% weight loss' : 'dry lbs ÷ wet lbs', { vs: vs(sy, B && B.sy, 'pct') }),
      stat('Ferments', String(F.n), '', F.open.length + ' in progress', { zero: !F.n, vs: vs(F.n, B && B.n, 'total') }),
      stat('Days fermenting', F.days != null ? fmt1(F.days) : '', '', 'average, load to unload', { vs: vs(F.days, B && B.days, 'days') }),
      CH_MODEL.dryingShown(on).inside ? stat('Days drying', F.dry_days != null ? fmt1(F.dry_days) : '', '', 'average, unload to inside dry (' + plural(F.dried, 'ferment') + ')', { vs: vs(F.dry_days, B && B.dry_days, 'days') }) : null // 1.35.0: no inside question asked: no Days drying
    ].filter(Boolean)));
    var odd = CH_MODEL.durationProblems(fs, ['ferment_days_raw', 'days_out_dry_raw', 'days_in_dry_raw']);
    var oddIds = odd.map(function (x) { return x.id; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    $('days-check').hidden = !oddIds.length;
    if (oddIds.length) $('days-check-text').textContent = 'Check entries for ' + oddIds.join(', ') + ': the dates give a number of days that cannot be right (below 0 or over ' + CH_MODEL.MAX_DAYS + '), so they are left out of the day averages.';

    // P1-D: juice taken, one total per unit (never added together); hidden when the question is off or none was taken
    var jt = CH_MODEL.juiceTotals(D.tabs, curSeason), jl = [jt.lbs != null ? fmt1(jt.lbs) + ' lbs' : '', jt.litres != null ? fmt1(jt.litres) + ' L' : '', jt.gallons != null ? fmt1(jt.gallons) + ' gal' : ''].filter(Boolean);
    $('juice-total').hidden = !(on('new_ferment', 'juice') && jt.ferments > 0);
    $('juice-total').textContent = jl.length ? 'Juice taken: ' + jl.join(' · ') + ', from ' + jt.ferments + ' of ' + plural(fs.length, 'ferment') : '';
    // P1-C: drying places compared (hidden until a ferment of the season has a known outside-dry day)
    var places = CH_MODEL.dryingShown(on).outside ? CH_MODEL.dryingPlaces(D.tabs, { season: curSeason, target: D.target_moisture, today: todayIso() }) : []; // 1.35.0: no outside question asked: no drying places
    $('dry-places-card').hidden = !places.length;
    if (places.length) table($('dry-places'), [
      { h: 'Place', k: 'place', fill: 1, sort: 'text' }, { h: 'Ferments', k: 'ferments', n: 1, sort: 'num' },
      { h: 'Outside dry (days)', n: 1, sort: 'num', v: function (r) { return r.outside_days; }, f: function (r) { return r.outside_days != null ? fmt1(r.outside_days) : ''; } },
      { h: 'Too fast', k: 'fast', n: 1, sort: 'num' }, { h: 'Fine', k: 'ok', n: 1, sort: 'num' }, { h: 'Too slow', k: 'slow', n: 1, sort: 'num' },
      { h: 'Days to target', n: 1, sort: 'num', v: function (r) { return r.days_to_target; }, f: function (r) { return r.days_to_target != null ? fmt1(r.days_to_target) : ''; } },
      { h: 'Final moisture', n: 1, sort: 'num', v: function (r) { return r.final_moisture; }, f: function (r) { return r.final_moisture != null ? fmt1(r.final_moisture) + '%' : ''; } },
    ], places, { label: 'drying places', noPages: true });

    drawYield(fs, sy);
    showCard($('temp-chart').closest('section'), on('ferment_check', 'centre')); // 2.3.0: no centre temperatures asked, no chart
    if (on('ferment_check', 'centre')) drawTemps(D.checks, ids);
    CH_DASH_TASTING.compare(helpers(), D, sel);
    drawPicked(pf, sy);
    drawCompare(done, pf);

    // farms: the season's, or only the picked ferment's deliveries
    var farmIds = pf ? [pf.id] : ids;
    var byFarm = d3.rollups(D.intakes.filter(function (i) { return farmIds.indexOf(i.ferment) >= 0; }), function (v) {
      return { wet: d3.sum(v, function (i) { return i.lbs || 0; }), dry: d3.sum(v, function (i) { return i.est_dry || 0; }), n: new Set(v.map(function (i) { return i.ferment; })).size, paid: d3.sum(v, function (i) { return i.paid || 0; }) };
    }, function (i) { return i.farm; }).map(function (x) { return Object.assign({ farm: x[0] }, x[1]); }).sort(function (a, b) { return b.wet - a.wet; });
    var maxW = d3.max(byFarm, function (r) { return r.wet; }) || 1;
    table($('farms'), [
      { h: 'Farm', k: 'farm', fill: 1, sort: 'text' },
      { h: 'Wet lbs', n: 1, sort: 'num', v: function (r) { return r.wet; }, f: function (r) { return fmt(r.wet); } },
      { h: '', bar: 1, f: function (r) { var b = el('i'); b.style.width = Math.max(2, Math.round(r.wet / maxW * 80)) + 'px'; return b; } },
      { h: 'Share of dry lbs', n: 1, sort: 'num', v: function (r) { return r.dry || ''; }, f: function (r) { return r.dry ? fmt(Math.round(r.dry)) : ''; } }, pf ? null : { h: 'Ferments', k: 'n', n: 1, sort: 'num' },
      { h: 'Paid (XCD)', n: 1, money: 1, sort: 'num', v: function (r) { return r.paid || ''; }, f: function (r) { return r.paid ? d3.format(',.2f')(r.paid) : ''; } },
    ].filter(Boolean).filter(noMoney), byFarm, { label: 'By farm', link: function (r) { return r.farm && r.farm !== 'Not stated' ? 'batch.html?farm=' + encodeURIComponent(r.farm) : ''; } }); // app 1.42.0: a row opens the farm's page
    $('farms-h').textContent = pf ? 'By farm · ferment ' + pf.id : 'By farm';
    var rl = $('report-link'); // 2.2.0: the print-ready season report (money: admins and people who can see money only)
    rl.hidden = !D.money; rl.href = 'report.html?season=' + encodeURIComponent(curSeason || 'all');

    // Ferments: the list (each row opens the ferment's story page, batch.html?f=)
    drawList(fs);

    emptyView('roasting', onRoast && !anyRoast, 'No roasts yet', 'Roasts, nib yield and shipments appear here once the first Roast is logged in the field app.');
    emptyView('making', onMake && !anyBatch, 'No batches yet', 'Arrival checks and batches appear here once the first package is checked in or a batch is started.');
    if (anyRoast && view === 'roasting') CH_DASH_ROAST.draw(D, helpers());
    if (anyBatch && view === 'making') CH_DASH_MAKING.draw(D, helpers());
    if (onTrace && view === 'batches') { try { drawTrace(); } catch (e) { if (window.console) console.error(e); $('batches-none').replaceChildren(UI.empty('Could not show this list', 'Reload the page and try again.')); $('batches-none').hidden = false; } } // review: a problem here never stops the rest of the page
    drawFlow();
  }

  /* The Ferments list: the shared table (CH_ADMIN.ui): search, a stage filter kept in the address, headings that sort, rows that open the ferment. */
  var allSort = { i: 0, dir: 'descending' }, allFilter = null; // newest first until a heading is pressed
  function drawList(fs) {
    var t = $('all');
    var scores = CH_MODEL.fermentScores(D.tabs), anyScore = fs.some(function (f) { return scores[f.id]; }); // app 1.19.0: tasting notes about the ferment and everything made from it
    var cols = [
      { h: 'Ferment', k: 'id', id: 1, sort: 'id' },
      { h: 'Stage', sort: 'text', p2: 1, v: function (r) { return STAGE_WORD[stageOf(r)]; }, f: function (r) { return UI.pill(STAGE_TONE[stageOf(r)], STAGE_WORD[stageOf(r)]); } },
      { h: 'Loaded', nw: 1, sort: 'text', p2: 1, label: '· loaded', v: function (r) { return r.load_date; }, f: function (r) { return short(r.load_date); } },
      { h: 'Wet lbs', n: 1, sort: 'num', v: function (r) { return r.wet_lbs; }, f: function (r) { return r.wet_lbs != null ? fmt(r.wet_lbs) : ''; } },
      { h: 'Dry lbs', n: 1, sort: 'num', v: function (r) { return r.dry_lbs; }, f: function (r) { return r.dry_lbs != null ? fmt(r.dry_lbs) : ''; } },
      { h: 'Yield', n: 1, sort: 'num', p2: 1, label: '· yield', v: function (r) { return r.yield_pct; }, f: function (r) { return pct(r.yield_pct); } },
      { h: 'Boxes', k: 'boxes', n: 1, sort: 'num', v: function (r) { return r.boxes; } }, { h: 'Days', k: 'ferment_days', n: 1, sort: 'num', v: function (r) { return r.ferment_days; } },
      on('ferment_check', 'centre') ? { h: 'Peak °C', k: 'peak_centre', n: 1, sort: 'num', v: function (r) { return r.peak_centre; } } : null,
      CH_MODEL.dryingShown(on).inside ? { h: 'Days to dry', k: 'days_in_dry', n: 1, sort: 'num', v: function (r) { return r.days_in_dry; } } : null, // 1.35.0
      anyScore ? { h: 'Tasting score', score: 1, n: 1, sort: 'num', p2: 1, label: '· score', v: function (r) { return scores[r.id] ? scores[r.id].avg : ''; }, f: function (r) { return scores[r.id] ? fmt1(scores[r.id].avg) : ''; } } : null,
      { h: 'Farms', k: 'farms', fill: 1 },
    ].filter(Boolean);
    table(t, cols, fs, { ownSort: true, label: 'Ferments', link: function (r) { return hrefOf(r.id); }, attrs: function (r) { return { 'data-stage': stageOf(r) }; } });
    var scoreAt = cols.map(function (c) { return !!c.score; }).indexOf(true), best = $('all-best');
    var pressed = function () { best.setAttribute('aria-pressed', scoreAt >= 0 && allSort.i === scoreAt && allSort.dir === 'descending' ? 'true' : 'false'); };
    if (allSort.i >= cols.length || (scoreAt < 0 && allSort.i === cols.length - 1 && allSort.wasScore)) allSort = { i: 0, dir: 'descending' }; // the score column went with its last note
    var sorter = UI.sortable(t, { onSort: function (i, dir) { allSort = { i: i, dir: dir, wasScore: i === scoreAt }; pressed(); } });
    sorter.sort(allSort.i, allSort.dir);
    // "Best first": by the average score of every note about the ferment or anything made from it; pressed again, newest first
    best.hidden = scoreAt < 0;
    best.onclick = function () { if (best.getAttribute('aria-pressed') === 'true') sorter.sort(0, 'descending'); else sorter.sort(scoreAt, 'descending'); };
    if (allFilter) allFilter.run();
    else allFilter = UI.filter(t, { search: $('all-q'), filters: [$('all-stage')], count: $('all-count'), noun: ['ferment', 'ferments'] });
    $('all-none').textContent = fs.length ? 'No ferment matches. Clear the search or the filter.' : 'No ferments this season yet.';
  }

  /*
   * Trace (app 1.42.0, TRACE-2; was Batches, app 1.19.0, at the same address #batches; #trace too). Two things, one at a time:
   *  - Search ("Farm, receipt or ID"): a farm, a delivery (by its ID, its farm or its receipt number: receipt.js number()) or any lot
   *    by any part of its ID, compared as text (2.1 is not 2.10). Results in the order of the chain, five in a group, then "Show all
   *    N"; a row opens the lot's story page (batch.html?d= f= r= p= s= c=) or the farm's (batch.html?farm=). Enter opens the one exact
   *    match. The words are kept in the address (?find=). The index (trace-model.js searchIndex, over the same graph the Trace card
   *    draws) is built once per drawing, never per key.
   *  - By tasting (while the box is empty): every lot with a tasting note, of any kind (model.js tastedLots): Kind, Detail, Date, Score
   *    (the average of the notes about the lot itself), Notes and Flags (Something off, Off before making, Arrival not OK, and
   *    "N outside range": the lot's own readings with a High or Low badge, the rule of the Readings filter on Roasting and Making,
   *    counted as its story page shows them). Filters: Kind (two kinds or more listed), Product (a batch listed), Flag, Flavour, all
   *    kept in the address. Compare tasting: tick 2 to 4 lots of one kind (model.js tastingCompare).
   * Only kinds whose work area is on. No money is read or shown.
   */
  var KIND = { delivery: ['Delivery', 'delivery', 'deliveries', 'd'], ferment: ['Ferment', 'ferment', 'ferments', 'f'], roast: ['Roast', 'roast', 'roasts', 'r'],
    'package': ['Package', 'package', 'packages', 'p'], pallet: ['Pallet', 'pallet', 'pallets', 's'], batch: ['Batch', 'batch', 'batches', 'c'], farm: ['Farm', 'farm', 'farms', ''] };
  var LOT_ORDER = ['ferment', 'roast', 'package', 'batch']; // the kinds a tasting note can be about, in the order of the chain
  var COMPARE_MAX = 4, GROUP_SHOWN = 5;
  var picks = [], pickKind = null, tasteFilter = null, tasteSort = null, built = null, findMore = Object.create(null), findLast = null;
  var slug = function (v) { return String(v || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'none'; };
  // review (1.40.0): a flavour word in any capitals is one word (as Compare tasting counts it); the select is data-encoded, so the address holds it encoded once
  var wordKey = function (v) { return encodeURIComponent(String(v || '').trim().toLowerCase()); };
  var recordHref = function (kind, id) { return kind === 'farm' ? 'batch.html?farm=' + encodeURIComponent(id) : 'batch.html?' + KIND[kind][3] + '=' + encodeURIComponent(id); };
  function kindArea(k) { return (window.CH_TRACE_MODEL && CH_TRACE_MODEL.AREA[k]) || 'roasting'; }
  function kindOn(k) { return areaOn(kindArea(k)); }
  var PALLET_STATE = { 'at port': ['info', 'At the port'], 'on the water': ['warn', 'On the water'], arriving: ['info', 'Arriving'], arrived: ['ok', 'Arrived'] };

  /**
   * How many of a lot's own readings are outside their range, counted as its story page shows them: a ferment's days fermenting, peak
   * centre, Brix, final moisture and tent readings; a roast's max temperature and roast time; a chocolate batch's fineness (target and
   * reached), conching time and temperature. A package has none of its own. trace2b: {out: High or Low against a range in force (saved,
   * or a default that is not a guess), guess: outside a suggested range (shown to an admin only, as "Above suggested")}.
   */
  function outsideCount(kind, id, ctx) {
    var n = { out: 0, guess: 0 }, add = function (key, v) {
      if (v == null || v === '') return;
      var o = rangeOf(key), j = o ? R.judge(key, v, o.range) : 'unknown';
      if (j === 'low' || j === 'high') n[o.guess ? 'guess' : 'out']++;
    };
    if (kind === 'ferment') {
      var b = CH_PAGE.batch(D, id);
      if (!b) return n;
      add('ferment_days', b.ferment_days);
      if (on('ferment_check', 'centre')) add('peak_centre', b.peak);
      if (on('new_ferment', 'brix')) add('brix', b.brix);
      if (on('finish_drying', 'moisture')) add('final_moisture', b.moisture);
      b.drying.forEach(function (d) { add('tent_temp', d.tent_temp); add('tent_humidity', d.tent_humidity); });
    } else if (kind === 'roast') {
      var r = ctx.roasts[id];
      if (r) { add('roast_max_temp', r.max_temp); add('roast_minutes', r.roast_minutes); }
    } else if (kind === 'batch') {
      var c = ctx.batches[id];
      if (c && c.chocolate) { add('micron', c.target_micron); add('micron', c.final_micron); add('conche_hours', c.conche_hours); add('conche_temp', c.conche_temp); }
    }
    return n;
  }
  /** What one drawing of Trace needs, worked out once from the tabs (the graph, the search index, the lots with notes): never per key. */
  function traceBuilt() {
    if (built && built.tabs === D.tabs && built.admin === D.admin) return built;
    var TM = CH_TRACE_MODEL, G = TM.graph(D.tabs, { today: todayIso() });
    var index = TM.searchIndex(D.tabs, G, { receipt: window.CH_RECEIPT || null, compare: UI.compareId });
    var ctx = { roasts: Object.create(null), batches: Object.create(null), scores: Object.create(null) };
    CH_MODEL.roasts(D.tabs).forEach(function (r) { ctx.roasts[r.id] = r; });
    CH_MODEL.batches(D.tabs).forEach(function (b) { ctx.batches[b.id] = b; });
    CH_MODEL.batchScores(D.tabs).forEach(function (b) { ctx.scores[b.id] = b; });
    var lots = CH_MODEL.tastedLots(D.tabs).map(function (l) {
      var n = G.nodes[l.kind + '|' + l.id] || {}, s = l.kind === 'batch' ? ctx.scores[l.id] || {} : {};
      var b = ctx.batches[l.id] || {};
      var detail = l.kind === 'batch' ? [b.destination, b.recipe].filter(Boolean).join(' · ') : n.detail || '';
      return { key: l.kind + '|' + l.id, kind: l.kind, id: l.id, detail: detail, date: n.date || '', destination: l.kind === 'batch' ? b.destination || '' : '',
        score: l.score, notes: l.notes, off: l.off, off_before: s.off_before || 0, arrival: s.arrival_problems || 0, flavours: l.flavours, outside: outsideCount(l.kind, l.id, ctx) };
    });
    built = { tabs: D.tabs, admin: D.admin, G: G, index: index, lots: lots };
    return built;
  }
  /** Fill a filter's answers (the choice in the address or already made is kept when it is still there). */
  function fillSelect(sel, opts) {
    var had = sel.value || new URLSearchParams(location.search).get(sel.name) || '';
    if (had && sel.hasAttribute('data-encoded') && !sel.value) had = encodeURIComponent(had);
    sel.replaceChildren.apply(sel, [el('option', { value: '', text: 'All' })].concat(opts.map(function (o) { return el('option', { value: o[0], text: o[1] }); })));
    sel.value = opts.some(function (o) { return o[0] === had; }) ? had : '';
  }
  function drawTrace() {
    var B = traceBuilt();
    drawTasting(B);
    runFind(true);
  }

  /* ----- By tasting ----- */
  function flagsOf(r) { return [r.off ? 'off' : '', r.off_before ? 'before' : '', r.arrival ? 'arrival' : '', r.outside.out ? 'range' : '', r.outside.guess ? 'suggested' : ''].filter(Boolean); }
  function pillsOf(r) {
    var l = [r.off ? UI.pill('bad', 'Something off') : null, r.off_before ? UI.pill('warn', 'Off before making') : null, r.arrival ? UI.pill('warn', 'Arrival not OK') : null,
      r.outside.out ? UI.pill('warn', r.outside.out + ' outside range') : null, r.outside.guess ? UI.pill('plain', r.outside.guess + ' outside suggested') : null].filter(Boolean); // trace2b: a suggested range, grey
    return l.length ? el('span', { className: 'pills' }, l) : '';
  }
  function drawTasting(B) {
    var rows = B.lots.filter(function (r) { return kindOn(r.kind); }), t = $('batches-table');
    var none = !rows.length;
    $('tasting-bar').hidden = none; t.closest('.tablebox').hidden = none; $('tasting-empty').hidden = !none;
    if (none) { $('tasting-empty').replaceChildren(UI.empty('No tasting notes', 'Lots appear here once a tasting note is saved.')); picks = []; pickKind = null; compareBar(); return; }
    var kinds = LOT_ORDER.filter(function (k) { return rows.some(function (r) { return r.kind === k; }); });
    picks = picks.filter(function (k) { return rows.some(function (r) { return r.key === k; }); });
    if (!picks.length) pickKind = null;
    var first = { h: 'Lot', id: 1, nw: 1, sort: 'id', v: function (r) { return r.id; }, f: function (r) {
      var a = el('a', { className: 'rowlink', href: recordHref(r.kind, r.id), text: r.id });
      var c = el('input', { type: 'checkbox', className: 'pick-box', value: r.key, 'data-kind': r.kind, 'aria-label': 'Compare ' + KIND[r.kind][1] + ' ' + r.id });
      c.checked = picks.indexOf(r.key) >= 0;
      c.addEventListener('change', function () { tick(c); });
      return el('span', { className: 'pick-cell' }, [el('label', { className: 'pick' }, [c]), a]);
    } };
    var cols = [first,
      kinds.length > 1 ? { h: 'Kind', sort: 'text', p2: 1, v: function (r) { return KIND[r.kind][0]; }, f: function (r) { return KIND[r.kind][0]; } } : null, // trace2b: one kind listed, no Kind column (as the filter)
      { h: 'Detail', fill: 1, sort: 'text', p2: 1, v: function (r) { return r.detail; }, f: function (r) { return r.detail; } },
      { h: 'Date', nw: 1, sort: 'text', v: function (r) { return r.date; }, f: function (r) { return long(r.date); } },
      { h: 'Score', score: 1, n: 1, sort: 'num', p2: 1, label: '· score', v: function (r) { return r.score == null ? '' : r.score; }, f: function (r) { return r.score == null ? '' : fmt1(r.score); } },
      { h: 'Notes', n: 1, sort: 'num', v: function (r) { return r.notes; }, f: function (r) { return String(r.notes); } },
      { h: 'Flags', sort: 'num', p2: 1, v: function (r) { return flagsOf(r).length || ''; }, f: pillsOf },
    ].filter(Boolean);
    // the filters this list has (a hidden one keeps no gap: they sit on the left, so nothing jumps on the right)
    $('trace-kind-f').hidden = kinds.length < 2;
    fillSelect($('trace-kind'), kinds.length < 2 ? [] : kinds.map(function (k) { return [k, KIND[k][0]]; }));
    var batches = rows.filter(function (r) { return r.kind === 'batch'; });
    $('batches-product-f').hidden = !batches.length;
    var seen = Object.create(null);
    fillSelect($('batches-product'), batches.filter(function (r) { var k = slug(r.destination); if (seen[k]) return false; seen[k] = 1; return true; }).map(function (r) { return [slug(r.destination), r.destination || 'Not stated']; }));
    var words = Object.create(null);
    rows.forEach(function (r) { r.flavours.forEach(function (x) { var k = wordKey(x), w = x.trim(); if (!words[k]) words[k] = w.charAt(0).toUpperCase() + w.slice(1); }); }); // one answer per word, whatever its capitals
    var wordList = Object.keys(words).sort(function (a, b) { return words[a].toLowerCase().localeCompare(words[b].toLowerCase()); });
    $('trace-flavour-f').hidden = !wordList.length;
    fillSelect($('trace-flavour'), wordList.map(function (k) { return [k, words[k]]; }));
    table(t, cols, rows, { ownSort: true, label: 'Lots', link: function (r) { return recordHref(r.kind, r.id); },
      attrs: function (r) {
        return { 'data-lot': r.id, 'data-type': r.kind, 'data-flavour': r.flavours.map(wordKey).join(' '), 'data-flag': flagsOf(r).join(' ') || 'clear', 'data-product': r.kind === 'batch' ? slug(r.destination) : '' };
      } });
    t.classList.add('has-picks');
    var scoreAt = cols.map(function (c) { return !!c.score; }).indexOf(true);
    if (!tasteSort) tasteSort = { h: 'Score', dir: 'descending' }; // best first; a heading sorts (worst first is one click); kept by its heading, as the Kind column may come and go
    var at = cols.map(function (c) { return c.h; }).indexOf(tasteSort.h);
    if (at < 0) { at = scoreAt; tasteSort = { h: 'Score', dir: 'descending' }; }
    UI.sortable(t, { onSort: function (i, dir) { tasteSort = { h: cols[i].h, dir: dir }; } }).sort(at, tasteSort.dir);
    if (tasteFilter) tasteFilter.run();
    else tasteFilter = UI.filter(t, { filters: [$('trace-kind'), $('batches-product'), $('batches-flag'), $('trace-flavour')], count: $('batches-count'), noun: ['lot', 'lots'], q: 'bq' }); // no search of its own (one search per page); 'bq' is the old list's, already moved to ?find=
    $('batches-none').replaceChildren(UI.empty('No lots match', 'Clear the filters.'));
    lockKinds();
    compareBar();
  }
  /** After the first tick, the boxes of other kinds are off, with the reason on them. */
  function lockKinds() {
    [].forEach.call($('batches-table').querySelectorAll('input.pick-box'), function (c) {
      var off = !!pickKind && c.getAttribute('data-kind') !== pickKind;
      c.disabled = off;
      var lab = c.parentNode;
      if (off) { lab.title = 'Compare lots of one kind.'; lab.classList.add('is-off'); } else { lab.removeAttribute('title'); lab.classList.remove('is-off'); }
    });
  }
  /** A compare box was ticked or cleared: 2 to 4 ticked show the bar; a fifth is refused under it. */
  function tick(c) {
    var key = c.value, at = picks.indexOf(key), msg = $('compare-msg');
    if (c.checked && at < 0) {
      if (picks.length >= COMPARE_MAX) { c.checked = false; msg.hidden = false; compareBar(); return; }
      picks.push(key); pickKind = c.getAttribute('data-kind');
    } else if (!c.checked && at >= 0) picks.splice(at, 1);
    if (!picks.length) pickKind = null;
    msg.hidden = true;
    lockKinds();
    compareBar();
  }
  function compareBar() {
    var bar = $('compare-bar');
    bar.hidden = picks.length < 2;
    $('compare-n').textContent = picks.length + ' selected';
    if (picks.length < 2) $('compare-msg').hidden = true;
  }
  $('compare-clear').addEventListener('click', function () {
    picks = []; pickKind = null; $('compare-msg').hidden = true;
    [].forEach.call($('batches-table').querySelectorAll('input.pick-box'), function (c) { c.checked = false; });
    lockKinds(); compareBar();
    var f = $('batches-table').querySelector('input.pick-box'); if (f) f.focus();
  });
  $('compare-go').addEventListener('click', function () { if (picks.length >= 2 && pickKind) openCompare(pickKind, picks.map(function (k) { return k.slice(k.indexOf('|') + 1); })); });

  /* ----- Search ----- */
  function findWords(e, q) {
    var line = e.line;
    if (e.receipt && e.receipt.toLowerCase().indexOf(q) >= 0) line = [line, 'Receipt ' + e.receipt].filter(Boolean).join(' · '); // found by its receipt number: say so
    return line;
  }
  function findRow(e, q) {
    var side = e.kind === 'pallet' ? (PALLET_STATE[e.state] || [null, e.state || ''])[1] : e.side;
    return el('li', {}, [el('a', { className: 'find-row', href: recordHref(e.kind, e.id), 'data-kind': e.kind }, [
      el('span', { className: 'find-id', text: e.id }), el('span', { className: 'find-line', text: findWords(e, q) }), el('span', { className: 'find-side', text: side || '' }),
      CH_ADMIN.icon('chevron-right', 16),
    ])]);
  }
  /** The search, as typed: results while there is text, "By tasting" when there is none. keep: drawn again with the same words (fresh data). */
  function runFind(keep) {
    var box = $('trace-results'), input = $('trace-q'), raw = input.value, q = raw.trim();
    if (q !== findLast) findMore = Object.create(null); // new words: each group shows five again
    findLast = q;
    var next = new URLSearchParams(location.search);
    if (q) next.set('find', q); else next.delete('find');
    var qs = next.toString();
    try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) { /* a file page */ }
    $('batches-list').hidden = !!q; box.hidden = !q;
    if (!q) { $('trace-found').textContent = ''; box.replaceChildren(); return null; }
    var B = traceBuilt(), res = CH_TRACE_MODEL.find(B.index, q, { kindOn: kindOn }), lq = q.toLowerCase();
    $('trace-found').textContent = res.total ? res.total + (res.total === 1 ? ' result' : ' results') : '';
    if (!res.total) { box.replaceChildren(UI.empty('Nothing matches "' + q + '"', 'Check the ID on the label or the receipt.')); return res; }
    var kids = [];
    res.groups.forEach(function (g) {
      var all = !!findMore[g.kind], shown = all ? g.items : g.items.slice(0, GROUP_SHOWN);
      var list = el('ul', { className: 'find-list', 'aria-label': g.word }, shown.map(function (e) { return findRow(e, lq); }));
      kids.push(el('div', { className: 'find-group', 'data-group': g.kind }, [el('p', { className: 'find-label', text: g.word }), list,
        g.items.length > shown.length ? el('p', { className: 'find-foot' }, [el('button', { type: 'button', className: 'btn btn-secondary btn-sm find-more', text: 'Show all ' + g.items.length, onclick: function () {
          findMore[g.kind] = true; runFind(true);
          var again = $('trace-results').querySelectorAll('.find-group[data-group="' + g.kind + '"] a.find-row')[GROUP_SHOWN]; if (again) again.focus();
        } })]) : null]));
    });
    box.replaceChildren.apply(box, kids);
    return res;
  }
  $('trace-q').addEventListener('input', function () { if (D) runFind(false); });
  $('trace-q').addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' || !D) return;
    ev.preventDefault();
    var res = runFind(true);
    if (res && res.exact.length === 1) location.href = recordHref(res.exact[0].kind, res.exact[0].id); // exactly one ID or farm name matches exactly: open it; else stay on the results
  });
  (function () { var f = new URLSearchParams(location.search).get('find'); if (f) $('trace-q').value = f; })();
  (function () { var tip = $('tasting-tip'); if (tip && CH_ADMIN.infoTip) tip.replaceWith(CH_ADMIN.infoTip('By tasting', 'Lots with a tasting note, best score first. Score is the average of the notes about that lot. Outside range counts readings outside a usual range; outside suggested, readings outside a suggested one.')); })();

  /** Compare tasting (NEXT-UX 5.4): one table, the lots as columns; the first column stays put while the others scroll on a phone. */
  function openCompare(kind, ids) {
    var lots = CH_MODEL.tastingCompare(D.tabs, kind, ids), byId = Object.create(null);
    traceBuilt().lots.forEach(function (r) { if (r.kind === kind) byId[r.id] = r; });
    var detail = function (id) { var r = byId[id]; return !r ? '' : kind === 'roast' ? long(r.date) : r.detail; };
    var cell = function (v) { var td = el('td'); if (v instanceof Node) td.appendChild(v); else if (v === '' || v == null) CH_ADMIN.none(td); else td.textContent = v; return td; };
    var row = function (label, get) { return el('tr', {}, [el('th', { scope: 'row', text: label })].concat(lots.map(function (l) { return cell(get(l)); }))); };
    var group = function (label) { return el('tr', { className: 'cmp-group' }, [el('th', { scope: 'rowgroup', colspan: String(lots.length + 1), text: label })]); };
    var MAXW = 5;
    var words = function (l) {
      if (!l.flavours.length) return '';
      var shown = l.flavours.slice(0, MAXW).map(function (w) { return el('span', { className: 'cmp-word', text: w.word + ' ×' + w.n }); });
      if (l.flavours.length > MAXW) shown.push(el('span', { className: 'cmp-word muted', text: '+ ' + (l.flavours.length - MAXW) + ' more' }));
      return el('span', { className: 'cmp-words' }, shown);
    };
    var liking = function (l) {
      if (l.liking == null) return '';
      var range = l.low != null ? fmt1(l.low).replace(/\.0$/, '') + ' to ' + fmt1(l.high).replace(/\.0$/, '') : '';
      var sub = el('span', { className: 'cmp-sub' }); if (range) sub.textContent = range; else CH_ADMIN.none(sub);
      return el('span', { className: 'cmp-two' }, [el('span', { text: fmt1(l.liking) }), sub]);
    };
    var INT = [['cocoa', 'Cocoa'], ['acidity', 'Acidity'], ['bitterness', 'Bitterness'], ['astringency', 'Astringency']].filter(function (x) {
      return on('tasting_note', x[0]) || lots.some(function (l) { return l.intensity[x[0]]; }); // an intensity nobody is asked and nobody gave: no row
    });
    var head = el('tr', {}, [el('th', { scope: 'col' }, [el('span', { className: 'sr-only', text: 'Reading' })])].concat(lots.map(function (l) {
      return el('th', { scope: 'col' }, [el('a', { href: recordHref(kind, l.id), text: l.id }), detail(l.id) ? el('span', { className: 'cmp-sub', text: detail(l.id) }) : null]);
    })));
    var body = el('tbody', {}, [
      row('Notes', function (l) { return String(l.notes); }),
      group('Score'),
      row('Average score', liking),
      group('What it tastes like'),
    ].concat(INT.map(function (x) { return row(x[1], function (l) { return l.intensity[x[0]]; }); }), [
      row('Flavour words', words),
      row('Something off', function (l) { return l.off ? el('span', {}, [String(l.off) + ' ', UI.pill('bad', 'Off')]) : '0'; }),
    ]));
    var tbl = el('table', { className: 'table compare-table' }, [el('thead', {}, [head]), body]);
    var print = el('button', { type: 'button', className: 'btn btn-secondary', onclick: function () {
      var html = document.documentElement; html.classList.add('compare-printing');
      var done = function () { html.classList.remove('compare-printing'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done); window.print(); // afterprint alone (review M1): a timer could undo the layout while the print dialog is still open
    } }, [CH_ADMIN.icon('printer', 16), 'Print']);
    var p = UI.panel({ title: 'Compare tasting', body: el('div', { className: 'table-wrap compare-wrap' }, [tbl]), foot: [print] });
    p.node.classList.add('compare-panel');
  }
  /**
   * Finished ferments side by side: by ferment plan, by shape (boxes, days) and juiced or not.
   * Yield is total dry ÷ total wet for the group, so a big ferment counts for more than a small one.
   */
  /**
   * Season narrowed to one ferment (1.22.2): the bar that says so, with the ferment's own figures, the explicit way to its page and
   * the way back to the whole season. The stat strip above stays the season's: it is what the ferment is measured against.
   */
  function drawPicked(pf, seasonYield) {
    var bar = $('pick-bar');
    bar.hidden = !pf;
    $('view-season').classList.toggle('is-picked', !!pf);
    if (!pf) { bar.replaceChildren(); return; }
    var d = pf.yield_pct != null && seasonYield != null ? Math.round((pf.yield_pct - seasonYield) * 10) / 10 : null;
    var facts = [
      pf.load_date ? 'Loaded ' + short(pf.load_date) : '',
      pf.wet_lbs != null ? fmt(pf.wet_lbs) + ' lbs wet' + (pf.dry_lbs != null ? ' → ' + fmt(pf.dry_lbs) + ' lbs dry' : '') : '',
      pf.yield_pct != null ? 'Yield ' + pct(pf.yield_pct) + (d == null ? '' : d === 0 ? ', the season\'s figure' : ', ' + fmt1(Math.abs(d)) + (Math.abs(d) === 1 ? ' point ' : ' points ') + (d > 0 ? 'above' : 'below') + ' the season') : STAGE_WORD[stageOf(pf)],
    ].filter(Boolean).join(' · ');
    bar.replaceChildren(
      el('div', { className: 'pick-what' }, [el('b', { id: 'pick-name', text: 'Showing ferment ' + pf.id }), el('span', { className: 'note', id: 'pick-facts', text: facts })]),
      el('div', { className: 'pick-acts' }, [
        offered('ferments') ? el('a', { className: 'btn btn-secondary btn-sm', id: 'pick-open', href: hrefOf(pf.id), 'aria-label': 'Full story of ferment ' + pf.id }, ['Full story', CH_ADMIN.icon('chevron-right', 16)]) : null, // app 1.42.0: a button to a story page reads Full story
        el('button', { type: 'button', className: 'btn btn-ghost btn-sm', id: 'pick-clear', onclick: function () { select(null); } }, [CH_ADMIN.icon('x', 16), 'Whole season']),
      ])
    );
  }
  function drawCompare(done, pf) {
    var card = $('compare-card');
    if (!card) return;
    var rows = [];
    function add(by, label, list) {
      if (!list.length) return;
      var w = d3.sum(list, function (f) { return f.wet_lbs; }), d = d3.sum(list, function (f) { return f.dry_lbs; });
      rows.push({ by: by, group: label, has: !!pf && list.indexOf(pf) >= 0, n: list.length, yield_pct: w ? Math.round(d / w * 1000) / 10 : null,
        days: d3.mean(list.filter(function (f) { return f.ferment_days != null; }), function (f) { return f.ferment_days; }),
        dry_days: d3.mean(list.filter(function (f) { return f.days_in_dry != null; }), function (f) { return f.days_in_dry; }) });
    }
    function groups(by, key, only) {
      var m = d3.group(only ? done.filter(only) : done, key);
      if (m.size < 2) return; // nothing to compare yet
      Array.from(m.keys()).sort().forEach(function (k) { add(by, k, m.get(k)); });
    }
    if (on('new_ferment', 'plan')) groups('Plan', function (f) { return f.plan || 'Not set'; }); // 2.3.0: only for what the company still records
    // Shape only for ferments whose moves and unload were logged, so a gap in the records doesn't look like a schedule.
    groups('Shape', function (f) { return f.boxes + ' boxes, ' + f.ferment_days + (f.ferment_days === 1 ? ' day' : ' days'); },
      function (f) { return f.boxes > 1 && f.ferment_days != null; });
    if (on('new_ferment', 'juice')) groups('Juice', function (f) { return f.juiced ? 'Juiced' : 'Not juiced'; });
    card.hidden = !rows.length;
    if (!rows.length) return;
    // the picked ferment: its own line first, and a mark on each group it belongs to
    if (pf) rows.unshift({ by: 'This ferment', group: pf.id, me: true, n: 1, yield_pct: pf.yield_pct, days: pf.ferment_days, dry_days: pf.days_in_dry });
    table($('compare'), [
      { h: 'Compared by', k: 'by', nw: 1 },
      { h: 'Group', fill: 1, f: function (r) { return r.has ? el('span', {}, [r.group + ' ', UI.pill('info', 'Includes ' + pf.id)]) : r.group; } }, { h: 'Ferments', k: 'n', n: 1, sort: 'num' },
      { h: 'Yield', k: 'yield_pct', n: 1, sort: 'num', v: function (r) { return r.yield_pct; }, f: function (r) { return pct(r.yield_pct); } },
      { h: 'Avg days fermenting', k: 'days', n: 1, sort: 'num', v: function (r) { return r.days; }, f: function (r) { return r.days != null ? fmt1(r.days) : ''; } },
      CH_MODEL.dryingShown(on).inside ? { h: 'Avg days to dry', k: 'dry_days', n: 1, sort: 'num', v: function (r) { return r.dry_days; }, f: function (r) { return r.dry_days != null ? fmt1(r.dry_days) : ''; } } : null, // 1.35.0
    ].filter(Boolean), rows, { label: 'Compare ferments', attrs: function (r) { return r.me ? { 'class': 'is-me' } : r.has ? { 'class': 'has-me' } : pf ? { 'class': 'not-me' } : {}; } });
  }

  /** What the other dashboard files (dash-roast.js, dash-making.js, dash-tasting.js) are handed. */
  function helpers() {
    return { el: el, axisStyle: axisStyle, tipFor: tipFor, showTip: showTip, short: short, fmt: fmt, fmt1: fmt1, season: function () { return curSeason; }, pick: function (id) { if (view === 'season') select(id); else pick(id); }, on: on, showCard: showCard,
      stat: stat, noChart: noChart, chartIn: chartIn, chartW: chartW, hrefOf: function (id) { return offered('ferments') ? hrefOf(id) : ''; },
      mark: mark, marked: marked, rangeLayers: rangeLayers, legendOf: legendOf, usualCurve: usualCurve, readingsBar: readingsBar }; // app 1.40.0: usual ranges
  }

  /* ---------- wiring ---------- */
  /*
   * App 1.25.0: Home leads with "Where the beans are" on a laptop or tablet, where it is one compact row, and with "Needs
   * attention" on a phone, where the same strip is nine rows and would push the things to do far down. The sections are moved
   * in the page itself (not with CSS order), so what a screen reader reads and where Tab goes always match what is seen.
   */
  function homeOrder() {
    var a = $('attn-sec'), s = $('stock-card');
    if (!a || !s || a.parentNode !== s.parentNode) return;
    var wide = !window.matchMedia || window.matchMedia('(min-width: 768px)').matches;
    if (wide && s.nextElementSibling !== a) a.parentNode.insertBefore(s, a);
    else if (!wide && a.nextElementSibling !== s) a.parentNode.insertBefore(a, s);
  }
  homeOrder();
  if (window.matchMedia) { var mqHome = window.matchMedia('(min-width: 768px)'); if (mqHome.addEventListener) mqHome.addEventListener('change', homeOrder); else if (mqHome.addListener) mqHome.addListener(homeOrder); }
  VIEWS.forEach(function (v) {
    $('tab-' + v).addEventListener('click', function () { picked = null; stageSel = null; showView(v); });
    $('tab-' + v).addEventListener('keydown', function (ev) {
      var vs = VIEWS.filter(function (x) { return x !== 'now' && offered(x); }), i = vs.indexOf(v), to = ev.key === 'ArrowRight' ? i + 1 : ev.key === 'ArrowLeft' ? i - 1 : null;
      if (to === null || to < 0 || to >= vs.length) return;
      ev.preventDefault(); picked = null; showView(vs[to]); $('tab-' + vs[to]).focus();
    });
  });
  // The address says where to start: a view (an old ferment address, #ferments/2.13, has already gone to the story page). Roasting and Making wait until the data shows there is something.
  var start = readAddress(location.hash);
  var wantRoasting = !!start && start.view === 'roasting', wantMaking = !!start && start.view === 'making', wantBatches = !!start && start.view === 'batches';
  if (start && !wantRoasting && !wantMaking && !wantBatches) { picked = start.pick; stageSel = start.stage || null; if (picked) sel = picked; showView(start.view, true); if (start.pick) picked = start.pick; }
  window.addEventListener('hashchange', route);
  $('season').addEventListener('change', function () { curSeason = $('season').value; sel = null; if (picked) { picked = null; showView('season'); } else draw(); });
  // Esc on Season goes back to the whole season (not while typing, or inside a menu or panel that Esc closes)
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape' || ev.defaultPrevented || view !== 'season' || !picked) return;
    var t = ev.target;
    if (t && t.closest && t.closest('input, select, textarea, details[open], .infotip, [role="dialog"], [role="menu"]')) return;
    select(null);
  });
  $('refresh').addEventListener('click', fetchData);
  $('connect-signin').addEventListener('click', function () {
    if (window.CH_SIGNIN) CH_SIGNIN.open(); else location.href = 'signin.html?next=dashboard.html';
  });
  $('connect-btn').addEventListener('click', function () {
    if (readConnect($('connect-link').value)) fetchData(); else { $('connect-link').value = ''; badLinkNote(); }
  });
  var resizeT, lastW = window.innerWidth;
  window.addEventListener('resize', function () { // charts are sized from their box; a phone's address bar sliding away (height only) is not a reason to draw again
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth; clearTimeout(resizeT); resizeT = setTimeout(draw, 200);
  });
  // 2.4.6 review: only a copy from this server, and one with money only for an admin or the key that fetched it
  function keptCopy() { return CONF.keptCopy ? CONF.keptCopy('ch.dash', settings.url, settings.key, !!settings.admin) : null; }
  var cached = settings.url ? keptCopy() : null;
  if (cached) use(cached, true);
  else if (settings.url && settings.key) { $('attn-wait').replaceChildren(UI.skeleton('lines', 2)); $('flow-wait').replaceChildren(UI.skeleton('strip', 6)); } // the shape of what is coming, only when there is no copy to draw
  fetchData();
})();
