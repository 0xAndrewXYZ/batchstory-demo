/*
 * Farmer statements (2.21.0, money plan phase 2): statement.html#season=5&payee=<name> prints one person's statement;
 * statement.html#season=5 prints everyone in the season, one person per page. Per person, per season, in EC$: Beans bought,
 * Advanced (only with an advance), Paid and the balance, then the deliveries, the advances and the payments (date, check
 * number, amount). Cancelled records are left out (they count for nothing). Never printed: payment notes, Payment IDs, who
 * recorded what. The name is in the address's fragment, never its query string (a fragment does not reach the web host).
 *
 * This page only asks: it reads "finances" by POST with the season (an admin, or a person with "Can see money"; anyone else
 * gets a note with no numbers). Everything on the paper comes from CH_FIN.statement(payee): the same figures as the payee's
 * panel. Names and amounts go on the page as text, never as markup. Light colours on paper whatever the theme (report.css).
 */
(function () {
  'use strict';
  var C = window.CH_CONFIG || {}, F = window.CH_FIN, A = window.CH_ADMIN || {}, ui = A.ui;
  var $ = function (id) { return document.getElementById(id); };
  var el = ui.el;
  var load = window.CH_PAGE.load; // refactor 2.1: the shared page helpers (common.js)

  /* ---------- who is asking: an admin's sign-in or admin link, else this browser's own link (a money viewer) ---------- */
  var adm = load('ch.admin', null), cred = null;
  if (adm && adm.url && adm.key) cred = { url: adm.url, key: adm.key, admin: true };
  else { var s0 = load('ch.settings', {}) || {}; if (s0.url && s0.key) cred = { url: s0.url, key: s0.key, admin: false }; }
  if (!cred) { if (window.CH_SIGNIN) CH_SIGNIN.show(); return; }
  var ask = window.CH_PAGE.asker(cred, 'The answer could not be read.', true); // refactor 2.1 (review L1): common.js; the sign-in guard only for an admin

  /* ---------- words ---------- */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var today = '';
  function day(iso, full) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    return MONTHS[+m[2] - 1] + ' ' + (+m[3]) + (full || m[1] !== today.slice(0, 4) ? ', ' + m[1] : '');
  }
  function money(c) { return F.money(c); }
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function company() { return (C.brand && C.brand.company) || C.company || ''; }
  function dash() { return el('span', { className: 'rpt-none', text: '–', title: 'Nothing recorded' }); }
  function cell(v, cls) { var td = el('td', { className: cls || '' }); if (v === '' || v === null || v === undefined) td.appendChild(dash()); else td.textContent = v; return td; }
  var CUR = F.money(0).replace(/\s*0\.00$/, ''); // "EC$": from the formatter, never typed

  /* ---------- the address: #season=5&payee=<name> ---------- */
  function wanted() {
    var q = new URLSearchParams(location.hash.replace(/^#/, ''));
    return { season: q.get('season') || '', payee: q.has('payee') ? q.get('payee') : null };
  }
  function hashOf(season, payee) { return '#season=' + encodeURIComponent(season) + (payee !== null && payee !== undefined ? '&payee=' + encodeURIComponent(payee) : ''); }

  var paper = document.createElement('style');
  paper.textContent = '@page { size: Letter; margin: 0.6in 0.65in 0.7in; }';
  document.head.appendChild(paper);

  /* ---------- one person's paper ---------- */
  function balanceParts(st) {
    if (st.balance >= 0) return [{ label: 'Balance owed', value: money(st.balance) }]; // a real zero is EC$ 0.00 on paper
    var out = [];
    if (st.ahead) out.push({ label: 'Advanced, beans still to come', value: money(st.ahead) });
    if (st.over) out.push({ label: 'Overpaid', value: money(st.over) });
    return out;
  }
  function tile(label, value, note) {
    return el('div', { className: 'rpt-tile' }, [el('span', { className: 'rpt-tile-l', text: label }), el('span', { className: 'rpt-tile-v', text: value }), el('span', { className: 'rpt-tile-n', text: note || '' })]);
  }
  function table(heads, rows, foot, cls) {
    return el('div', { className: 'table-wrap rpt-wrap' }, [el('table', { className: 'rpt-table stmt-table ' + (cls || '') }, [
      el('thead', {}, [el('tr', {}, heads.map(function (h) { return el('th', { className: h.n ? 'n' : '', scope: 'col', text: h.h }); }))]),
      el('tbody', {}, rows),
      foot ? el('tfoot', {}, [el('tr', {}, foot.map(function (f, i) { return el('td', { className: heads[i].n ? 'n' : '', text: f }); }))]) : null,
    ])]);
  }
  function lbsText(v) { return typeof v === 'number' ? F.lbsText(v) : ''; }
  function paperOf(st, season) {
    var bal = balanceParts(st), adv = st.advances.length > 0;
    var logo = el('img', { src: 'icons/cocoahead-64.png', alt: '', width: '40', height: '40', 'data-brand-logo': '' });
    var head = el('div', { className: 'rpt-head' }, [
      el('div', { className: 'rpt-brand' }, [logo, el('span', { className: 'rpt-company', 'data-brand': 'company', text: company() })]),
      el('div', { className: 'rpt-title' }, [el('h2', { text: 'Statement' })]),
    ]);
    var who = el('div', { className: 'stmt-who' }, [el('h3', { className: 'stmt-name', text: st.name }), el('p', { className: 'stmt-meta', text: 'Season ' + season + ' · ' + day(today, true) })]);
    var tiles = [tile('Beans bought', money(st.owed), count(st.deliveries.length, 'delivery', 'deliveries')),
      adv ? tile('Advanced', money(st.advanced), count(st.advances.length, 'advance', 'advances')) : null,
      tile('Paid', money(st.paid), count(st.payments.length, 'payment', 'payments')),
      tile(bal[0].label, bal[0].value, bal[1] ? bal[1].label + ' ' + bal[1].value : '')].filter(Boolean);
    var kids = [head, who, el('div', { className: 'rpt-tiles stmt-tiles' + (tiles.length === 3 ? ' three' : '') }, tiles)];
    if (st.deliveries.length) {
      var heads = [{ h: 'Date' }, { h: 'Delivery' }, { h: 'Ferment' }].concat(st.show_farm ? [{ h: 'Farm' }] : []).concat([{ h: 'Wet lbs', n: 1 }, { h: 'Price per lb', n: 1 }, { h: 'Amount', n: 1 }]);
      var rows = st.deliveries.map(function (d) {
        return el('tr', {}, [cell(day(d.date), 'nw'), cell(d.intake_id, 'nw'), cell(d.ferment, 'nw')].concat(st.show_farm ? [cell(d.farm)] : []).concat([
          cell(lbsText(d.lbs), 'n stmt-lbs'), cell(typeof d.price === 'number' ? money(Math.round(d.price * 100)) : '', 'n stmt-price'), cell(money(F.signedCents(d.due)), 'n')]));
      });
      var foot = ['Beans bought', '', ''].concat(st.show_farm ? [''] : []).concat([st.lbs === null ? '' : lbsText(st.lbs), '', money(st.owed)]);
      kids.push(el('h3', { className: 'rpt-sub', text: 'Deliveries' }), table(heads, rows, foot, 'stmt-deliveries'));
    }
    var payTable = function (list, total, label, cls) {
      return table([{ h: 'Date' }, { h: 'Check no.' }, { h: 'Amount', n: 1 }], list.map(function (x) { return el('tr', {}, [cell(day(x.paid_on), 'nw'), cell(x.check_no, 'nw'), cell(money(F.signedCents(x.amount)), 'n')]); }), [label, '', money(total)], cls);
    };
    if (adv) kids.push(el('h3', { className: 'rpt-sub', text: 'Advances' }), payTable(st.advances, st.advanced, 'Advanced', 'stmt-advances'));
    if (st.payments.length) kids.push(el('h3', { className: 'rpt-sub', text: 'Payments' }), payTable(st.payments, st.paid, 'Paid', 'stmt-payments'));
    var line = function (label, value) { return el('tr', {}, [el('td', { text: label }), el('td', { className: 'n', text: value })]); };
    kids.push(el('div', { className: 'table-wrap rpt-wrap stmt-sum-wrap' }, [el('table', { className: 'rpt-table inv-totals stmt-sum' }, [
      el('tbody', {}, [line('Beans bought', money(st.owed)), adv ? line('Advanced', money(-st.advanced)) : null, line('Paid', money(-st.paid))].filter(Boolean)),
      el('tfoot', {}, bal.map(function (b) { return el('tr', {}, [el('td', { text: b.label }), el('td', { className: 'n', text: b.value })]); })),
    ])]));
    kids.push(el('div', { className: 'rpt-notes' }, [el('p', { text: 'Weights are wet pounds as delivered. Amounts are in ' + CUR + '.' })]));
    return el('section', { className: 'rpt-section inv-paper stmt-paper', 'aria-label': 'Statement for ' + st.name }, kids);
  }

  /* ---------- the page ---------- */
  var D = null, off = Object.create(null); // off: people unticked in the batch (by name; never kept anywhere)
  function problem(t) { $('loading').replaceChildren(); $('problem').hidden = false; $('problem-text').textContent = t; }
  function emptyState(title, hint, link) {
    $('st-empty').replaceChildren(el('div', { className: 'tablebox' }, [ui.empty(title, hint, link || null)]));
    $('st-empty').hidden = false;
  }
  function allLink(season) {
    var a = el('a', { href: 'statement.html' + hashOf(season), text: 'All statements for season ' + season });
    return a;
  }
  function draw() {
    var p = D, want = wanted(), season = p.season, one = want.payee !== null;
    var seasonOk = !want.season || want.season === season;
    var shownSeason = want.season || season;
    $('st-empty').hidden = true; $('st-empty').replaceChildren();
    $('st-pick-msg').hidden = true;
    var people = seasonOk ? (p.payees || []).map(function (x) { return F.statement(x); }).filter(function (st) { return !st.empty && (one || st.name !== F.NO_PAYEE); }) : []; // review nit: the batch skips "(no payee)" (nobody to hand it to)
    $('st-bar').hidden = false;
    var sel = $('st-season');
    sel.replaceChildren.apply(sel, (p.seasons || []).map(function (x) { return new Option('Season ' + x, x); }));
    sel.value = season;
    sel.hidden = one || !(p.seasons || []).length;
    $('st-season-text').hidden = !one; $('st-season-text').textContent = 'Season ' + shownSeason;
    $('st-all').hidden = !one;
    if (one) { $('st-all').href = 'statement.html' + hashOf(shownSeason); $('st-all').textContent = 'All statements for season ' + shownSeason; }
    $('st-people').hidden = one || !people.length;
    if (one) {
      var st = people.filter(function (x) { return x.name === want.payee; })[0] || null; // exact text: a name is never matched loosely
      $('st-title').textContent = st ? st.name : 'Statement';
      document.title = 'Statement';
      $('st-count').textContent = '';
      $('print').hidden = !st;
      if (!st) { $('sheet').replaceChildren(); emptyState('No statement for this person in season ' + shownSeason, '', allLink(shownSeason)); return; }
      $('sheet').replaceChildren(paperOf(st, season));
    } else {
      $('st-title').textContent = 'Statements';
      document.title = 'Statements';
      $('print').hidden = !people.length;
      if (!people.length) {
        $('st-count').textContent = '';
        $('sheet').replaceChildren();
        emptyState('No statements for season ' + shownSeason, 'A person appears here once a delivery with an amount, a payment or an advance is recorded.');
        return;
      }
      drawPicks(people);
      var on = people.filter(function (st) { return !off[st.name]; });
      $('st-count').textContent = count(on.length, 'statement', 'statements');
      $('print').disabled = !on.length;
      $('st-pick-msg').hidden = !!on.length;
      $('sheet').replaceChildren.apply($('sheet'), on.map(function (st) { return paperOf(st, season); }));
    }
    if (A.fill) A.fill($('sheet')); // the company's own name and logo
  }
  function drawPicks(people) {
    var on = people.filter(function (st) { return !off[st.name]; }).length;
    $('st-people-sum').textContent = 'People · ' + on + ' of ' + people.length;
    var list = $('st-list');
    list.replaceChildren.apply(list, people.map(function (st, i) {
      var cb = el('input', { type: 'checkbox', id: 'st-p' + i });
      cb.checked = !off[st.name];
      cb.addEventListener('change', function () { if (cb.checked) delete off[st.name]; else off[st.name] = true; draw(); var again = $('st-p' + i); if (again) again.focus(); });
      return el('label', { className: 'check', 'for': 'st-p' + i }, [cb, el('span', { text: st.name })]);
    }));
  }

  var gen = 0; // flaky3: only the newest read is drawn (an address changed twice: the first answer may come last)
  function read() {
    var want = wanted(), g = ++gen;
    $('problem').hidden = true;
    $('loading').replaceChildren(ui.skeleton('lines', 6));
    ask({ action: 'read', what: 'finances', season: want.season || undefined }).then(function (p) {
      if (g !== gen) return;
      $('loading').replaceChildren(); $('st-title').hidden = false;
      if (!p.ok) {
        if (p.suspended) { problem(p.error || 'The company is paused.'); return; }
        $('no-money').hidden = false; // no numbers, no names: only the note
        return;
      }
      if (A.navRole) A.navRole(true);
      D = p; today = p.today || new Date().toISOString().slice(0, 10);
      draw();
    }).catch(function (err) { if (g !== gen) return; $('st-title').hidden = false; problem('Could not load the statements (' + (err.message || err) + '). Check the internet connection and reload the page.'); });
  }
  $('st-season').addEventListener('change', function () { off = Object.create(null); location.hash = hashOf($('st-season').value); });
  // flaky1/flaky3: a new address clears everything the last one drew (its "No statement…", the person's name in the title, the
  // people list, Print) until the new read draws, so no one's statement or name stays up under another address
  window.addEventListener('hashchange', function () {
    $('sheet').replaceChildren(); $('st-empty').hidden = true; $('st-empty').replaceChildren();
    $('st-title').hidden = true; $('st-people').hidden = true; $('print').hidden = true; $('st-bar').hidden = true; $('st-pick-msg').hidden = true;
    read();
  });
  $('print').addEventListener('click', function () { window.print(); });
  read();
})();
