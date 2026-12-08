/*
 * Settings page (2.1.0, admins who signed in): the company's name, short name, contact, logo, area names and "ship to"
 * place; My profile (your name, your email with your password, sign out everywhere else); and who changed what.
 * The script checks every change (a signed-in named admin, never the shared admin link), records it in Raw log first,
 * and refuses anything else. This page only asks. Names are only ever shown as text; the logo is a small picture made on
 * this computer (a square of at most 192 × 192 pixels, as a data: address) and only ever shown as an <img>.
 */
(function () {
  'use strict';
  var PAGE_VERSION = '1.43.3'; // app.js APP_VERSION

  var P = window.CH_PAGE, load = P.load, save = P.save; // refactor 2.1: the shared page helpers (common.js)
  var settings = load('ch.admin', {}) || {};
  var C = window.CH_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  var el = P.el; // refactor 2.1: CH_PAGE.el (common.js), the same as this page's own was for every call it makes
  var icon = P.icon, uuid = P.uuid, toast = P.toast;
  /** A new save starts: an earlier save's "Saved" goes away, so nothing says Saved while this one is still Saving…. */
  var untoast = P.untoast;
  function say(node, text) { node.textContent = text || ''; node.hidden = !text; }
  // By POST to CH_PAGE.address (the one rule, common.js); the sign-in guard also keeps the company's names. An answer that
  // cannot be read: "No connection. Try again."
  var R = P.requests(function () { return settings; }), ask = R.ask, get = R.get, post = R.post;
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : (window.CH_PAGE ? CH_PAGE.dayText(d) : d.toLocaleDateString()); }
  function dayTime(iso) { var d = new Date(iso); return isNaN(d) ? '' : day(iso) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }

  /** One ID per thing being saved, the same again after a failed try (so pressing Save twice changes it once). */
  var tries = {};
  function attempt(name, sig) { if (!tries[name] || tries[name].sig !== sig) tries[name] = { id: uuid(), sig: sig }; return tries[name].id; }
  function done(name) { delete tries[name]; }

  var S = { data: null, busy: false, view: 'company', next: null, gen: 0 }; // gen (review): counts what was drawn, so an older read never draws over a newer one

  /* ---------- loading ---------- */
  function fetchAll() {
    if (!settings.url || !settings.key) { if (window.CH_SIGNIN) CH_SIGNIN.show(); return Promise.resolve(); }
    if (!settings.session) { $('named-only').hidden = false; $('main').hidden = true; return Promise.resolve(); } // an admin link: sign in instead
    var A = window.CH_ADMIN, M = A && A.memo;
    S.hist = false; // Who changed what is read again when its view is open (now or later: loadHistory)
    RG.asked = null; // 1.39.0: the past batches beside Usual ranges are read again the next time the card is edited (rgLoadPast)
    // 2.7.1: the page's shape at once, then the last copy (this sign-in's own), then the fresh answer in ONE request
    var q = !S.data && M ? M.get('settings', settings.key) : null;
    if (q && q.data && q.data.settings) { $('main').hidden = false; S.data = q.data; drawAll(); if (window.CH_SETTINGS_FORMS) CH_SETTINGS_FORMS.draw(q.data); }
    else if (!S.data) shape();
    if (A && A.updated) A.updated($('updated'), S.data && S.data.at, true); else $('updated').textContent = 'Loading…';
    var withHist = S.view === 'history';
    if (withHist) histCopy();
    var got = loadSettings(withHist), mine = S.gen; // review: if anything newer is drawn meanwhile (a save's answer), this read is dropped
    // 2.7.1: the QuickBooks card (qb-export.js) shows its settings from this one answer (and at once from the copy): qbCopy, qbFirst
    if (!C.qbFirst) {
      C.qbCopy = S.data ? qbPart(S.data) : null;
      C.qbFirst = got.then(function (st) { return st && st.ok ? qbPart(st) : null; }, function () { return null; });
    }
    return got.then(function (st) {
      if (mine !== S.gen) return; // review: a newer answer was drawn meanwhile
      if (!st.ok) { if (A && A.updated) A.updated($('updated'), null, false); $('main').hidden = true; if (/Sign in with your own/.test(st.error || '')) { $('named-only').hidden = false; return; } throw new Error(st.error || 'The Sheet refused.'); }
      if (S.busy) return; // 1.24.3: a save is on its way; its own answer brings the page's fresh read
      took(st);
      if (S.view === 'history' && !S.hist) loadHistory(); // 2.5.0 / slice 7: read only while it is open (2.7.1: read with the settings when the page opens on it)
    }).catch(function (err) {
      if (mine !== S.gen) return;
      if (A && A.updated) A.updated($('updated'), S.data && S.data.at, false); else $('updated').textContent = '';
      $('problem').hidden = false;
      $('problem-text').textContent = 'Could not load the settings (' + (err.message || err) + '). Check the internet connection and press Refresh.';
    });
  }

  /**
   * A fresh settings answer: kept as this sign-in's copy, then drawn. 1.24.3: also the read that comes inside a save's own
   * answer (read_after, script 2.7.4), so a save needs no second request.
   */
  function took(st) {
    keep(st);
    drawAll();
    if (window.CH_SETTINGS_FORMS) CH_SETTINGS_FORMS.draw(st); // 2.3.0: the "What you track" tab (settings-forms.js)
  }

  /** A fresh settings answer becomes what the page knows is saved (kept as this sign-in's copy); drawing is the caller's. */
  function keep(st) {
    var A = window.CH_ADMIN, M = A && A.memo;
    S.gen++;
    $('problem').hidden = true; $('main').hidden = false;
    S.data = st;
    if (M) M.put('settings', settings.key, st);
    if (st.company && C.setCompany) C.setCompany(st.company);
    if (A && A.navScan && typeof st.scan === 'boolean') A.navScan(st.scan || paperPhotosOn()); // P4-B/2: "Scan a form" in the sidebar only while scanning is on; 1.41.0: or paper photos from phones are
    if (A && A.updated) A.updated($('updated'), st.at, false); else $('updated').textContent = 'Updated ' + new Date(st.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  /** 1.41.0: Photo of a paper form is on the phones (switched on, and photos on): its photos are checked on Scan a form. */
  function paperPhotosOn() { var CH = window.CH, f = CH && CH.formById && CH.formById('paper_photo'); return !!(f && CH.formOn && CH.formOn(f)); }

  /**
   * 2.7.1: ONE request. The settings alone, or (the page opened on "Who changed what") the settings and the history in one
   * bundle, with the history copy's "nothing changed" stamp. Until 2.7.1 this also asked for the QuickBooks card's first
   * look, which is on the Exports page now: the slowest part of the read, for nothing.
   * A script from before 2.7.1 refuses history in a bundle: then the settings alone, and the history on its own.
   */
  function loadSettings(withHist) {
    if (!withHist) return get('settings');
    var since = window.CH_ADMIN && CH_ADMIN.memo ? CH_ADMIN.memo.since('history', settings.key) : undefined;
    return get('bundle', since ? { parts: ['settings', 'history'], since: { history: since } } : { parts: ['settings', 'history'] }).then(function (j) {
      if (j && j.ok && j.parts && j.parts.settings) {
        var st = window.CH_SIGNIN ? CH_SIGNIN.guard(j.parts.settings) : j.parts.settings;
        if (st && st.ok) gotHistory(j.parts.history);
        return st;
      }
      if (j && !j.ok && /^(Unknown read|Say which reads)/.test(String(j.error || ''))) return get('settings'); // an older script (loadHistory follows)
      return j; // a refusal of the whole request (signed out, …)
    });
  }
  /** The QuickBooks card's part of a settings answer, shaped as read quickbooks answers it; null from a script before 2.7.1. */
  function qbPart(st) { return st && st.qb && st.qb.settings ? { ok: true, settings: st.qb.settings, defaults: st.qb.defaults, max_bills: st.qb.max_bills, date_formats: st.qb.date_formats, suspended: st.suspended, company: st.company, qbd: st.qbd } : null; } // 2.14.0: qbd, the Desktop settings
  /** 2.7.1: before the first read answers, the page's own shape: every heading, label and Edit button, with "…" for each value. */
  function shape() {
    $('main').hidden = false;
    var wait = function (id, labels) { $(id).replaceChildren.apply($(id), labels.map(function (l) { var dd = el('dd'); if (window.CH_ADMIN && CH_ADMIN.pending) CH_ADMIN.pending(dd); else dd.textContent = '…'; return el('div', {}, [el('dt', { text: l }), dd]); })); };
    wait('names-read', ['Company name', 'Short name', 'Support contact']);
    wait('words-read', ['Names', 'Ships to']);
    wait('season-read', ['Season']);
    wait('defaults-read', ['Target moisture', 'Standard package weight', 'Packages per pallet', 'Copies per label']);
    wait('invoice-read', ['Price per lb', 'From', 'Bill to', 'Invoice numbers', 'Terms']); // P3-C
    wait('facts', ['Batchstory version', 'Connected to Batchstory HQ', 'Admins who can sign in']);
    if (window.CH_ADMIN && CH_ADMIN.pending) CH_ADMIN.pending($('logo-what'));
    $('logo-now').style.visibility = 'hidden'; // (no picture yet: not a broken one)
    Array.prototype.forEach.call(document.querySelectorAll('.settings-page .sec-edit, #logo-actions .btn, #logo-file, #ranges-more, #receipts-box input'), function (n) { n.disabled = true; }); // nothing is changed before it is read
    $('logo-choose').classList.add('is-off');
  }

  function drawAll() {
    var d = S.data, st = d.settings;
    var paused = !!d.suspended;
    $('paused-banner').hidden = !paused;
    $('paused-title').textContent = (C.company || 'This company') + ' is paused by Batchstory.';
    Array.prototype.forEach.call(document.querySelectorAll('.settings-page form button[type=submit], #logo-actions .btn, #logo-file, .sec-edit, #ranges-more, #receipts-box input'), function (n) { n.disabled = paused; }); // (cancelling your own email change works while paused)
    $('logo-choose').classList.toggle('is-off', paused);
    S.next = null; $('logo-pending').value = '';
    SECS.forEach(function (k) { FILL[k](); editing(k, false); say($(k + '-err'), ''); }); // 1.24.3: a fresh answer also clears a "Not saved" note
    say($('logo-err'), '');
    drawLogo();
    drawFacts();
    drawProfile();
    if (bar) { bar.saved(); barErr(''); bar.bar.querySelector('.btn-primary').disabled = paused; }
    if (S.toSection) { var t = S.toSection; S.toSection = ''; afterLoad(function () { toSection(t); }); } // a link to one section (Pick lists → Current season)
  }

  /* ---------- Company: each section is read first; Edit turns it into fields; one Save bar saves them all ---------- */
  var SECS = ['names', 'words', 'season', 'defaults', 'ranges', 'receipts', 'invoice'];
  var TITLE = { names: 'company details', words: 'work areas', season: 'current season', defaults: 'production defaults', ranges: 'usual ranges', receipts: 'delivery receipts', invoice: 'invoices', logo: 'logo', quickbooks: 'QuickBooks export' };
  function row(label, value, tip) { // tip: a short definition behind an (i) beside the label (admin.js infoTip)
    var dd = el('dd');
    if (value) dd.textContent = value; else if (window.CH_ADMIN && CH_ADMIN.none) CH_ADMIN.none(dd);
    return el('div', {}, [el('dt', {}, [label, tip && window.CH_ADMIN && CH_ADMIN.infoTip ? CH_ADMIN.infoTip(label, tip) : null]), dd]);
  }
  function rows(id, list) { $(id).replaceChildren.apply($(id), list.map(function (r) { return row(r[0], r[1], r[2]); })); }
  var FILL = {
    names: function () {
      var d = S.data, st = d.settings;
      $('s-company').value = st.company_name;
      $('s-company-hint').textContent = d.standard && d.standard.company_name && d.standard.company_name !== st.company_name ? 'Before it was changed here: ' + d.standard.company_name + '.' : '';
      $('s-short').value = st.short_name || '';
      // 2.7.2 / 1.24.0: the support contact is a person on People (their ID is kept, so a rename follows), or a typed name
      // ("Someone else…") for a person who is not on People yet. Phones only ever get the name.
      var sel = $('s-contact'), people = d.contacts || [], was = d.contact_was || null;
      // review I1: a saved person who can no longer be the contact (switched off, no email, gone) stays in the list, marked, and
      // stays selected, so the read view and the boxes agree and a save of anything else never clears them by accident
      var WHY = { off: 'switched off', no_email: 'no email', gone: 'no longer on People', name: 'cannot be shown' };
      var stale = was && was.id === st.contact_user ? el('option', { value: was.id, text: (was.name || was.id) + ' (' + (WHY[was.why] || 'not available') + ')' }) : null;
      sel.replaceChildren.apply(sel, people.map(function (p) { return el('option', { value: p.id, text: p.name }); }).concat([stale, el('option', { value: '', text: 'Someone else…' })].filter(Boolean)));
      var picked = st.contact_user && (stale || people.some(function (p) { return p.id === st.contact_user; })) ? st.contact_user : '';
      sel.value = picked;
      S.contactTouched = false; // only a choice the admin makes in this box is ever sent (pending)
      $('s-contact-other').hidden = !!picked;
      $('s-contact-other').value = st.contact_name || '';
      var shown = st.contact_shown || st.contact_name;
      $('s-contact-word').textContent = shown;
      rows('names-read', [['Company name', st.company_name], ['Short name', st.short_name || '', 'Shown on phones where the full name does not fit.'],
        ['Support contact', shown, 'The person the field app tells workers to ask, as in "Ask ' + shown + '". The field app shows only the name. Their email address is the reply-to on every email the app sends.']]);
      if (stale) $('names-read').appendChild(el('p', { className: 'hint', id: 'contact-stale', text: (was.name || 'The person picked as support contact') + ' is ' + (WHY[was.why] || 'not available') + ', so workers are told to ask ' + shown + '. Press Edit to pick someone else.' }));
    },
    words: function () {
      var d = S.data, st = d.settings;
      ['fermentation', 'roasting', 'making'].forEach(function (a) {
        var i = $('s-area-' + a);
        i.value = st.areas[a] || '';
        i.placeholder = (d.standard && d.standard.areas && d.standard.areas[a]) || '';
      });
      // 1.24.4: "Ships to" (the ship_to setting) sits with the area names: it names where packages from roasting go
      $('s-ship').value = st.ship_to || '';
      $('s-ship-hint').textContent = shipTip(st.ship_to);
      rows('words-read', [['Names', ['fermentation', 'roasting', 'making'].map(function (a) { return st.areas[a] || (d.standard && d.standard.areas && d.standard.areas[a]) || ''; }).filter(Boolean).join(' · ')],
        ['Ships to', st.ship_to || '', shipTip(st.ship_to)]]);
    },
    season: function () {
      var cur = String(S.data.season || '');
      $('s-season').value = cur;
      rows('season-read', [['Season', cur]]);
      if (!cur) $('season-read').appendChild(el('p', { className: 'hint', text: 'Not set yet. Set it before the first new ferment of the season.' }));
    },
    defaults: function () { // 1.36.0 (FORMS-POLISH 4): four one-entry lists shown as numbers; an older script sends none, and the section stays hidden
      var v = S.data.defaults;
      $('sec-defaults').hidden = !v;
      if (!v) return;
      S.defDrawn = drawDefaults(v); // release review M-A: what the boxes showed, so only a box changed by hand is ever sent
      var b = moistBand(v[DEF.moist]), first = function (k) { return (v[k] || [])[0] || ''; };
      rows('defaults-read', [['Target moisture', (b.low === null ? '' : b.low + ' to ') + b.high + '%'], ['Standard package weight', (first(DEF.pkg) || '30') + (numOf(first(DEF.pkg) || '30') === null ? '' : ' lbs')],
        ['Packages per pallet', first(DEF.pallet), 'Ship counts the packages on a pallet towards it. Empty: no count.'], ['Copies per label', first(DEF.copies) || '2', 'Labels printed for each package, 1 to 4.']]);
    },
    ranges: function () { drawRanges(); }, // 1.39.0 (NEXT-UX item 2): below
    receipts: function () { // 1.39.0 (NEXT-UX item 3): two switches, no Edit; an older script sends none, and the section stays hidden
      var v = S.data.receipts;
      $('sec-receipts').hidden = !v; $('toc-receipts').hidden = !v;
      if (!v) return;
      $('s-receipts').checked = v.receipts !== 'off';
      $('s-receipt-amounts').checked = v.receipt_amounts !== 'off';
      rcShow();
    },
    invoice: function () { // P3-C: the invoice per pallet (Finances → Invoices); an older script sends none, and the section stays hidden
      var v = S.data.invoice;
      $('sec-invoice').hidden = !v;
      if (!v) return;
      INV_FIELDS.forEach(function (f) { $(f[1]).value = v[f[0]] || ''; });
      var prefix = v.invoice_prefix || 'INV';
      rows('invoice-read', [['Price per lb', v.invoice_price_usd ? 'US$ ' + v.invoice_price_usd : '', 'What the US company pays for a pound of nibs. Needed before an invoice can be made.'],
        ['From', v.invoice_from || ''], ['Bill to', v.invoice_bill_to || ''], ['Invoice numbers', prefix + '-0001, ' + prefix + '-0002…'], ['Terms', v.invoice_terms || '']]);
      if (!v.invoice_price_usd) $('invoice-read').appendChild(el('p', { className: 'hint', id: 'invoice-noprice', text: 'Set the price per lb before making the first invoice.' }));
    },
  };
  /* 1.36.0 (FORMS-POLISH 4): Production defaults. Stored as lists on the Lists tab (the phones, the dashboard and labels read them
   * there); changed with list_add then list_remove, so a list is never left empty part-way. Numbers only. */
  var DEF = { moist: 'Target moisture', pkg: 'Standard package lbs', pallet: 'Packages per pallet', copies: 'Label copies' };
  function numOf(t) { var v = String(t == null ? '' : t).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(v) ? Number(v) : null; }
  /** The band as the server works it out (Code.gs targetBandOf_): numbers above 0 and at most 30; none: 7; one: 6 to it when 6 is below. */
  function moistBand(list) {
    var ok = (list || []).filter(function (t) { var n = numOf(t); return n !== null && n > 0 && n <= 30; });
    var nums = ok.map(numOf), high = nums.length ? Math.max.apply(null, nums) : 7, low = nums.length >= 2 ? Math.min.apply(null, nums) : 6 < high ? 6 : null;
    var textOf = function (n) { return ok.filter(function (t) { return numOf(t) === n; })[0] || String(n); };
    return { high: high, low: low, set: nums.length > 0, two: nums.length >= 2, highText: textOf(high), lowText: low === null ? '' : textOf(low) };
  }
  /*
   * Release review M-A (2.20.0): the boxes draw what the lists hold, and only a box changed by hand is ever sent. A value that is
   * not a plain number (typed on the old Lists page, say "30 lbs") is shown as it is, with a quiet hint, and blocks nothing until
   * that box is changed. A list's other entries (a second package weight, a moisture between the two ends) are named in the hint
   * and never taken off unless the change makes them wrong (a moisture outside the new band).
   */
  var DEF_GROUPS = [
    { key: 'moist', list: DEF.moist, boxes: ['s-moist-low', 's-moist-high'], hint: 's-moist-hint' },
    { key: 'pkg', list: DEF.pkg, boxes: ['s-pkg'], hint: 's-pkg-hint' },
    { key: 'pallet', list: DEF.pallet, boxes: ['s-pallet'], hint: 's-pallet-hint' },
    { key: 'copies', list: DEF.copies, boxes: ['s-copies'], hint: 's-copies-hint' },
  ];
  var NOT_A_NUMBER = 'Not a number: enter one to replace it.';
  function okPct(t) { var n = numOf(t); return n !== null && n > 0 && n <= 30; }
  function hintSay(id, text) { var h = $(id); if (!h) return; h.textContent = text || ''; h.hidden = !text; }
  /** Fills the boxes from v (read settings → defaults); answers {box id: text drawn, shown: {group key: [list values the boxes stand for]}}. */
  function drawDefaults(v) {
    var drawn = { shown: {} };
    DEF_GROUPS.forEach(function (g) {
      var L = (v[g.list] || []).slice(), hint = '';
      if (g.key === 'moist') {
        var clean = L.every(okPct), b = moistBand(L);
        $('s-moist-low').value = clean && b.two ? b.lowText : ''; $('s-moist-low').placeholder = clean && b.low !== null ? String(b.low) : '';
        $('s-moist-high').value = !L.length ? '' : clean ? b.highText : L.join(', '); $('s-moist-high').placeholder = '7';
        var mid = clean && b.two ? L.filter(function (t) { return t !== b.lowText && t !== b.highText; }) : [];
        hint = !clean ? NOT_A_NUMBER : mid.length ? 'Also on the list: ' + mid.join(', ') + '. The band is the lowest to the highest.' : '';
        drawn.shown.moist = clean ? [b.two ? b.lowText : '', b.highText].filter(function (x) { return x && L.indexOf(x) >= 0; }) : L; // what the two boxes showed
      } else {
        var box = g.boxes[0], one = L[0] || '';
        $(box).value = one;
        $(box).placeholder = g.key === 'pkg' ? '30' : g.key === 'copies' ? '2' : '';
        var bad = one && numOf(one) === null;
        hint = [bad ? NOT_A_NUMBER : '', L.length > 1 ? 'Also on the list: ' + L.slice(1).join(', ') + '. Only the first is used.' : ''].filter(Boolean).join(' ');
        drawn.shown[g.key] = one ? [one] : [];
      }
      hintSay(g.hint, hint);
      g.boxes.forEach(function (id) { drawn[id] = $(id).value; });
    });
    return drawn;
  }
  /** The groups whose boxes were changed by hand: {problem} or {lists: {name: [values]}, groups: [group keys]}. Empty = the standard value. */
  function defaultsWanted() {
    var D = S.defDrawn || {}, t = function (id) { return tidy($(id).value).replace(',', '.'); };
    var touched = DEF_GROUPS.filter(function (g) { return g.boxes.some(function (id) { return tidy($(id).value) !== tidy(D[id]); }); });
    var lists = {}, keys = touched.map(function (g) { return g.key; });
    var on = function (k) { return keys.indexOf(k) >= 0; };
    var pct = function (v) { return okPct(v) && /^\d+(\.\d)?$/.test(v); };
    if (on('moist')) {
      var lo = t('s-moist-low'), hi = t('s-moist-high');
      if (lo && !hi) return { problem: ['Type where the target moisture ends, like 6 to 8.', $('s-moist-high')] };
      if (lo && !pct(lo)) return { problem: ['The target moisture is a number of % above 0 and at most 30, like 6.', $('s-moist-low')] };
      if (hi && !pct(hi)) return { problem: ['The target moisture is a number of % above 0 and at most 30, like 8.', $('s-moist-high')] };
      if (lo && hi && numOf(lo) > numOf(hi)) return { problem: ['The target moisture starts at the lower number, like 6 to 8.', $('s-moist-low')] };
      lists[DEF.moist] = !hi ? [] : lo && numOf(lo) !== numOf(hi) ? [lo, hi] : [hi];
    }
    if (on('pkg')) {
      var pkg = t('s-pkg');
      if (pkg && !(/^\d+(\.\d{1,2})?$/.test(pkg) && numOf(pkg) > 0 && numOf(pkg) <= 1000)) return { problem: ['The standard package weight is a number of lbs, like 5 or 2.5.', $('s-pkg')] };
      lists[DEF.pkg] = pkg ? [pkg] : [];
    }
    if (on('pallet')) {
      var pal = t('s-pallet');
      if (pal && !(/^\d{1,3}$/.test(pal) && numOf(pal) >= 1)) return { problem: ['Packages per pallet is a whole number, like 40, or empty.', $('s-pallet')] };
      lists[DEF.pallet] = pal ? [pal] : [];
    }
    if (on('copies')) {
      var cop = t('s-copies');
      if (cop && !/^[1-4]$/.test(cop)) return { problem: ['Copies per label is a whole number from 1 to 4.', $('s-copies')] };
      lists[DEF.copies] = cop ? [cop] : [];
    }
    return { lists: lists, groups: keys };
  }
  /**
   * The list changes for the groups changed by hand. For each list: the add first, then (a one-number list) moves up until the
   * typed value is the first entry (the one used), then the removals; so at every point where a save could stop, the first entry
   * is the old value or the new one (the re-check, L-b). Only what the box showed is taken off; a list's other entries stay,
   * except a moisture outside the new band (it would change the band typed). now: the lists as read; want: defaultsWanted().lists.
   */
  function defaultsOps(now, want) {
    var same = function (a, b) { return a === b || (numOf(a) !== null && numOf(a) === numOf(b)); }, ops = [];
    var shown = (S.defDrawn && S.defDrawn.shown) || {};
    Object.keys(want).forEach(function (name) {
      var cur = now[name];
      if (!cur) return; // no such list on this Sheet: nothing to change
      var D = want[name], g = DEF_GROUPS.filter(function (x) { return x.list === name; })[0], list = cur.slice();
      D.forEach(function (v) { if (!cur.some(function (c) { return same(c, v); })) { ops.push({ action: 'list_add', list: name, value: v }); list.push(v); } });
      var gone;
      if (g.key === 'moist') {
        var lo = D.length ? Math.min.apply(null, D.map(numOf)) : null, hi = D.length ? Math.max.apply(null, D.map(numOf)) : null, ends = shown.moist || [];
        gone = cur.filter(function (c) { if (D.some(function (v) { return same(c, v); })) return false; var n = numOf(c); return ends.indexOf(c) >= 0 || !D.length || n === null || n < lo || n > hi; }); // what the boxes showed and was changed, and anything the new band would not hold
      } else {
        gone = (shown[g.key] || []).filter(function (c) { return cur.indexOf(c) >= 0 && !D.some(function (v) { return same(c, v); }); });
        if (D.length) { // the typed value moved up to the top, past everything above it (the old value included, taken off after)
          var at = -1; list.forEach(function (c, i) { if (at < 0 && same(c, D[0])) at = i; });
          for (var k = 0; k < at; k++) ops.push({ action: 'list_move', list: name, value: list[at], dir: 'up', n: k });
        }
      }
      gone.forEach(function (c) { ops.push({ action: 'list_remove', list: name, value: c }); });
    });
    return ops;
  }
  function sendDefaults(ops) {
    var i = 0;
    function one() {
      if (i >= ops.length) return Promise.resolve('Production defaults saved. Phones get them the next time they refresh.');
      var op = ops[i], name = 'def|' + op.list + '|' + op.action + '|' + op.value + (op.dir ? '|' + op.n : '');
      return post({ action: op.action, entry_id: attempt(name, name), list: op.list, value: op.value, dir: op.dir }).then(function (r) {
        if (!went(r)) { if (!r.retry) done(name); throw refusal(r); }
        done(name);
        var d = S.data.defaults || (S.data.defaults = {}), cur = (d[op.list] || []).slice();
        if (Array.isArray(r.items)) d[op.list] = r.items;
        else if (op.action === 'list_add') d[op.list] = cur.concat([op.value]);
        else if (op.action === 'list_move') { var j = cur.indexOf(op.value); if (j > 0) { cur[j] = cur[j - 1]; cur[j - 1] = op.value; } d[op.list] = cur; }
        else d[op.list] = cur.filter(function (c) { return c !== op.value; });
        i++; return one();
      });
    }
    return one();
  }
  /*
   * 1.39.0 (NEXT-UX item 2, chunk G): Usual ranges. One Settings row, usual_ranges: JSON text of {key: [low, high]} for the
   * readings an admin saved (ranges.js KEYS); a reading not in it uses the product default. The server checks every range with
   * ranges.js's rules (refused whole, nothing written) and records the change with its old value in Raw log first; the page
   * sends from = the read's ranges.text, so a change made meanwhile is never overwritten. A range only marks a reading Low or
   * High: nothing is ever blocked.
   * - Rows: one per reading whose question is asked (any of its questions, on a form that is on), grouped by area; Final moisture
   *   shows Target moisture (Production defaults) with a link up to it. Read: the range in words, "Changed" (saved and not the
   *   default) or "Suggested" (a starting guess not saved yet: phones do not warn on it until it is). Edit: two boxes and the
   *   default under the name. Past batches: "Your last 20: 46 to 51" from the records (ranges.js usual: the 10th to 90th
   *   percentile of the last 20 readings, only with 8 or more), worked out in this page from read data.
   * - Saved: every reading saved before (with what its boxes hold), every reading whose boxes differ from the default, and a
   *   suggested one whose boxes were changed by hand or filled (saving it is how it is confirmed; the Save bar says "Confirms: …").
   *   Reset to defaults resets the rows shown; a reading whose question is off keeps what is saved. Each end is rounded to 2
   *   decimals as the server does (rgEnd).
   */
  var R = window.CH_RANGES;
  var RG_GROUPS = [['ferment', 'Fermenting and drying'], ['roast', 'Roasting'], ['making', 'Making']];
  var RG = { built: '', rows: {}, touched: {}, reset: false, past: null, asked: null };
  function rgUnit() { var v = S.data && S.data.ranges; return (v && v.unit) || (C.units || {}).makingTemp || ''; }
  function rgDefault(k) { var v = S.data.ranges, d = v && v.defaults && v.defaults[k]; return Array.isArray(d) ? d : R.defaults(rgUnit())[k]; }
  function rgSaved(k) { var s = (S.data.ranges && S.data.ranges.saved) || {}; return Object.prototype.hasOwnProperty.call(s, k) && Array.isArray(s[k]) ? s[k] : null; }
  function rgSame(a, b) { return !!a && !!b && a[0] === b[0] && a[1] === b[1]; }
  function rgText(r, unit) { return R.text(r, unit).replace(/ %$/, '%'); } // "6 to 8%", as Production defaults writes it
  function rgBox(v) { return v === null || v === undefined ? '' : String(v); }
  /** Is any question of this reading asked? Without schema.js yet (the page's first draw): yes. */
  function rgAsked(qs) {
    var H = window.CH;
    if (!H || !H.FORMS || !H.formOn || !H.fieldOn) return true;
    return qs.some(function (q) {
      var f = H.FORMS.filter(function (x) { return x.id === q[0]; })[0], fld = null;
      if (!f || !H.formOn(f)) return false;
      if (!q[1]) return true;
      H.eachField(f, function (x, path) { if (path === q[1]) fld = x; });
      return !fld || H.fieldOn(fld);
    });
  }
  var RG_MOIST = [['finish_drying', 'moisture']]; // Final moisture (Finish drying), shown with Target moisture
  /** The rows, built once for a set of readings (FILL only sets their values, so a redraw never drops what was typed). */
  function rgBuild() {
    var keys = R.KEYS.filter(function (k) { return rgAsked(R.INFO[k].questions); }), moist = rgAsked(RG_MOIST);
    var sig = keys.join(',') + '|' + moist + '|' + rgUnit();
    if (RG.built === sig) return;
    RG.built = sig; RG.rows = {};
    var first = true;
    var groups = RG_GROUPS.map(function (g) {
      var ks = keys.filter(function (k) { return R.INFO[k].group === g[0]; }), rows = ks.map(rgRow);
      if (g[0] === 'ferment' && moist) { var at = ks.indexOf('tent_temp'); rows.splice(at < 0 ? ks.filter(function (k) { return k !== 'tent_humidity'; }).length : at, 0, rgMoistRow()); }
      if (!rows.length) return null;
      var label = el('div', { className: 'rg-label', 'aria-hidden': 'true' }, [el('span', { text: g[1] }), first ? el('span', { className: 'rg-past-h', text: 'Past batches' }) : null]);
      first = false;
      return el('div', { className: 'rg-group', role: 'group', 'aria-label': g[1] }, [label, el('div', { className: 'fx-box rg-box' }, rows)]);
    }).filter(Boolean);
    $('ranges-body').replaceChildren.apply($('ranges-body'), groups);
  }
  function rgRow(k) {
    var info = R.INFO[k], id = 'rg-' + k, unit = R.unitOf(k, rgUnit());
    var msg = el('p', { className: 'field-msg bad rg-msg', id: id + '-msg', role: 'alert', hidden: true });
    var box = function (end) {
      var i = el('input', { type: 'text', id: id + '-' + end, inputmode: 'decimal', maxlength: '8', autocomplete: 'off', 'aria-label': info.label + (end === 'lo' ? ' from' : ' to') + ', in ' + unit, 'aria-describedby': id + '-msg' });
      i.addEventListener('input', function () { RG.touched[k] = true; rgPending(); }); // (before the Save bar looks: the form's own listener comes after)
      i.addEventListener('change', function () { rgMark(k); });
      return i;
    };
    var o = { lo: box('lo'), hi: box('hi'), badge: el('span', { className: 'badge plain rg-badge', hidden: true }), text: el('span', { className: 'rg-text' }), line: el('span', { className: 'rg-line' }), past: el('span', { className: 'rg-past' }), msg: msg };
    o.row = el('div', { className: 'rg-row', id: id, 'data-key': k }, [
      el('div', { className: 'rg-name' }, [el('span', { className: 'rg-title' }, [el('span', { id: id + '-n', text: info.label })]), o.line]),
      el('div', { className: 'rg-range' }, [o.text, o.badge, el('span', { className: 'rg-in' }, [o.lo, el('span', { text: 'to' }), o.hi, el('span', { text: unit })])]),
      o.past, msg]);
    RG.rows[k] = o;
    return o.row;
  }
  function rgMoistRow() {
    var link = el('a', { className: 'rg-link', href: '#sec-defaults', 'aria-label': 'Target moisture, in Production defaults', text: 'Target moisture ↑' });
    link.addEventListener('click', function (ev) { ev.preventDefault(); toSection('sec-defaults'); });
    var o = { text: el('span', {}), past: el('span', { className: 'rg-past' }), line: el('span', { className: 'rg-line', text: 'From Production defaults' }) };
    o.row = el('div', { className: 'rg-row', id: 'rg-final_moisture', 'data-key': 'final_moisture' }, [
      el('div', { className: 'rg-name' }, [el('span', { className: 'rg-title' }, [el('span', { text: 'Final moisture' })]), o.line]),
      el('div', { className: 'rg-range' }, [o.text, link]), o.past]);
    RG.rows.final_moisture = o;
    return o.row;
  }
  /** Final moisture's range: Target moisture as Production defaults shows it (none set: 6 to 7). */
  function rgMoist() { var b = moistBand(((S.data.defaults || {})[DEF.moist]) || []); return [b.low, b.high]; }
  function drawRanges() {
    var v = S.data.ranges, on = !!(v && R);
    $('sec-ranges').hidden = !on; $('toc-ranges').hidden = !on;
    if (!on) return;
    if (!$('ranges-tip').firstChild && window.CH_ADMIN && CH_ADMIN.infoTip) $('ranges-tip').appendChild(CH_ADMIN.infoTip('Usual ranges', 'A reading outside its range shows Low or High on the phone, on Home and on the batch pages. Changing a range also changes how past readings are marked. A Suggested range is a starting guess: phones warn on it once it is saved.'));
    rgBuild();
    if (!S.inShown) { RG.touched = {}; RG.reset = false; } // (a save's "showing what is hoped" keeps them: the boxes keep what was typed)
    say($('ranges-err'), '');
    if (!S.inShown) $('ranges-pending').value = '';
    Object.keys(RG.rows).forEach(function (k) {
      var o = RG.rows[k];
      if (k === 'final_moisture') { o.text.textContent = rgText(rgMoist(), '%'); return; }
      var saved = rgSaved(k), d = rgDefault(k), r = saved || d, unit = R.unitOf(k, rgUnit());
      o.lo.value = rgBox(r[0]); o.hi.value = rgBox(r[1]);
      o.text.replaceChildren(rgText(r, unit) ? document.createTextNode(rgText(r, unit)) : el('span', { className: 'rg-none', text: 'No limit' }));
      var guess = !!R.INFO[k].guess && !saved, changed = !!saved && !rgSame(saved, d);
      o.badge.hidden = !guess && !changed; o.badge.textContent = guess ? 'Suggested' : changed ? 'Changed' : '';
      o.line.textContent = (guess ? 'Suggested ' : 'Default ') + (rgText(d, unit) || 'no limit'); // (editing: the badge gives way to the boxes)
      rgMsg(k, '');
    });
    rgPast();
  }
  /** A row's message, under it. note: about Fill from past batches, not the boxes (a warning, the boxes stay as they are). */
  function rgMsg(k, text, note) {
    var o = RG.rows[k];
    if (!o || !o.msg) return;
    say(o.msg, text);
    o.msg.className = 'field-msg rg-msg ' + (note ? 'warn' : 'bad');
    o.row.classList.toggle('is-error', !!text && !note);
    [o.lo, o.hi].forEach(function (i) { i.setAttribute('aria-invalid', text && !note ? 'true' : 'false'); });
  }
  /**
   * A box's end as the server keeps it (Code.gs rangeRound_): a number rounded to at most 2 decimals (-0 is 0); blank stays blank,
   * and text that is not a number goes to check() as it is ("Enter a number."). So the page checks and sends what the server keeps.
   */
  function rgEnd(v) {
    var t = String(v == null ? '' : v).trim();
    if (t === '') return '';
    var n = Number(t.replace(/^'/, '').replace(',', '.'));
    if (!isFinite(n)) return t;
    var r = Math.round(n * 100) / 100;
    return r === 0 ? 0 : r;
  }
  function rgCheck(k) { var o = RG.rows[k]; return R.check(k, rgEnd(o.lo.value), rgEnd(o.hi.value), rgUnit()); }
  function rgMark(k) { rgMsg(k, rgCheck(k).error || ''); }
  function rgMarkAll() { R.KEYS.forEach(function (k) { if (RG.rows[k]) rgMark(k); }); }
  /** The one stored form, as the server keeps it: the keys in ranges.js order, then conche_unit with conche_temp; '' for none. */
  function rgCanon(o) {
    var out = {}, any = false;
    R.KEYS.forEach(function (k) { if (o && Object.prototype.hasOwnProperty.call(o, k)) { out[k] = [o[k][0], o[k][1]]; any = true; } });
    if (!any) return '';
    if (out.conche_temp) out.conche_unit = rgUnit();
    return JSON.stringify(out);
  }
  /** {} (no change, or no Usual ranges), {problem: [first box]}, or {change: true, text}. */
  function rangesWanted() {
    var v = S.data && S.data.ranges;
    if (!v || !R) return {};
    var out = {}, bad = null, confirm = [];
    R.KEYS.forEach(function (k) {
      var o = RG.rows[k];
      if (!o) { if (rgSaved(k)) out[k] = rgSaved(k); return; } // a reading whose question is off keeps what is saved (Reset too: it resets the rows shown)
      var saved = RG.reset ? null : rgSaved(k), c = rgCheck(k);
      if (c.error) { if (!bad) bad = o.lo; return; }
      if (saved || !rgSame(c.range, rgDefault(k)) || (R.INFO[k].guess && RG.touched[k])) {
        out[k] = c.range;
        if (R.INFO[k].guess && !rgSaved(k)) confirm.push(R.INFO[k].label); // a Suggested range typed in or filled: saving confirms it (phones then warn on it)
      }
    });
    if (bad) return { problem: [bad] };
    var text = rgCanon(out), was = rgCanon(R.clean(v.text || '', rgUnit()));
    return text === was ? {} : { change: true, text: text, confirm: confirm };
  }
  /** Sets every shown reading's boxes and marks the card changed (Fill from past batches, Reset to defaults). */
  function rgChanged() { rgPending(); if (bar) { bar.check(); barNote(); } }
  /** The Save bar sees what the card would save in a hidden box (a reset, or a suggested range typed again as it was, changes no box). */
  function rgPending() { var w = S.data ? rangesWanted() : {}; $('ranges-pending').value = w.change ? 'save ' + w.text : ''; }
  function rgFill() {
    if (!S.data || !S.data.ranges || S.data.suspended) return;
    if (!S_EDIT.ranges) editing('ranges', true);
    if (!RG.past) { say($('ranges-err'), ''); rgLoadPast().then(function () { if (S_EDIT.ranges && RG.past) rgFill(); }); return; } // the figures first
    var filled = 0, unit = rgUnit();
    say($('ranges-err'), '');
    R.KEYS.forEach(function (k) {
      var o = RG.rows[k], u = RG.past && RG.past[k];
      if (!o || !u) return;
      if (u.low === u.high) { rgMsg(k, 'Not enough spread in past batches.', true); return; } // review (coordinator, 4 Dec): equal ends are refused
      var c = R.check(k, u.low, u.high, unit); // again, before filling: a pair the server would refuse never reaches the boxes
      if (c.error) { rgMsg(k, c.error, true); return; }
      o.lo.value = rgBox(c.range[0]); o.hi.value = rgBox(c.range[1]); RG.touched[k] = true; rgMsg(k, ''); filled++;
    });
    if (!filled && !$('ranges-body').querySelector('.rg-msg:not([hidden])')) say($('ranges-err'), RG.failed ? 'Could not load past batches. Press Refresh and try again.' : 'Not enough past batches to fill from.');
    rgChanged();
  }
  function rgReset() {
    if (!S.data || !S.data.ranges || S.data.suspended) return;
    if (!S_EDIT.ranges) editing('ranges', true);
    say($('ranges-err'), '');
    R.KEYS.forEach(function (k) { var o = RG.rows[k]; if (!o) return; var d = rgDefault(k); o.lo.value = rgBox(d[0]); o.hi.value = rgBox(d[1]); rgMsg(k, ''); }); // the rows shown only: a reading whose question is off keeps its range
    RG.reset = true; RG.touched = {};
    rgChanged();
  }
  if (window.CH_ADMIN && CH_ADMIN.ui && CH_ADMIN.ui.menu) CH_ADMIN.ui.menu($('ranges-more'), [{ label: 'Fill from past batches', onSelect: rgFill }, { label: 'Reset to defaults', onSelect: rgReset }]);
  /** "Your last 20: 46 to 51", a muted dash with fewer than 8 records, "…" while the records load. */
  function rgPast() {
    Object.keys(RG.rows).forEach(function (k) {
      var o = RG.rows[k], u = RG.past ? RG.past[k] : undefined;
      o.past.classList.toggle('none', !u);
      if (u) o.past.textContent = 'Your last ' + u.n + ': ' + u.low + ' to ' + u.high;
      else if (RG.past) { o.past.textContent = ''; if (window.CH_ADMIN && CH_ADMIN.none) CH_ADMIN.none(o.past); else o.past.textContent = '–'; }
      else { o.past.textContent = ''; if (window.CH_ADMIN && CH_ADMIN.pending) CH_ADMIN.pending(o.past); else o.past.textContent = '…'; }
    });
  }
  function rgDay(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v == null ? '' : v)); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : null; }
  function rgOldestFirst(rows, col) { return rows.map(function (r, i) { return [rgDay(r[col]), i, r]; }).sort(function (a, b) { return ((a[0] === null ? Infinity : a[0]) - (b[0] === null ? Infinity : b[0])) || a[1] - b[1]; }).map(function (x) { return x[2]; }); }
  function rgClock(t) { var m = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?\s*$/.exec(String(t == null ? '' : t)); if (!m) return null; var h = +m[1], ap = m[3] && m[3].toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return h * 60 + +m[2]; }
  function rgNum(v) { if (C.toNumber) return C.toNumber(v); var n = v === '' || v === null || v === undefined ? NaN : Number(v); return isFinite(n) ? n : null; }
  /** Each reading's past values, oldest first, from read data's tabs (spec § 2.8), then ranges.js usual: {key: {low, high, n} | null}. */
  function rgPastOf(T) {
    var unit = rgUnit(), vals = {};
    var col = function (tab, name, date) { return rgOldestFirst(T[tab] || [], date).map(function (r) { return r[name]; }); };
    var fs = rgOldestFirst(T['Ferments'] || [], 'Load date');
    vals.brix = fs.map(function (r) { return r['Brix']; });
    var done = fs.filter(function (r) { return rgDay(r['Load date']) !== null && rgDay(r['Unload date']) !== null; }); // finished fermenting
    vals.ferment_days = done.map(function (r) { return rgDay(r['Unload date']) - rgDay(r['Load date']); });
    var checks = T['Ferment checks'] || [];
    vals.peak_centre = done.map(function (f) { // the highest daily average of the centre probes
      var id = String(f['Ferment ID']), days = {};
      checks.forEach(function (c) {
        if (String(c['Ferment ID']) !== id) return;
        var ps = [1, 2, 3, 4, 5].map(function (i) { return rgNum(c['Centre ' + i + ' °C']); }).filter(function (x) { return x !== null; });
        var d = String(c['Date'] || '').slice(0, 10);
        if (ps.length && d) (days[d] = days[d] || []).push(ps.reduce(function (a, b) { return a + b; }, 0) / ps.length);
      });
      var avgs = Object.keys(days).map(function (d) { return days[d].reduce(function (a, b) { return a + b; }, 0) / days[d].length; });
      return avgs.length ? Math.max.apply(null, avgs) : null;
    });
    vals.final_moisture = fs.map(function (r) { var n = rgNum(r['Final moisture %']); return n !== null && n >= 0 && n <= 100 ? n : null; }); // a reading that cannot be right is left out (model.js moist)
    vals.tent_temp = col('Drying log', 'Tent temp °C', 'Date');
    vals.tent_humidity = col('Drying log', 'Tent humidity %', 'Date');
    var rs = rgOldestFirst(T['Roasts'] || [], 'Roast date');
    vals.roast_max_temp = rs.map(function (r) { return r['Max temp °C']; });
    vals.roast_minutes = rs.map(function (r) { var a = rgClock(r['Start time']), b = rgClock(r['Finish time']); return a === null || b === null ? null : (((b - a) % 1440) + 1440) % 1440; });
    var bs = rgOldestFirst(T['Batches'] || [], 'Finish date');
    vals.micron = bs.map(function (r) { return r['Final micron']; });
    vals.conche_temp = bs.map(function (r) { return r['Conche temp ' + unit]; });
    vals.conche_hours = bs.map(function (r) { return r['Conche hours']; });
    var out = {};
    Object.keys(vals).forEach(function (k) { out[k] = R.usual(vals[k], k === 'final_moisture' ? {} : { key: k, tempUnit: unit }) || null; });
    return out;
  }
  /**
   * Past batches, read when the card is first edited (once per load of the page's data; Refresh reads them again): this
   * sign-in's copy of read data at once (the dashboard's), then a fresh read ("nothing changed" when it can). Resolves when the
   * fresh figures are in (or could not be read).
   */
  function rgLoadPast() {
    if (RG.asked) return RG.asked;
    if (!S.data || !S.data.ranges || !R || !settings.session) return Promise.resolve();
    var M = window.CH_ADMIN && CH_ADMIN.memo, q = M ? M.get('data', settings.key) : null, copy = q && q.data && q.data.tabs ? q.data : null;
    if (copy) { RG.past = rgPastOf(copy.tabs); rgPast(); }
    var since = copy && typeof copy.rev === 'string' ? { since: copy.rev } : null;
    RG.asked = get('data', since).then(function (p) {
      if (p && p.ok && p.unchanged === true) return (C.withCopy && C.withCopy(p, copy)) || get('data');
      return p;
    }).then(function (p) {
      if (!p || !p.ok || !p.tabs) throw new Error('no data');
      if (M) M.put('data', settings.key, p);
      RG.past = rgPastOf(p.tabs); RG.failed = false; rgPast();
    }).catch(function () { RG.asked = null; if (!RG.past) { RG.past = {}; RG.failed = true; rgPast(); } });
    return RG.asked;
  }
  /* 1.39.0 (NEXT-UX item 3, chunk G): Delivery receipts. "Show amounts on receipts" only while receipts are on. */
  function rcShow() { $('rc-amounts-row').hidden = !$('s-receipts').checked; }
  $('s-receipts').addEventListener('change', rcShow);
  if (window.CH_ADMIN && CH_ADMIN.infoTip) {
    $('rc-on-tip').replaceWith(CH_ADMIN.infoTip('Receipt after each delivery', 'The phone offers a receipt to show or send to the farmer once a delivery is saved.'));
    $('rc-amounts-tip').replaceWith(CH_ADMIN.infoTip('Show amounts on receipts', 'The price and amount typed for that delivery. Never a balance or other payments.'));
  }

  // P3-C: [setting key, box ID] of the Invoices section, in the order they are sent
  var INV_FIELDS = [['invoice_price_usd', 's-inv-price'], ['invoice_from', 's-inv-from'], ['invoice_bill_to', 's-inv-billto'], ['invoice_prefix', 's-inv-prefix'], ['invoice_terms', 's-inv-terms']];
  /** 1.24.4: what "Ships to" is for, in the place's own name (never a hard-coded one); as Inventory says it (dashboard.js placeWord). */
  function shipTip(place) {
    place = tidy(place);
    return 'Where packages from roasting are shipped, such as your chocolate factory. ' +
      (place ? 'Shown on package labels and as \'At ' + place + '\' in Inventory.' : 'When it is set, it is shown on package labels and as \'At …\' in Inventory.');
  }
  $('s-ship').addEventListener('input', function () { $('s-ship-hint').textContent = shipTip($('s-ship').value); }); // the hint follows what is typed
  var S_EDIT = {};
  function editing(k, on) {
    S_EDIT[k] = !!on;
    var b = $(k + '-edit');
    if (!b) return; // 1.39.0: Delivery receipts has switches only, always shown
    if ($(k + '-fields')) $(k + '-fields').hidden = !on;
    if ($(k + '-read')) $(k + '-read').hidden = !!on; // (Usual ranges: one set of rows; .is-editing shows the boxes)
    if (k === 'ranges' && on) rgLoadPast(); // 1.39.0: its past batches are read only when it is edited (the page opens on one request)
    b.textContent = on ? 'Cancel' : 'Edit';
    b.setAttribute('aria-expanded', on ? 'true' : 'false');
    b.setAttribute('aria-label', (on ? 'Cancel changes to the ' : 'Edit the ') + TITLE[k]);
    $(k + '-edit').closest('.set-sec').classList.toggle('is-editing', !!on);
  }
  Array.prototype.forEach.call(document.querySelectorAll('.sec-edit'), function (b) {
    b.addEventListener('click', function () {
      var k = b.getAttribute('data-sec');
      if (!S.data) return;
      say($(k + '-err'), '');
      if (S_EDIT[k]) { FILL[k](); editing(k, false); if (bar) bar.check(); b.focus(); return; } // Cancel: this section back as it was
      editing(k, true);
      var first = ($(k + '-fields') || $(k + '-edit').closest('.set-sec')).querySelector('input:not([hidden]), select');
      if (first) first.focus();
    });
  });
  function tidy(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }
  function contactValue() { return tidy($('s-contact-other').value); } // the typed name: used when no person is picked, and kept underneath when one is
  $('s-contact').addEventListener('change', function () {
    S.contactTouched = true;
    var other = !$('s-contact').value;
    $('s-contact-other').hidden = !other;
    if (other) $('s-contact-other').focus();
  });

  /** What differs from what the page showed: [{part, ...}] in the order they are sent. Says what is wrong instead, if anything is. */
  function pending() {
    var d = S.data, st = d.settings, std = d.standard || {};
    var changes = [], parts = [], sections = [];
    var person = S.contactTouched ? $('s-contact').value : (st.contact_user || ''); // a User ID, or '' for a typed name; sent only when this box was changed by hand (review I1)
    var want = { company_name: tidy($('s-company').value), short_name: tidy($('s-short').value), contact_user: person, contact_name: person ? (st.contact_name || '') : contactValue() };
    if (!want.company_name) return { problem: ['names', 'Type the company\'s name.', $('s-company')] };
    if (!want.contact_name) return { problem: ['names', 'Pick the support contact, or type their name.', $('s-contact-other')] };
    Object.keys(want).forEach(function (k) { if (want[k] !== (st[k] || '')) changes.push({ key: k, from: st[k] || '', value: want[k] }); });
    if (changes.length) sections.push('names');
    var n = changes.length;
    ['fermentation', 'roasting', 'making'].forEach(function (a) {
      var v = tidy($('s-area-' + a).value), now = st.areas[a] || '';
      if (v === now || (!v && now === (std.areas || {})[a])) return; // empty = the standard name, which it already is
      changes.push({ key: 'area_' + a, from: now, value: v });
    });
    var ship = tidy($('s-ship').value); // 1.24.4: in Work areas (it was in Company details)
    if (ship !== (st.ship_to || '')) changes.push({ key: 'ship_to', from: st.ship_to || '', value: ship });
    if (changes.length > n) sections.push('words');
    var n2 = changes.length, inv = d.invoice; // P3-C: the Invoices section saves with the other settings, in the same company_settings
    if (inv) {
      for (var i = 0; i < INV_FIELDS.length; i++) {
        var k = INV_FIELDS[i][0], box = $(INV_FIELDS[i][1]), v = tidy(box.value).replace(/^US\$\s*/i, '');
        if (k === 'invoice_price_usd' && v && !(/^\d+(\.\d{1,4})?$/.test(v) && Number(v) > 0 && Number(v) <= 1000)) return { problem: ['invoice', 'The price per lb is a plain number of US$ more than 0 and at most 1000, like 30 or 30.25, or empty.', box] };
        if (k === 'invoice_prefix' && !/^[A-Za-z0-9_-]{1,10}$/.test(v)) return { problem: ['invoice', 'The invoice number prefix is 1 to 10 letters, numbers, - or _ (like INV).', box] };
        if (v !== (inv[k] || '')) changes.push({ key: k, from: inv[k] || '', value: v });
      }
    }
    if (changes.length > n2) sections.push('invoice');
    var n3 = changes.length, rw = rangesWanted(); // 1.39.0 (NEXT-UX item 2): one JSON text; from = what the read gave (refused as stale if it changed meanwhile)
    if (rw.problem) return { problem: ['ranges', '', rw.problem[0]] }; // the row says what is wrong (rgMarkAll)
    if (rw.change) changes.push({ key: 'usual_ranges', from: d.ranges.text || '', value: rw.text });
    if (changes.length > n3) sections.push('ranges');
    var n4 = changes.length, rc = d.receipts; // 1.39.0 (NEXT-UX item 3)
    if (rc) {
      var rcOn = $('s-receipts').checked ? 'on' : 'off', rcAm = $('s-receipt-amounts').checked ? 'on' : 'off';
      if (rcOn !== rc.receipts) changes.push({ key: 'receipts', from: rc.receipts, value: rcOn });
      if (rcAm !== rc.receipt_amounts) changes.push({ key: 'receipt_amounts', from: rc.receipt_amounts, value: rcAm });
    }
    if (changes.length > n4) sections.push('receipts');
    if (changes.length) parts.push({ part: 'settings', changes: changes, secs: sections.slice() }); // secs: the sections these changes are in (1.24.3: a refusal says so in each)
    if (S.next) { parts.push({ part: 'logo' }); sections.push('logo'); }
    var season = tidy($('s-season').value), cur = String(d.season || '');
    if (season !== cur) {
      if (!/^\d{1,3}$/.test(season)) return { problem: ['season', 'The season is a whole number, like 3.', $('s-season')] };
      parts.push({ part: 'season', value: season, from: cur }); sections.push('season');
    }
    if (d.defaults) { // 1.36.0: Production defaults
      var dw = defaultsWanted();
      if (dw.problem) return { problem: ['defaults', dw.problem[0], dw.problem[1]] };
      var dops = defaultsOps(d.defaults, dw.lists);
      if (dops.length) { parts.push({ part: 'defaults', ops: dops, want: dw.lists }); sections.push('defaults'); }
    }
    var Q = window.CH_QB_SETTINGS, qc = Q ? Q.changes() : []; // 1.22.2: the QuickBooks export section saves with the rest
    if (qc.length) { parts.push({ part: 'quickbooks', changes: qc }); sections.push('quickbooks'); }
    return { parts: parts, sections: sections };
  }

  /* the one Save bar (CH_ADMIN.ui.dirtyBar), at the foot of the column so it stays in sight while any section has changes */
  var bar = null;
  function barErr(text) { if (!bar) return; var e = bar.bar.querySelector('.err'); say(e, text); }
  function barNote() {
    if (!bar || bar.bar.hidden || !S.data) return;
    var p = pending(), words = (p.sections || []).map(function (k) { return TITLE[k]; });
    var conf = p.sections && p.sections.indexOf('ranges') >= 0 ? rangesWanted().confirm || [] : []; // 1.39.0 (review): a Suggested range this save confirms
    bar.bar.firstChild.textContent = (words.length ? 'Not saved yet: ' + words.join(', ') + '.' : 'You have unsaved changes.') + (conf.length ? ' Confirms: ' + conf.join(', ') + '.' : '');
  }
  if (window.CH_ADMIN && CH_ADMIN.ui && CH_ADMIN.ui.dirtyBar) {
    bar = CH_ADMIN.ui.dirtyBar($('company-form'), { text: 'You have unsaved changes.', onSave: function () { saveAll(); }, onDiscard: function () {
      S.next = null; drawLogo(); SECS.forEach(function (k) { FILL[k](); editing(k, false); say($(k + '-err'), ''); }); if (window.CH_QB_SETTINGS) CH_QB_SETTINGS.reset(); qbPending(); barErr(''); bar.check();
    } });
    bar.bar.id = 'save-bar';
    bar.bar.querySelector('.btn-primary').id = 'company-save';
    bar.bar.querySelector('.btn-ghost').id = 'company-discard';
    bar.bar.appendChild(el('p', { className: 'err', role: 'alert', hidden: true }));
    $('set-col').appendChild(bar.bar);
    $('company-form').addEventListener('input', barNote); $('company-form').addEventListener('change', barNote);
  }
  /** The QuickBooks section (qb-export.js) says it changed: its changes go in a hidden box of this form, so the Save bar sees them. */
  function qbPending() { var Q = window.CH_QB_SETTINGS, c = Q ? Q.changes() : []; $('qb-pending').value = c.length ? JSON.stringify(c) : ''; if (bar) { bar.check(); barNote(); } }
  window.CH_QB_HOST = { changed: qbPending, save: function () { saveAll(); } };
  $('company-form').addEventListener('submit', function (ev) { ev.preventDefault(); saveAll(); });
  // Enter in a text field saves too (the Save button sits outside the form, in the bar, so the browser would not do it by itself)
  $('company-form').addEventListener('keydown', function (ev) {
    var t = ev.target;
    if (ev.key !== 'Enter' || ev.isComposing || !t || t.tagName !== 'INPUT' || t.type === 'file') return;
    ev.preventDefault(); saveAll();
  });

  /**
   * Sends what changed: the settings (one request), then the logo, then the season. Each has its own ID, kept for a retry.
   * 1.24.3: the new values show in the sections at once, with a quiet "Saving…" in the bar; only the server's answer says
   * Saved. The last request asks for the page's fresh read in its own answer (read_after, script 2.7.4), so there is no
   * second request. If the server refuses, the page reads what really is saved now and shows it, each section not saved
   * says why, and the boxes keep what was typed (Edit shows it, Save tries again, Discard drops it). If the answer never
   * came (no connection, or the Sheet was busy), nothing claims either way: the sections say it may not have gone through,
   * and Save sends the same IDs again (a change that did go through answers duplicate, which counts as saved).
   */
  function saveAll() {
    if (S.busy || !S.data || S.data.suspended) return; // paused: nothing is saved (Enter skips the disabled button)
    SECS.concat(['logo']).forEach(function (k) { say($(k + '-err'), ''); });
    barErr('');
    var p = pending();
    if (p.problem) { var k = p.problem[0]; editing(k, true); if (k === 'ranges') rgMarkAll(); say($(k + '-err'), p.problem[1]); p.problem[2].focus(); return; }
    if (window.CH_QB_SETTINGS && CH_QB_SETTINGS.problem()) return; // it says what is wrong in its own section
    if (!p.parts.length) { if (bar) bar.saved(); SECS.forEach(function (k) { editing(k, false); }); toast('Nothing to save.'); return; }
    var btn = $('company-save'); S.busy = true; S.after = null; S.gen++; // review: a read already on its way is not drawn over this
    untoast();
    var shownSecs = p.sections.filter(function (k) { return k !== 'quickbooks'; });
    drawShown(hoped(p), shownSecs); // the new values, at once (not saved yet: the bar says Saving…)
    if (bar && bar.busy) bar.busy('Saving…');
    if (btn) btn.textContent = 'Saving…';
    var said = [];
    function finish(err, at) {
      if (btn) btn.textContent = 'Save';
      if (err) { failed(err, at); return; }
      S.busy = false;
      if (bar && bar.idle) bar.idle();
      toast(said.length > 1 ? 'Saved. Phones get it the next time they refresh.' : said[0]);
      var fresh = S.after; S.after = null;
      if (fresh) took(fresh); else fetchAll(); // an older script: read as before
    }
    /**
     * Review fix: only true words after a failure. The server refused (refused: it answered no): read what is saved now and
     * show that, so "This shows what is saved" is true and a second Save starts from it (never refused as changed meanwhile
     * again and again). The answer never came, or the Sheet was busy: say it may not have gone through, and keep the IDs.
     */
    function failed(err, at) {
      var why = String(err.message || err);
      var left = p.parts.slice(at).map(function (x) { return x.part === 'settings' ? x.secs : [x.part]; }).reduce(function (a, b) { return a.concat(b); }, []).filter(function (k) { return k !== 'quickbooks' && $(k + '-err'); });
      var all = SECS.concat(['logo']);
      function end(note) {
        S.busy = false;
        if (bar && bar.idle) bar.idle();
        left.forEach(function (k) { say($(k + '-err'), note); });
        barErr(why); barNote();
        if (said.length) toast(said.join(' '));
      }
      if (!err.refused) { // no answer, or "busy, try again": it may or may not have gone through
        drawShown(S.data, shownSecs.concat(['logo']));
        end(why + ' This may not have gone through. Press Save to try again.');
        return;
      }
      if (bar && bar.busy) bar.busy('Not saved. Checking what is saved now…');
      get('settings').then(function (st) {
        if (!st || st.ok !== true || !st.settings) throw new Error('no read');
        st = window.CH_SIGNIN ? CH_SIGNIN.guard(st) : st;
        keep(st);
        drawShown(st, all, function () { $('logo-pending').value = ''; $('qb-pending').value = ''; if (bar) bar.saved(); }); // the bar compares what is typed (a chosen picture too) with what is saved now
        end('Not saved: ' + why + ' This shows what is saved.');
      }).catch(function () {
        drawShown(S.data, shownSecs.concat(['logo']));
        end('Not saved: ' + why + ' What is saved now could not be checked: press Refresh.');
      });
    }
    function next(i) {
      if (i >= p.parts.length) { finish(); return; }
      var x = p.parts[i], last = i === p.parts.length - 1;
      var go = x.part === 'settings' ? sendSettings(x.changes, last) : x.part === 'logo' ? sendLogo(S.next.uri, last) : x.part === 'quickbooks' ? CH_QB_SETTINGS.save(x.changes, last ? { read_after: 'settings', onAnswer: gotAfter } : null).then(function (w) { $('qb-pending').value = ''; return w; }) : x.part === 'defaults' ? sendDefaults(x.ops) : sendSeason(x.value, x.from, last);
      go.then(function (words) { said.push(words); next(i + 1); }).catch(function (e) { finish(e, i); });
    }
    next(0);
  }
  /** The page's fresh read inside a save's answer (script 2.7.4), used once the last part is saved. */
  function gotAfter(r) { var st = r && r.read_after; if (st && st.ok && st.settings) S.after = window.CH_SIGNIN ? CH_SIGNIN.guard(st) : st; }
  /** What is saved now, with these settings changes in (a retry sends only what is left). */
  function applySettings(d, changes) {
    var st = d.settings, std = d.standard || {};
    changes.forEach(function (c) {
      if (/^area_/.test(c.key)) st.areas[c.key.slice(5)] = c.value || (std.areas || {})[c.key.slice(5)] || '';
      else if (/^invoice_/.test(c.key)) { d.invoice = d.invoice || {}; d.invoice[c.key] = c.value; } // P3-C: the invoice settings are their own object
      else if (c.key === 'usual_ranges') { d.ranges = d.ranges || {}; d.ranges.text = c.value; d.ranges.saved = R ? R.clean(c.value, d.ranges.unit) : {}; } // 1.39.0
      else if (c.key === 'receipts' || c.key === 'receipt_amounts') { d.receipts = d.receipts || {}; d.receipts[c.key] = c.value; }
      else st[c.key] = c.value;
    });
    var person = st.contact_user && (d.contacts || []).filter(function (u) { return u.id === st.contact_user; })[0];
    st.contact_shown = person ? person.name : st.contact_name; // who workers are told to ask: the person picked, else the typed name
    if (d.contact_was && d.contact_was.id !== st.contact_user) d.contact_was = null;
  }
  /** 1.24.3: what the page will show once the save goes through: a copy of what is saved, with the new values in. */
  function hoped(p) {
    var d = JSON.parse(JSON.stringify(S.data));
    p.parts.forEach(function (x) {
      if (x.part === 'settings') applySettings(d, x.changes);
      else if (x.part === 'logo' && S.next) d.settings.logo = S.next.uri;
      else if (x.part === 'season') d.season = x.value;
      else if (x.part === 'defaults') Object.keys(x.want).forEach(function (k) { if (d.defaults[k]) d.defaults[k] = x.want[k].slice(); });
    });
    return d;
  }
  /**
   * 1.24.3: draws these sections' read views from d (the hoped-for values while saving, what is saved after a refusal). The
   * boxes keep exactly what was typed, so the Save bar still knows what is not saved yet.
   */
  function drawShown(d, secs, filled) { // filled(): called while the boxes hold d's values, before what was typed goes back
    var form = $('company-form'), keep = Array.prototype.filter.call(form.querySelectorAll('input, select, textarea'), function (f) { return f.type !== 'file'; }).map(function (f) { return [f, f.type === 'checkbox' || f.type === 'radio' ? f.checked : f.value]; });
    var touched = S.contactTouched, real = S.data;
    S.data = d; S.inShown = true; // 1.39.0: Usual ranges keeps which rows were changed by hand (the boxes keep what was typed)
    try {
      secs.forEach(function (k) { if (FILL[k]) { FILL[k](); editing(k, false); } });
      if (secs.indexOf('logo') >= 0) { drawLogo(); $('logo-new').hidden = !S.next || d !== real; } // while saving, the chosen picture is the logo shown
      if (filled) filled();
    } finally {
      S.data = real; S.inShown = false;
      keep.forEach(function (x) { if (x[0].type === 'checkbox' || x[0].type === 'radio') x[0].checked = x[1]; else x[0].value = x[1]; });
      S.contactTouched = touched;
      $('s-contact-other').hidden = !!$('s-contact').value;
      $('s-ship-hint').textContent = shipTip($('s-ship').value); // the hint follows the box, which keeps what was typed
      rcShow();
    }
  }
  /** Saved, or duplicate: the same changes were saved on an earlier try whose answer was lost. Anything else is refused. */
  function went(r) { return r && r.ok === true && (r.status === 'saved' || r.status === 'duplicate'); }
  /** The server's answer when it did not save. refused: it really said no (nothing written); retry ("busy, try again") is not. */
  function refusal(r) { var e = new Error((r && r.error) || 'That did not go through. Try again.'); e.refused = !!(r && r.ok === false && !r.retry); return e; }
  /** company_settings. from is what the page showed, so a change made meanwhile is never overwritten. */
  function sendSettings(changes, last) {
    var body = { action: 'company_settings', entry_id: attempt('settings', JSON.stringify(changes)), changes: changes };
    if (last) body.read_after = 'settings';
    return post(body).then(function (r) {
      if (!went(r)) { if (!r.retry) done('settings'); throw refusal(r); }
      done('settings');
      if (r.company && C.setCompany) C.setCompany(r.company); // this page's app bar at once
      applySettings(S.data, changes);
      gotAfter(r);
      if (r.status === 'duplicate') return 'Already saved. Phones get it the next time they refresh.';
      if (changes.every(function (c) { return c.key === 'usual_ranges'; })) return 'Usual ranges saved. Phones get them the next time they refresh.'; // 1.39.0 (spec § 2.4)
      if (changes.every(function (c) { return c.key === 'receipts' || c.key === 'receipt_amounts'; })) return 'Delivery receipts saved. Phones get it the next time they refresh.';
      return 'Saved. Phones get it the next time they refresh.';
    });
  }
  /** The season is a pick list on the Sheet's Lists tab: list_set, as the Lists page did before slice 6. */
  function sendSeason(value, from, last) {
    var body = { action: 'list_set', entry_id: attempt('season', from + '>' + value), list: 'Current season', value: value, from: from };
    if (last) body.read_after = 'settings';
    return post(body).then(function (r) {
      if (!went(r)) { if (!r.retry) done('season'); throw refusal(r); }
      done('season');
      S.data.season = value;
      gotAfter(r);
      return r.message ? r.message + '.' : 'Current season set to ' + value + '.';
    });
  }
  /* ---------- the logo ---------- */
  function drawLogo() {
    var st = S.data.settings;
    var has = !!(st.logo && C.goodLogo && C.goodLogo(st.logo));
    $('logo-now').setAttribute('src', has ? st.logo : ((C.standard && C.standard.logo) || 'icons/cocoahead-64.png'));
    $('logo-now').style.visibility = ''; // 2.7.1: hidden while the page's placeholder showed
    $('logo-what').classList.remove('muted', 'pending');
    $('logo-what').textContent = ''; $('logo-what').hidden = true; // 1.22.2: the picture says it
    $('logo-choose-text').textContent = has ? 'Replace logo' : 'Upload logo';
    $('logo-remove').hidden = !has;
    $('logo-new').hidden = !S.next;
  }
  var LOGO_MAX = 40000, LOGO_PX = 192;
  /**
   * The chosen file as a square picture of at most 192 × 192 pixels (the whole picture fitted in, never cropped), as a
   * data: address of at most 40,000 characters: PNG first (keeps see-through parts), then WebP, then smaller, then JPEG.
   */
  function makeLogo(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { reject(new Error('Choose a PNG, JPEG or WebP picture.')); return; }
      if (file.size > 8 * 1024 * 1024) { reject(new Error('That file is very large. Choose a picture under 8 MB.')); return; }
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('That file could not be read.')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('That file is not a picture this browser can open.')); };
        img.onload = function () {
          var tries = [[LOGO_PX, 'image/png'], [LOGO_PX, 'image/webp', 0.9], [LOGO_PX, 'image/webp', 0.75], [128, 'image/png'], [128, 'image/webp', 0.8], [128, 'image/jpeg', 0.85], [96, 'image/jpeg', 0.8]];
          for (var i = 0; i < tries.length; i++) {
            var px = tries[i][0], type = tries[i][1];
            var cv = document.createElement('canvas');
            cv.width = px; cv.height = px;
            var g = cv.getContext('2d');
            if (type === 'image/jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, px, px); } // a JPEG has no see-through parts
            var k = Math.min(px / img.naturalWidth, px / img.naturalHeight);
            var w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
            g.imageSmoothingQuality = 'high';
            g.drawImage(img, Math.round((px - w) / 2), Math.round((px - h) / 2), w, h);
            var out = cv.toDataURL(type, tries[i][2]);
            if (out.indexOf('data:' + type + ';base64,') === 0 && out.length <= LOGO_MAX && C.goodLogo(out)) { resolve({ uri: out, px: px, type: type.slice(6).toUpperCase() }); return; }
          }
          reject(new Error('That picture is too detailed to keep as a logo, even made small. Try a simpler one (a plain background helps).'));
        };
        img.src = String(fr.result || '');
      };
      fr.readAsDataURL(file);
    });
  }
  $('logo-file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    say($('logo-err'), '');
    if (!f) return;
    makeLogo(f).then(function (x) {
      S.next = x;
      $('logo-next').setAttribute('src', x.uri); $('logo-next-bar').setAttribute('src', x.uri);
      $('logo-next-name').textContent = C.company || '';
      $('logo-size').textContent = 'Made ' + x.px + ' × ' + x.px + ' pixels (' + x.type + ', ' + Math.ceil(x.uri.length / 1024) + ' KB). This is how it looks in the app bar. Press Save to use it.';
      $('logo-new').hidden = false; $('logo-confirm').hidden = true;
      logoPending();
      $('company-save') ? $('company-save').focus() : null;
    }).catch(function (e) { S.next = null; drawLogo(); logoPending(); say($('logo-err'), String(e.message || e)); });
  });
  /** The Save bar counts a chosen picture as a change (a hidden field it watches). */
  function logoPending() { $('logo-pending').value = S.next ? 'new ' + S.next.uri.length : ''; if (bar) { bar.check(); barNote(); } }
  $('logo-cancel').addEventListener('click', function () { S.next = null; drawLogo(); logoPending(); $('logo-choose').focus(); });
  /** company_logo: '' removes it. Resolves with the words to show. */
  function sendLogo(logo, last) {
    var from = S.data.settings.logo_v || '';
    var body = { action: 'company_logo', entry_id: attempt('logo', from + '|' + logo.length + '|' + logo.slice(-40)), logo: logo, from_v: from };
    if (last) body.read_after = 'settings';
    return post(body).then(function (r) {
      if (!went(r)) { if (!r.retry) done('logo'); throw refusal(r); }
      done('logo');
      gotAfter(r);
      if (r.company && C.setCompany) C.setCompany(r.company); // the new logo in this page's app bar at once
      S.data.settings.logo = logo; S.data.settings.logo_v = (r.company && r.company.logo_v) || '';
      S.next = null; $('logo-confirm').hidden = true; $('logo-pending').value = '';
      return logo ? 'The logo is saved. Phones get it the next time they refresh.' : 'The logo is removed. The standard one shows again.';
    });
  }
  $('logo-remove').addEventListener('click', function () {
    var box = $('logo-confirm');
    var yes = el('button', { type: 'button', className: 'btn btn-danger btn-sm', id: 'logo-remove-yes', text: 'Yes, remove it' });
    var no = el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'Cancel', onclick: function () { box.hidden = true; $('logo-remove').focus(); } });
    yes.addEventListener('click', function () {
      if (S.busy) return;
      S.busy = true; yes.disabled = true; yes.textContent = 'Removing…'; say($('logo-err'), ''); untoast();
      S.after = null;
      sendLogo('', true).then(function (words) { S.busy = false; toast(words); var fresh = S.after; S.after = null; if (fresh) took(fresh); else fetchAll(); })
        .catch(function (e) { S.busy = false; yes.disabled = false; yes.textContent = 'Yes, remove it'; say($('logo-err'), String(e.message || e)); });
    });
    box.replaceChildren(el('div', { className: 'confirm-title', tabindex: '-1', text: 'Remove the logo?' }),
      el('p', { className: 'confirm-note', text: 'The standard logo shows again everywhere. You can add a logo again any time.' }),
      el('div', { className: 'confirm-actions' }, [no, yes]));
    box.hidden = false; box.querySelector('.confirm-title').focus();
  });

  /* ---------- About: read-only facts (design plan 5.3: so Jake can answer "is it up to date?") ---------- */
  function drawFacts() {
    var d = S.data;
    var rows = [
      ['Version', 'App ' + PAGE_VERSION + ' · server ' + (d.version || '?')],
      ['Connected to Batchstory', d.hq ? 'Yes' : 'No'],
      ['Units', (function () { var u = ((window.CH_CONFIG || {}).units || {}).makingTemp || ''; return 'lbs · °C' + (u && u !== '°C' ? ' · making ' + u : ''); })()], // 1.22.2: said as a fact; changing them is a conversation with Batchstory
      ['Admins who can sign in', String((d.admins || []).length)],
    ];
    $('facts').replaceChildren.apply($('facts'), rows.map(function (r) { return row(r[0], r[1]); }));
  }

  /* ---------- views: Company (settings.html), What you track (#track), My profile (#profile), Who changed what (#history) ---------- */
  var VIEWS = ['company', 'forms', 'profile', 'history']; // forms: "What you track" (2.3.0, settings-forms.js)
  var ALIAS = { track: 'forms', me: 'profile', company: 'company' };
  var HASH = { company: '', forms: '#track', profile: '#profile', history: '#history' };
  var HEAD = {
    company: ['Company settings', ''], // pl2: when phones get a change is under "How changes reach phones" at the foot
    forms: ['Forms', 'Questions and answers in the field app.'], // 1.35.0 (QA plan step 5): one page with the answer choices; 1.36.0: called Forms
    profile: ['My profile', 'Your own name, email, password and sign-ins.'],
    history: ['Change log', 'Changes to people, answer choices and settings, newest first.'],
  };
  function show(view) {
    var want = String(view || '');
    var section = /^(sec-[a-z]+|qb-settings)$/.test(want) ? want : '';
    if (section) want = 'company';
    if (ALIAS[want]) want = ALIAS[want];
    S.view = VIEWS.indexOf(want) >= 0 ? want : 'company';
    VIEWS.forEach(function (v) { $('view-' + v).hidden = v !== S.view; });
    $('set-title').textContent = HEAD[S.view][0];
    $('set-sub').textContent = HEAD[S.view][1]; $('set-sub').hidden = !HEAD[S.view][1];
    if ($('how')) $('how').hidden = S.view !== 'company' && S.view !== 'forms';
    $('set-up').hidden = true; // 1.22.2: History is reached from the sidebar, not from Company
    document.title = document.title.replace(/(Settings|Company settings|Company|What you track|Questions and answers|Questions|Forms|My profile|Who changed what|Change log)$/, HEAD[S.view][0]);
    var hash = HASH[S.view];
    if (location.hash !== hash && !section) history.replaceState(null, '', location.pathname + location.search + hash); // 1.35.0: keep ?list= (an old Answer choices bookmark) for settings-forms.js
    if (section) { if ($('main').hidden) S.toSection = section; else toSection(section); }
    if (S.view === 'history') loadHistory();
    if (S.view === 'forms' && window.CH_LISTS) CH_LISTS.start(); // 1.35.0: the answer choices are read only when this view is shown
    if (S.view === 'forms') setupSeenStep('forms'); // 1.40.0: the setup checklist's "Work areas and forms"
    if (section === 'sec-defaults') setupSeenStep('defaults'); // and its "Production defaults"
  }
  /*
   * app 1.40.0 (NEXT-UX 6, review): the setup checklist's two "opened" steps. Opening Forms sends setup_step "forms", opening
   * Production defaults (its place in the list, or an address that names it) sends "defaults": once per page load, and only while
   * the last data read this sign-in kept (the dashboard's copy, ch.dash) says the checklist is open and the step is not ticked. No
   * such copy (Cocoahead, a company whose checklist is closed, the first visit before any Home): nothing is sent. The server checks
   * again (a named admin, open, idempotent by entry_id); the copy is then marked so Home ticks it at once.
   */
  var setupSent = Object.create(null);
  function setupCopy() { return settings.session && C.keptCopy ? C.keptCopy('ch.dash', settings.url, settings.key, true, true) : null; }
  function setupSeenStep(step) {
    if (setupSent[step] || !settings.key) return;
    var copy = setupCopy(), s0 = copy && copy.setup;
    if (!s0 || typeof s0 !== 'object' || s0[step] === true) return;
    setupSent[step] = uuid();
    post({ action: 'setup_step', entry_id: setupSent[step], step: step }).then(function (a) {
      var c = setupCopy();
      if (!a || !c || !c.setup || !C.keepCopy) return;
      if (a.ok === true) { if (a.setup && typeof a.setup === 'object') c.setup = a.setup; else c.setup[step] = true; }
      else if (a.closed) delete c.setup;
      else return;
      C.keepCopy('ch.dash', c, settings.url, settings.key);
    }).catch(function () { /* the next page load tries again */ });
  }
  function afterLoad(fn) { if (document.readyState === 'complete') setTimeout(fn, 0); else window.addEventListener('load', function () { setTimeout(fn, 0); }); } // after the browser's own jump to the #…
  function toSection(id) {
    var t = $(id);
    if (!t) return;
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    t.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    var h = t.querySelector('h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }
  // the section list: jump without leaving a #… in the address (the address names the view, not the place on it)
  Array.prototype.forEach.call(document.querySelectorAll('.set-toc a[href^="#sec-"], .set-toc a[href="#qb-settings"]'), function (a) {
    a.addEventListener('click', function (ev) { ev.preventDefault(); toSection(a.getAttribute('href').slice(1)); if (a.getAttribute('href') === '#sec-defaults') setupSeenStep('defaults'); });
  });
  // 1.22.2: the section in view is marked in the list as the page scrolls (admin.js pageNav)
  if (window.CH_ADMIN && CH_ADMIN.pageNav) CH_ADMIN.pageNav(Array.prototype.map.call(document.querySelectorAll('.set-toc a[href^="#sec-"], .set-toc a[href="#qb-settings"]'), function (a) { return { link: a, target: $(a.getAttribute('href').slice(1)) }; }));
  show(String(location.hash || '').replace('#', '') || 'company');
  window.addEventListener('hashchange', function () { show(String(location.hash || '').replace('#', '')); if (S.view !== 'company') window.scrollTo(0, 0); });

  /* ---------- My profile ---------- */
  function drawProfile() {
    var me = S.data.me || {};
    $('p-name').value = me.name || '';
    $('p-email').value = me.email || '';
    $('p-pass').value = '';
    var n = Number(me.other_sign_ins) || 0;
    $('signins-sub').textContent = n ? 'You are also signed in on ' + n + (n === 1 ? ' other browser or computer.' : ' other browsers or computers.') : 'You are not signed in anywhere else.';
    $('p-signout-others').disabled = !n; // works while paused too (signing out is not a change)
    var c = me.email_change;
    $('my-change').hidden = !c;
    if (c) {
      $('my-change-title').textContent = (c.asked_by || 'Another admin') + ' asked to change your sign-in email to ' + c.new_email + '.';
      $('my-change-text').textContent = c.due ? 'The 48 hours are over, but it has not happened yet: you can still cancel it. If you did not ask for this, cancel it now.' : 'It changes on ' + dayTime(c.applies_at) + ' unless you cancel it. If you did not ask for this, cancel it now.';
    }
  }
  function afterMe(r, msg) {
    toast(msg);
    if (r.user && r.user.name) { settings.by = r.user.name; save('ch.admin', settings); var w = document.querySelector('.account-name'); if (w) w.lastChild.textContent = r.user.name; var who = document.querySelector('.account-who b'); if (who) who.textContent = r.user.name; }
    fetchAll();
  }
  $('name-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (S.busy || !S.data) return;
    var me = S.data.me, v = tidy($('p-name').value), err = $('name-err');
    say(err, '');
    if (!v) { say(err, 'Type your name.'); $('p-name').focus(); return; }
    if (v === me.name) { say(err, 'That is already your name.'); return; }
    var btn = $('name-save'); S.busy = true; btn.disabled = true; btn.textContent = 'Saving…'; untoast();
    post({ action: 'edit_person', entry_id: attempt('name', v), user_id: me.id, changes: [{ field: 'name', from: me.name, value: v }] }).then(function (r) {
      S.busy = false; btn.disabled = false; btn.textContent = 'Save name';
      if (!r.ok || r.status === 'duplicate') { if (!r.retry) done('name'); throw new Error(r.ok ? 'That was already saved.' : (r.error || 'That did not go through. Try again.')); }
      done('name');
      afterMe(r, 'Your name is now ' + v + '.');
    }).catch(function (e) { S.busy = false; btn.disabled = false; btn.textContent = 'Save name'; say(err, String(e.message || e)); });
  });
  $('email-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (S.busy || !S.data) return;
    var me = S.data.me, v = $('p-email').value.trim().toLowerCase(), pw = $('p-pass').value, err = $('email-err');
    say(err, '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { say(err, 'That email address does not look right.'); $('p-email').focus(); return; }
    if (v === (me.email || '')) { say(err, 'That is already your email.'); return; }
    if (!pw) { say(err, 'Type your current password.'); $('p-pass').focus(); return; }
    var btn = $('email-save'); S.busy = true; btn.disabled = true; btn.textContent = 'Changing…'; untoast();
    post({ action: 'edit_person', entry_id: attempt('email', v), user_id: me.id, password: pw, changes: [{ field: 'email', from: me.email || '', value: v }] }).then(function (r) {
      S.busy = false; btn.disabled = false; btn.textContent = 'Change email'; $('p-pass').value = '';
      if (!r.ok || r.status === 'duplicate') { if (!r.retry) done('email'); throw new Error(r.ok ? 'That was already saved.' : (r.error || 'That did not go through. Try again.')); }
      done('email');
      afterMe(r, 'Your email is now ' + v + '. Sign in with it from now on.');
    }).catch(function (e) { S.busy = false; btn.disabled = false; btn.textContent = 'Change email'; $('p-pass').value = ''; say(err, String(e.message || e)); });
  });
  $('p-signout-others').addEventListener('click', function () {
    var box = $('signout-confirm');
    var msg = el('p', { className: 'err', hidden: true });
    var yes = el('button', { type: 'button', className: 'btn btn-primary', id: 'signout-yes', text: 'Yes, sign out the others' });
    var no = el('button', { type: 'button', className: 'btn btn-secondary', text: 'Cancel', onclick: function () { box.hidden = true; $('p-signout-others').focus(); } });
    yes.addEventListener('click', function () {
      if (S.busy) return;
      S.busy = true; yes.disabled = true; yes.textContent = 'Signing out…'; untoast();
      ask({ key: settings.key, action: 'sign_out_others' }).then(function (r) {
        S.busy = false;
        if (!r.ok) throw new Error(r.error || 'That did not go through. Try again.');
        box.hidden = true; toast(r.message || 'Done.'); fetchAll();
      }).catch(function (e) { S.busy = false; yes.disabled = false; yes.textContent = 'Try again'; say(msg, String(e.message || e)); });
    });
    box.replaceChildren(el('div', { className: 'confirm-title', tabindex: '-1', text: 'Sign out everywhere else?' }),
      el('ul', {}, [el('li', { text: 'Every other browser or computer signed in as you is signed out.' }), el('li', { text: 'This one keeps working. Your password does not change.' })]),
      el('div', { className: 'confirm-actions' }, [no, yes]), msg);
    box.hidden = false; box.querySelector('.confirm-title').focus();
  });
  $('my-change-cancel').addEventListener('click', function () {
    var c = S.data && S.data.me && S.data.me.email_change;
    if (!c || S.busy) return;
    var btn = $('my-change-cancel'); S.busy = true; btn.disabled = true; btn.textContent = 'Cancelling…'; untoast();
    post({ action: 'admin_email_cancel', entry_id: attempt('cancel', c.id), change_id: c.id }).then(function (r) {
      S.busy = false; btn.disabled = false; btn.textContent = 'Cancel this change';
      if (!r.ok) { if (!r.retry) done('cancel'); throw new Error(r.error || 'That did not go through. Try again.'); }
      done('cancel'); toast('Cancelled. Your email stays as it was.'); fetchAll();
    }).catch(function (e) { S.busy = false; btn.disabled = false; btn.textContent = 'Cancel this change'; say($('my-change-err'), String(e.message || e)); });
  });

  /* ---------- who changed what ---------- */
  var KIND = { 'company settings': 'Settings', 'admin email': 'Admin email', invite: 'Person added', revoke: 'Switched off', 'edit person': 'Person changed', 'resend invite': 'New link', 'set password': 'Password', 'shared links': 'Shared links', 'list change': 'Answer choices', 'list rename': 'Answer renamed', platform: 'Batchstory' };
  /** Loads the history when its view opens (slice 7), once per load of the page's data; Refresh loads it again. */
  function loadHistory() {
    if (S.hist || !S.data || !settings.session) return;
    S.hist = true;
    histCopy();
    var M = window.CH_ADMIN && CH_ADMIN.memo, since = M ? M.since('history', settings.key) : undefined;
    if (window.CH_ADMIN && CH_ADMIN.updated) CH_ADMIN.updated($('updated'), S.data && S.data.at, true);
    get('history', since ? { since: since } : null).then(function (h) {
      gotHistory(h);
      if (window.CH_ADMIN && CH_ADMIN.updated) CH_ADMIN.updated($('updated'), S.data && S.data.at, false);
    }).catch(function (e) {
      S.hist = false;
      if (window.CH_ADMIN && CH_ADMIN.updated) CH_ADMIN.updated($('updated'), S.data && S.data.at, false);
      if (!$('hist').tBodies[0].querySelector('tr:not(.skel-row)')) { drawHistory([]); $('hist-empty').hidden = true; }
      say($('hist-err'), 'Could not load the history (' + (e.message || e) + '). Press Refresh.');
    });
  }
  /** 2.7.1: the last history this sign-in read, at once (a quiet placeholder row only when there is none). */
  function histCopy() {
    var M = window.CH_ADMIN && CH_ADMIN.memo, q = M ? M.get('history', settings.key) : null, body = $('hist').tBodies[0];
    $('hist-empty').hidden = true; $('hist').hidden = false;
    if (q && q.data && Array.isArray(q.data.items)) { drawHistory(q.data.items); S.hist = true; return; }
    if (!body.rows.length && window.CH_ADMIN && CH_ADMIN.ui) body.replaceChildren(el('tr', { className: 'skel-row' }, [el('td', { colspan: '4' }, [CH_ADMIN.ui.skeleton('rows', 3)])]));
  }
  /** A history answer: drawn and kept; "unchanged" (2.7.1) keeps what is drawn. */
  function gotHistory(h) {
    var M = window.CH_ADMIN && CH_ADMIN.memo;
    S.hist = true;
    if (h && h.ok && h.unchanged === true) {
      var q = M ? M.get('history', settings.key) : null, full = C.withCopy && q ? C.withCopy(h, q.data, true) : null;
      if (full) { if (M) M.put('history', settings.key, full); drawHistory(full.items || []); say($('hist-err'), ''); return; }
      S.hist = false; loadHistoryFull(); return;
    }
    if (h && h.ok && M) M.put('history', settings.key, h);
    drawHistory(h && h.ok ? h.items || [] : []);
    if (h && !h.ok) say($('hist-err'), h.error || 'Could not load the history. Press Refresh.'); else say($('hist-err'), '');
  }
  function loadHistoryFull() { S.hist = true; get('history').then(gotHistory).catch(function () { S.hist = false; }); }
  /**
   * 1.22.2: a row's words, for the company's own admins. Shown only: the Sheet keeps what it wrote. "Batchstory", never "HQ";
   * a plain description instead of a script property's name; and no "by Batchstory" when the Who column already says so.
   * (To be worded at the source the next time Code.gs changes; this lookup then simply finds nothing to replace.)
   */
  var TUNE_WORDS = { PERF_LOG: 'Request timing', DATA_CACHE: 'The dashboard\'s kept copy', PASSWORD_ROUNDS: 'Sign-in strength setting' };
  function noHq(t) { return String(t).replace(/Batchstory HQ/g, 'Batchstory'); }
  function plainWords(msg, by) {
    msg = String(msg).replace(/^What you track: /, 'Questions: '); // the page was renamed in 1.24.0; the Sheet's own words stay
    var m = /^(?:Batchstory HQ: )?([A-Z][A-Z_]+) changed from (.+?) to (.+?) by .+?\.$/.exec(msg);
    if (m && TUNE_WORDS[m[1]]) {
      var n = function (v) { return /^\d+$/.test(v) ? Number(v).toLocaleString('en-US') : v; };
      if (m[3] === 'on' || m[3] === 'off') return TUNE_WORDS[m[1]] + ' switched ' + m[3];
      return TUNE_WORDS[m[1]] + ' changed to ' + n(m[3]) + (m[2] === '(not set)' ? '' : ' (was ' + n(m[2]) + ')');
    }
    if (msg === 'Connected Batchstory HQ') return 'Connected to Batchstory';
    if (msg === 'Disconnected Batchstory HQ') return 'Disconnected from Batchstory';
    if (msg === 'Changed the Batchstory HQ secret') return 'Renewed the connection to Batchstory';
    return /Batchstory/.test(by || '') ? noHq(msg).replace(/ by Batchstory\.$/, '.') : noHq(msg);
  }
  /**
   * 2.18.0 (review L4): "Undo" on a rename's Change log row (list_rename_undo: only entries nobody changed since go back). An
   * export to QuickBooks since the rename is said first; the second press confirms exactly those (exported_seen).
   */
  function undoRename(of) {
    var b = el('button', { type: 'button', className: 'btn btn-ghost btn-sm h-undo', text: 'Undo' }), seen = null, id = uuid(), msg = el('span', { className: 'h-undo-msg', role: 'status' });
    b.addEventListener('click', function () {
      b.disabled = true;
      var body = { action: 'list_rename_undo', entry_id: id, of: of };
      if (seen) { body.confirm_exported = true; body.exported_seen = seen; }
      post(body).then(function (r) {
        b.disabled = false;
        if (r && r.needs_confirm) { seen = r.exported_keys || []; msg.textContent = ' ' + r.error; b.textContent = 'Undo anyway'; return; }
        if (r && (r.status === 'saved' || r.status === 'duplicate')) { b.remove(); msg.textContent = ' ' + (r.message || 'Undone.'); if (window.CH_ADMIN && CH_ADMIN.ui) CH_ADMIN.ui.toast(r.message || 'Undone.'); return; }
        msg.textContent = ' ' + ((r && r.error) || 'That did not go through.');
      }, function () { b.disabled = false; msg.textContent = ' No connection. Nothing was changed: press Undo again.'; });
    });
    return el('span', { className: 'h-undo-box' }, [document.createTextNode(' '), b, msg]);
  }
  function drawHistory(items) {
    S.hist = true;
    var body = $('hist').tBodies[0];
    body.replaceChildren.apply(body, items.map(function (x) {
      // app 1.25.0: the kind has its own column (When, Who, What, Details), so a change is one line where it fits
      return el('tr', {}, [el('td', { className: 'nw h-when', text: dayTime(x.at) }), el('td', { className: 'nw h-who', text: noHq(x.by || '') }),
        el('td', { className: 'nw h-kind', text: KIND[x.form] || x.form }), el('td', { className: 'grow h-what' }, [plainWords(x.message || '', x.by), x.undo && x.entry_id ? undoRename(x.entry_id) : null])]);
    }));
    if (window.CH_ADMIN && CH_ADMIN.ui && CH_ADMIN.ui.paged) CH_ADMIN.ui.paged($('hist'), { key: 'hist', label: 'Change log' });
    $('hist').hidden = !items.length; $('hist-empty').hidden = !!items.length;
  }

  $('refresh').addEventListener('click', fetchAll);
  window.__settings = { reload: fetchAll, took: function (st) { if (st && st.ok && st.settings) took(window.CH_SIGNIN ? CH_SIGNIN.guard(st) : st); else fetchAll(); }, post: post, attempt: attempt, done: done, toast: toast, data: function () { return S.data; } }; // also for settings-forms.js (1.24.3: took, the read inside a save's answer)
  fetchAll();
})();
