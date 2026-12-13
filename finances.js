/*
 * Finances page (P3-A): for each person or farm that is paid, what the season's deliveries add up to, what has been paid and
 * the balance owed (QA plan: "Beans bought · Paid · Balance owed"), in EC$. A payee opens in the side panel: its deliveries, its payments, and Mark paid. A payment's ⋯ menu
 * has Cancel this payment…; a cancelled payment stays listed, struck through, with who and why.
 *
 * This page only asks: Code.gs decides. Reading needs an admin, or a person with "Can see money" (read "finances", by POST, so
 * no key in a web address); recording or cancelling needs an admin signed in with their own email and password (can_pay only
 * hides the buttons). Every name, amount and note goes on the page as text, never as markup. The numbers come worked out from
 * the server; finance-model.js (CH_FIN) adds them up for the figures and writes EC$ amounts, in whole cents.
 *
 * P3-B: a second view, Local sales (?view=sales): the sales of one calendar year, Add a sale (the side panel, confirmed in the
 * page), and each sale's ⋯ menu (Mark as paid…, Cancel this sale…). Money in only: a sale never changes stock.
 *
 * P3-C: a third view, Invoices (?view=invoices): one invoice per pallet to the US company, in US$ (nib lbs × the price per lb
 * setting, up to three other lines). "Pallets not invoiced yet" with Make invoice… (the side panel, confirmed in the page),
 * the invoices with their ⋯ menu (Open, Mark as paid…, Cancel…) and invoice.html?no=… to print one.
 * 1.30.1: Make an invoice by hand… (askHand): the same numbers, paid and cancel, for a pallet not recorded in the app; its
 * lines are worked out by CH_FIN.handInvoice exactly as the script does, and the row says "By hand" instead of the pallet.
 *
 * 2.19.0 (QA plan step 7): advances. An advance is a prepayment for beans (Andrew: never called a loan): "Record an advance…" in a payee's panel,
 * or over the table for someone with no beans yet (advance_add). It is set against the beans bought (Balance owed = Beans
 * bought − Paid − Advanced); a balance below 0 because of one reads "Advanced, beans still to come". The Advanced column and
 * figure show only in a season with an advance. 2.21.0: in the QuickBooks Desktop Grenada file (an advance check, then journal entries
 * as the beans arrive); never in the QuickBooks Online file.
 */
(function () {
  'use strict';
  var C = window.CH_CONFIG || {}, F = window.CH_FIN, A = window.CH_ADMIN || {}, ui = A.ui;
  var $ = function (id) { return document.getElementById(id); };
  var P = window.CH_PAGE, load = P.load; // refactor 2.1: the shared page helpers (common.js)
  var el = ui.el;
  var icon = P.icon;
  function none(node) { return A.none ? A.none(node) : node; }
  var uuid = P.uuid.bind(null, 'f-'); // the fallback ID starts f- on this page, as before

  /* ---------- who is asking: an admin's sign-in or admin link, else this browser's own link (a money viewer) ---------- */
  var adm = load('ch.admin', null), cred = null;
  if (adm && adm.url && adm.key) cred = { url: adm.url, key: adm.key, admin: true };
  else { var s = load('ch.settings', {}) || {}; if (s.url && s.key) cred = { url: s.url, key: s.key, admin: false }; }
  if (!cred) { if (window.CH_SIGNIN) CH_SIGNIN.show(); return; }

  var ask = P.asker(cred, 'The Sheet sent back something unexpected.', true); // refactor 2.1 (review L1): common.js; the sign-in guard only for an admin

  /* ---------- words ---------- */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    var thisYear = S.today ? S.today.slice(0, 4) : String(new Date().getFullYear());
    return MONTHS[+m[2] - 1] + ' ' + (+m[3]) + (m[1] === thisYear ? '' : ', ' + m[1]);
  }
  function cents(t) { return F.signedCents(t); }
  function money(c) { return F.money(c); }
  function money0(c) { return c === null || c === undefined ? '–' : F.money(c); } // 1.36.0 (release): a real zero is money like its neighbours, "EC$ 0.00"; nothing recorded is the dash
  /** 1.36.0 release review: a money fact for the panel: the amount, or the muted dash when nothing is recorded. */
  function moneyDd(c, cls) { var dd = el('dd', { className: cls || '' }); if (c === null || c === undefined) return none(dd); dd.textContent = F.money(c); return dd; }
  /** A table cell with an amount: a real zero is "EC$ 0.00" (a balance at 0 is a quiet "Settled" pill), nothing is a dash, a negative balance is "Overpaid EC$ 40.00" in a pill. */
  function amountCell(t, opts) {
    opts = opts || {};
    var c = cents(t), td = el('td', { className: 'n' + (opts.cls ? ' ' + opts.cls : '') });
    if (opts.label) { td.setAttribute('data-p', '2'); td.setAttribute('data-label', opts.label); }
    if (c === null) return none(td);
    td.setAttribute('data-v', String(c));
    if (c === 0 && opts.settled) td.appendChild(ui.pill('', 'Settled')); // QA plan decision 2: a quiet pill at 0
    else if (c === 0) td.textContent = money(0); // 1.36.0 (release): "EC$ 0.00", like the amounts beside it
    else if (c < 0 && opts.over) td.appendChild(ui.pill('info', F.money(c, { over: true })));
    else td.textContent = money(c);
    return td;
  }
  /** 2.19.0: the balance of a payee: as amountCell, except that the part of a balance below 0 that advances explain reads "Advanced, beans still to come". */
  function balanceCell(p) {
    var x = F.ahead(p);
    if (!x.ahead) return amountCell(p.balance, { over: true, settled: true, label: 'Balance owed', cls: 'fin-left' });
    var td = el('td', { className: 'n fin-left', 'data-p': '2', 'data-v': String(cents(p.balance)) }); // no "Balance owed" label on a phone: the pill says it all
    var pill = ui.pill('info', 'Advance ' + money(x.ahead)); // 1.36.0 (FORMS-POLISH 5 #5): short; the full words in its tip (never "loan")
    pill.classList.add('fin-ahead'); pill.title = 'Advanced, beans still to come: ' + money(x.ahead);
    pill.insertBefore(el('span', { className: 'sr-only', text: 'Advanced, beans still to come: ' }), pill.firstChild);
    td.appendChild(pill);
    if (x.over) td.appendChild(ui.pill('info', F.money(-x.over, { over: true })));
    return td;
  }
  function anyAdvance(payees) { return (payees || []).some(function (p) { return (cents(p.advanced) || 0) > 0; }); }
  function lbs(v) { return v === null || v === undefined ? '' : (Math.round(v * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 }); }

  /* ---------- state ---------- */
  var Q0 = new URLSearchParams(location.search), VIEWS = ['payees', 'sales', 'invoices', 'records']; // P3-C: invoices; 2.21.0: All records
  var S = { season: Q0.get('season') || '', data: null, open: null, busy: false, view: VIEWS.indexOf(Q0.get('view')) >= 0 ? Q0.get('view') : 'payees', year: Q0.get('year') || '', deep: null,
    spotEntry: Object.create(null), undone: Object.create(null) }; // 2.22.0: one entry per hint (kept for a retry); payments already undone

  function read() {
    if (S.busy) return Promise.resolve();
    S.busy = true;
    if (A.updated) A.updated($('updated'), S.data ? S.data.at : null, true); else $('updated').textContent = 'Loading…';
    if (!S.data) $('loading').replaceChildren(ui.skeleton('strip', 3), ui.skeleton('rows', 6));
    var wantAll = S.view === 'records' || !!(S.open && S.open.season && S.open.season !== S.season); // review LOW 4: the other seasons only while All records is open (S1); 1.38.0: or a person's panel of another season
    return ask({ action: 'read', what: 'finances', season: S.season || undefined, all_seasons: wantAll || undefined }).then(function (p) {
      if (p && p.ok) p.__all_asked = wantAll; // never sent anywhere: whether this read asked for the other seasons
      S.busy = false;
      if (!p.ok) {
        if (!cred.admin && !p.suspended && window.CH_SIGNIN) { CH_SIGNIN.show(); return; } // a worker's or viewer's link without money: the sign-in, as the other admin pages
        throw new Error(p.error || 'The Sheet refused the request.');
      }
      use(p);
    }).catch(function (err) {
      S.busy = false;
      $('loading').replaceChildren();
      if (A.updated) A.updated($('updated'), S.data ? S.data.at : null, false); else $('updated').textContent = '';
      $('problem').hidden = false;
      $('problem-text').textContent = 'Could not load the finances (' + (err.message || err) + '). Check the internet connection and press Refresh.';
    });
  }

  function use(p) {
    S.data = p; S.season = p.season;
    tagSeasons(p);
    $('problem').hidden = true; $('loading').replaceChildren(); $('main').hidden = false;
    if (A.navRole) A.navRole(true); // this person may see money: the Finances link stays
    if (A.updated) A.updated($('updated'), p.at, false);
    var sel = $('season');
    sel.replaceChildren.apply(sel, (p.seasons || []).map(function (x) { return new Option('Season ' + x, x); }));
    sel.value = p.season; sel.hidden = !(p.seasons || []).length;
    try { var q = new URLSearchParams(location.search); if (p.season) q.set('season', p.season); else q.delete('season'); var qs = q.toString(); history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) { /* the address stays */ }
    $('paused-banner').hidden = !p.suspended;
    if (p.suspended) $('paused-title').textContent = ((C.brand && C.brand.company) || 'The company') + ' is paused by Batchstory.';
    $('pay-signin').hidden = !!p.can_pay || !!p.suspended;
    drawStats(p.payees || []);
    drawSpot(p); // 2.22.0: Paid on the spot
    drawTable(p.payees || []);
    drawSales(p);
    drawInvoices(p); // P3-C
    drawRecords(p); // 2.21.0
    showView(S.view);
    if (S.pending) { var go = S.pending; S.pending = null; if (go.season === S.season) openRecordPayee(go); } // 2.21.0: a record of another season, opened once that season is read
    if (S.open !== null) { var again = find(S.open.name, S.open.season); if (again && S.open.panel && document.contains(S.open.panel.node)) fillPanel(again); }
    if (S.deep !== null) { var nm = S.deep; S.deep = null; if (find(nm) && S.open === null) openPayee(nm); } // 1.38.0: #payee=<name> (an unknown name opens nothing)
  }
  /** 1.38.0 (money plan C): every payee carries its own season, so its panel works on that season whatever the page shows. */
  function tagSeasons(p) {
    (p.payees || []).forEach(function (x) { x.season = String(p.season || ''); });
    (Array.isArray(p.all) ? p.all : []).forEach(function (s) { (s.payees || []).forEach(function (x) { x.season = String(s.season); }); });
  }
  /** A payee by name: of the loaded season, or (1.38.0) of another season the read holds (`all`, S1). */
  function find(name, season) {
    var d = S.data || {}, list = d.payees || [];
    if (season !== undefined && season !== null && String(season) !== String(d.season || '')) {
      var s = (Array.isArray(d.all) ? d.all : []).filter(function (x) { return String(x.season) === String(season); })[0];
      list = s ? s.payees || [] : [];
    }
    return list.filter(function (x) { return x.name === name; })[0] || null;
  }
  /** 1.38.0: the person named in the address's fragment (#payee=…, never the query string: D7), or null. */
  function hashPayee() {
    var m = /(?:^#|&)payee=([^&]*)/.exec(location.hash || '');
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return null; }
  }
  function dropHash() { if (hashPayee() !== null) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* the address stays */ } } }

  /** 1.36.0 (FORMS-POLISH 5 #2, #3): at most four tiles, each with a count under it; on a phone the lead tile comes first, then a 2 × 2 grid. */
  function tile(label, c, note, cls, fmt) {
    return el('li', { className: (c === 0 ? 'is-zero' : '') + (cls ? ' ' + cls : '') }, [el('span', { className: 'stat-l', text: label }), el('span', { className: 'stat-v', text: (fmt || money)(c || 0) }), note ? el('span', { className: 'stat-n', text: note }) : null]);
  }
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function drawStats(payees) {
    var t = F.totals(payees);
    var deliveries = payees.reduce(function (n, p) { return n + (p.deliveries || []).length; }, 0);
    var live = function (kind) { return payees.reduce(function (n, p) { return n + (p.payments || []).filter(function (x) { return !x.cancelled_at && (kind === 'advance' ? x.kind === 'advance' : x.kind !== 'advance'); }).length; }, 0); };
    var toPay = payees.filter(function (p) { return cents(p.balance) > 0; }).length;
    var adv = t.advanced > 0 ? tile('Advanced', t.advanced, count(live('advance'), 'advance', 'advances')) : null; // 2.19.0: only in a season with an advance
    $('fin-stats').replaceChildren.apply($('fin-stats'), [tile('Beans bought', t.owed, count(deliveries, 'delivery', 'deliveries')), tile('Paid', t.paid, count(live('payment'), 'payment', 'payments')), adv,
      tile('Balance owed', t.left, count(toPay, 'payee', 'payees') + ' to pay', 'fin-lead')].filter(Boolean));
  }

  var sorter = null, filt = null;
  function drawTable(payees) {
    var body = $('fin-rows'), adv = anyAdvance(payees);
    $('fin-th-adv').hidden = !adv; // 2.19.0: the Advanced column only in a season with an advance
    body.replaceChildren.apply(body, payees.map(function (p) { return row(p, adv); }));
    $('fin-box').hidden = !payees.length; $('fin-bar').hidden = !payees.length;
    $('fin-none').hidden = !!payees.length;
    if (!payees.length) $('fin-none').replaceChildren(ui.empty('No beans bought yet' + (S.season ? ' in season ' + S.season : ''), 'Deliveries with an amount paid show here, one row per person or farm paid.'));
    var table = $('fin-table');
    if (!sorter) sorter = ui.sortable(table, { keep: true }); else ui.sortable(table, { keep: true });
    if (!filt) filt = ui.filter(table, { search: $('q'), count: $('count'), noun: ['payee', 'payees'] }); else filt.run();
  }
  function row(p, adv) {
    var last = F.lastPaid(p);
    var open = el('button', { type: 'button', className: 'open fin-open', text: p.name, 'aria-haspopup': 'dialog' });
    var lastTd = el('td', { 'data-v': last });
    if (last) lastTd.textContent = day(last); else none(lastTd);
    var tr = el('tr', { className: 'is-link', 'data-name': p.name }, [
      el('td', { className: 'fin-name' }, [open, el('span', { className: 'sr-only', text: ' ' + (p.deliveries || []).map(function (d) { return d.farm; }).join(' ') })]),
      el('td', { className: 'n', 'data-v': String((p.deliveries || []).length), 'data-p': '2', 'data-label': 'Deliveries', text: String((p.deliveries || []).length) }),
      amountCell(p.owed), amountCell(p.paid),
      (function () { var td = amountCell(p.advanced, { cls: 'fin-adv' }); td.hidden = !adv; return td; })(),
      balanceCell(p),
      lastTd,
      payCell(p),
      el('td', { className: 'go' }, [icon('chevron-right', 18)]),
    ]);
    open.addEventListener('click', function () { openPayee(p.name, open); });
    tr.addEventListener('click', function (ev) { if (!ev.target.closest('a, button, input, select')) openPayee(p.name, open); });
    return tr;
  }

  /**
   * 1.36.0 (Andrew, 4 Dec: "I couldn't find how to add a payment"): Mark paid on each row with a balance owed above 0. It opens the
   * payee's panel with the Mark paid amount (the balance) in focus. Only where a payment can be recorded: as the page's ⋯.
   */
  function canRecord() { return !!(S.data && S.data.can_pay && !S.data.suspended); }
  function payCell(p) {
    var td = el('td', { className: 'act fin-pay-act' });
    if (!canRecord() || !((cents(p.balance) || 0) > 0)) return td;
    var b = el('button', { type: 'button', className: 'btn btn-secondary btn-sm fin-mark', text: 'Mark paid', 'aria-label': 'Mark paid: ' + p.name, 'aria-haspopup': 'dialog' });
    b.addEventListener('click', function () { openPayee(p.name, b, true); });
    td.appendChild(b);
    return td;
  }

  /*
   * 2.22.0 (money plan 3a, D9, decision O1): Paid on the spot. A delivery ticked "Paid on the spot" on a phone is a hint, never a
   * payment (CH_FIN.spotHints: still open while no live payment names it and the payee's balance is above 0). The list sits
   * between the figures and the table, only while there is one. Mark paid on a row is one tap: the existing payment_add (that
   * delivery's date and amount, Deliveries covered = it, note "Paid on the spot"), then a toast with Undo, which cancels that
   * payment with the reason "Undone after Mark paid" (payment_cancel: nothing is deleted). Above the balance: asked in place first.
   * Only where a payment can be recorded (a named signed-in admin, not paused); everyone else sees the rows with no button.
   */
  var SPOT_NOTE = 'Paid on the spot', SPOT_UNDO = 'Undone after Mark paid';
  function drawSpot(p) {
    var hints = F.spotHints(p.payees || [], p.season), box = $('fin-spot');
    var open = Object.create(null); // review L3: an entry kept for a retry goes once its hint is no longer open (paid, settled or untied)
    hints.forEach(function (h) { open[h.season + '|' + h.intake_id] = true; });
    Object.keys(S.spotEntry).forEach(function (k) { if (!open[k]) delete S.spotEntry[k]; });
    spotNote(S.spotNote && S.spotNote.until > Date.now() ? S.spotNote.text : ''); // review N1: survives the redraw
    box.hidden = !hints.length;
    if (!hints.length) { $('spot-rows').replaceChildren(); return; }
    var title = $('spot-title');
    title.textContent = 'Paid on the spot · ' + hints.length;
    var head = $('spot-h'), oldTip = head.querySelector('.infotip');
    if (!oldTip && A.infoTip) head.appendChild(A.infoTip('Paid on the spot', 'Marked on the delivery form. It becomes a payment only when an admin marks it paid.'));
    $('spot-rows').replaceChildren.apply($('spot-rows'), hints.map(spotRow));
  }
  function spotRow(h) {
    var amt = money(h.cents);
    var li = el('li', { className: 'spot-row', 'data-id': h.intake_id, 'data-payee': h.payee }, [
      el('span', { className: 'spot-name', text: h.payee }),
      el('span', { className: 'spot-det', text: [h.date ? day(h.date) : '', h.intake_id, h.ferment ? 'Ferment ' + h.ferment : ''].filter(Boolean).join(' · ') }),
      el('span', { className: 'n spot-amt', text: amt }),
      el('span', { className: 'spot-act' }),
      el('div', { className: 'spot-more', hidden: true }),
    ]);
    if (canRecord()) {
      var b = el('button', { type: 'button', className: 'btn btn-secondary btn-sm spot-mark', text: 'Mark paid', 'aria-label': 'Mark paid: ' + h.payee + ', ' + amt });
      b.addEventListener('click', function () { spotPay(h, li, b, false); });
      li.querySelector('.spot-act').appendChild(b);
    }
    return li;
  }
  /** Review N1: a short line under the figures that outlives the page's redraw: shown for a few seconds, or until the next action. */
  var spotNoteT = null;
  function spotNote(text, ms) {
    var n = $('spot-note');
    if (ms) { S.spotNote = text ? { text: text, until: Date.now() + ms } : null; clearTimeout(spotNoteT); if (text) spotNoteT = setTimeout(function () { spotNote('', 1); }, ms); }
    n.textContent = text || ''; n.hidden = !text;
  }
  function spotMore(li, kids) { var m = li.querySelector('.spot-more'); m.replaceChildren.apply(m, kids || []); m.hidden = !kids || !kids.length; return m; }
  function spotErr(li, text) { // review L2: the row's Mark paid comes back with the message, whatever asked before
    spotMore(li, [el('p', { className: 'field-msg bad', role: 'alert', text: text })]);
    var m = li.querySelector('.spot-mark'); if (m) { m.hidden = false; m.disabled = false; }
  }
  /** More than the balance owed: asked here, in the row, before anything is written (the server asks too: needs_confirm). */
  function spotOver(h, li, b) {
    var cancel = el('button', { type: 'button', className: 'btn btn-secondary', text: 'Cancel' });
    var yes = el('button', { type: 'button', className: 'btn btn-primary spot-yes', text: 'Mark paid' });
    spotMore(li, [el('div', { className: 'confirm warn', role: 'group', 'aria-label': 'Confirm' }, [
      el('span', { className: 'confirm-title', text: 'Mark ' + money(h.cents) + ' paid to ' + h.payee + '?' }),
      el('span', { className: 'confirm-note', text: 'It is more than the balance owed, ' + money(Math.max(0, h.balance || 0)) + '.' }),
      el('div', { className: 'confirm-actions' }, [cancel, yes]),
    ])]);
    b.hidden = true;
    cancel.addEventListener('click', function () { spotMore(li, null); b.hidden = false; b.focus(); });
    yes.addEventListener('click', function () { spotPay(h, li, yes, true); });
    yes.focus();
  }
  function spotPay(h, li, b, sure) {
    if (b.disabled) return; // a double tap sends once (and the server records one: the same entry)
    spotNote('', 1); // the next action clears the "changed meanwhile" line
    if (!sure && h.balance !== null && h.cents > h.balance) { spotOver(h, li, b); return; }
    var key = h.season + '|' + h.intake_id, entry = S.spotEntry[key] || (S.spotEntry[key] = uuid());
    var body = { action: 'payment_add', entry_id: entry, paid_to: h.payee, season: h.season, paid_on: h.date || S.data.today, amount: F.plain(h.cents), check_no: '', note: SPOT_NOTE,
      covered: [h.intake_id], from_balance: h.from_balance, confirm_over: sure || undefined };
    var words = b.textContent;
    b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = 'Marking…';
    var idle = function () { b.disabled = false; b.removeAttribute('aria-busy'); b.textContent = words; };
    ask(body).then(function (r) {
      idle();
      if (r.ok && (r.status === 'saved' || r.status === 'duplicate')) {
        delete S.spotEntry[key];
        var pid = r.payment_id; // review L3: a duplicate answer carries it too (Code.gs finDuplicate_), so Undo still works
        ui.toastUndo(r.status === 'duplicate' ? 'Already recorded.' : 'Marked paid: ' + money(h.cents) + ' to ' + h.payee + '.', pid ? function () { spotUndo(pid, h, uuid()); } : null);
        return read();
      }
      if (r.needs_confirm && !sure) { spotOver(h, li, li.querySelector('.spot-mark') || b); return; }
      if (r.stale) { spotNote('Changed meanwhile: refreshed.', 6000); read(); return; } // review N1: the list is drawn again, so the line sits above it
      spotErr(li, r.error || 'Not saved. Try again.');
      if (r.suspended) read();
    }).catch(function (e) {
      void e; idle();
      spotErr(li, 'Not saved: no connection. Press Mark paid again; it is recorded once.');
    });
  }
  /** Undo: cancel that payment, once, with a reason. Nothing is deleted: the payment shows cancelled and the hint comes back. */
  function spotUndo(pid, h, entry, sure) {
    if (S.undone[pid] && !sure) return;
    S.undone[pid] = true;
    var host = $('spot-undo');
    ask({ action: 'payment_cancel', entry_id: entry, payment_id: pid, reason: SPOT_UNDO, confirm_exported: sure || undefined }).then(function (r) {
      if (r.ok && (r.status === 'saved' || r.status === 'duplicate')) { host.hidden = true; host.replaceChildren(); ui.toast('Undone. The payment is cancelled.'); return read(); }
      if (r.needs_confirm && !sure) { // already in a QuickBooks Desktop file: nothing was changed; ask here (10.1, point 2)
        var keepIt = el('button', { type: 'button', className: 'btn btn-secondary', text: 'Keep it' });
        var yes = el('button', { type: 'button', className: 'btn btn-danger', text: 'Cancel payment' });
        host.replaceChildren(el('div', { className: 'confirm warn spot-undo-ask', role: 'group', 'aria-label': 'Confirm' }, [
          el('span', { className: 'confirm-title', text: 'Cancel ' + pid + ' (' + money(h.cents) + ' to ' + h.payee + ')?' }),
          el('span', { className: 'confirm-note', text: r.error || '' }),
          el('div', { className: 'confirm-actions' }, [keepIt, yes]),
        ]));
        host.hidden = false;
        keepIt.addEventListener('click', function () { host.hidden = true; host.replaceChildren(); });
        yes.addEventListener('click', function () { yes.disabled = true; spotUndo(pid, h, entry, true); });
        yes.focus();
        return;
      }
      host.replaceChildren(el('p', { className: 'field-msg bad', role: 'alert', text: r.error || 'Not undone. Cancel the payment from the payee\'s Timeline.' }));
      host.hidden = false;
      if (r.stale || r.suspended) read();
    }).catch(function (e) {
      void e; S.undone[pid] = false;
      ui.toastUndo('Not undone: no connection.', function () { spotUndo(pid, h, entry, sure); }); // the same entry again: cancelled once
    });
  }

  /* ---------- one payee: the side panel ---------- */
  /**
   * The payee panel. season: the season of the record it was opened from (1.38.0, money plan C: the panel takes its season from
   * the payee, never from the page, so a person of season 4 opened from All records while the page shows 5 is paid in season 4).
   */
  function openPayee(name, from, toPay, season) {
    var p = find(name, season);
    if (!p) return;
    var ps = p.season || S.season;
    if (from && from.focus) from.focus(); // the panel gives the keyboard back here when it closes
    var panel = ui.panel({ title: p.name, body: el('div', { className: 'fin-panel' }), onClose: function () { S.open = null; dropHash(); } });
    S.open = { name: name, season: ps, panel: panel, entry: uuid(), form: null };
    if (S.data.can_pay || name !== F.NO_PAYEE) { // 1.36.0 (FORMS-POLISH 5 #7): Record an advance… is in the panel's ⋯; 2.21.0: so is Print statement (read only: the ⋯ is there for everyone)
      var dots = el('button', { type: 'button', className: 'btn btn-ghost btn-icon fin-panel-more', id: 'fin-panel-more', 'aria-label': 'More actions for ' + p.name }, [icon('ellipsis', 18)]);
      ui.menu(dots, [S.data.can_pay ? { label: 'Record an advance…', onSelect: function () { newAdvance(find(name, ps) || p); } } : null,
        name !== F.NO_PAYEE ? { label: 'Print statement', onSelect: function () { openStatement(ps, name); } } : null]); // review nit: nobody to hand "(no payee)" a statement
      var head = panel.node.querySelector('.panel-head'), x = head && head.querySelector('button:last-child');
      if (head) head.insertBefore(dots, x);
    }
    fillPanel(p);
    if (toPay) { var amt = document.getElementById('fp-amount'); if (amt) { amt.focus(); if (amt.select) amt.select(); } } // the amount starts at the balance
  }
  function fillPanel(p) {
    var o = S.open, box = o.panel.body.firstChild;
    var keep = o.form ? { on: o.form.on.value, amt: o.form.amt.value, chk: o.form.chk.value, note: o.form.note.value, ticks: o.form.ticks() } : null;
    var b = cents(p.balance), a = cents(p.advanced) || 0, x = F.ahead(p);
    var facts = el('dl', { className: 'facts' }, [
      el('div', {}, [el('dt', { text: 'Beans bought' }), moneyDd(cents(p.owed))]),
      el('div', {}, [el('dt', { text: 'Paid' }), moneyDd(cents(p.paid))]),
      a > 0 ? el('div', {}, [el('dt', { text: 'Advanced' }), el('dd', { id: 'fin-advanced', text: money(a) + ' (set against the beans)' })]) : null, // 2.19.0
      x.ahead ? el('div', {}, [el('dt', { text: 'Advanced, beans still to come' }), el('dd', { className: 'fin-balance', text: money(x.ahead) })]) // a prepayment: never "loan" or "owes you money" (Andrew, 3 Dec)
        : el('div', {}, [el('dt', { text: b < 0 ? 'Overpaid' : 'Balance owed' }), b === 0 ? el('dd', { className: 'fin-balance' }, [ui.pill('', 'Settled')]) : moneyDd(b === null ? null : Math.abs(b), 'fin-balance')]),
      x.over ? el('div', {}, [el('dt', { text: 'Overpaid' }), el('dd', { text: money(x.over) })]) : null,
      el('div', {}, [el('dt', { text: 'Season' }), el('dd', { text: p.season || S.season })]),
    ]);
    box.replaceChildren(facts, payForm(p, keep), timelineBlock(p)); // 1.36.0 (#6): the balance, Mark paid, then what it is made of; 1.38.0: one Timeline
    if (A.fill) A.fill(box);
  }
  /*
   * 1.38.0 (money plan C, D4): the Timeline: the person's bean purchases, payments and advances of the season in one list with a
   * running balance (CH_FIN.timeline). Worked out oldest first, shown newest first, so the top row's balance is the Balance owed
   * above. A cancelled row stays at its date, struck through, with a dash for its balance: it changes nothing. A payment or an
   * advance keeps its own ⋯ (Cancel this payment… / Cancel this advance…, askCancel), where a payment can be recorded.
   */
  function timelineBlock(p) {
    var canPay = S.data.can_pay, body = el('tbody', {}), spot = F.spotOpen(p);
    F.timeline(p).slice().reverse().forEach(function (t) { body.appendChild(timeRow(p, t, canPay, spot)); });
    var head = el('tr', {}, [el('th', { text: 'Date' }), el('th', { text: 'Record' }), el('th', { className: 'n', text: 'Amount' }), el('th', { className: 'n', text: 'Balance' }),
      el('th', { className: 'act' }, [el('span', { className: 'sr-only', text: 'Actions' })])]);
    return el('section', { className: 'fin-sec' }, [el('h3', { className: 'fin-h', id: 'fin-time-h', text: 'Timeline' }),
      el('div', { className: 'table-wrap' }, [el('table', { className: 'table rowlist fin-time', id: 'fin-time', 'aria-labelledby': 'fin-time-h' }, [el('thead', {}, [head]), body])])]);
  }
  var TIME_WORDS = { purchase: 'Bean purchase', payment: 'Payment', advance: 'Advance' };
  function timeRow(p, t, canPay, spot) {
    var x = t.item || {}, off = t.cancelled, pay = t.type !== 'purchase';
    var dt = el('td', { className: 'strike fin-t-date' }); if (t.date) dt.textContent = day(t.date); else none(dt);
    var ids = (pay ? [x.id, x.check_no ? 'check ' + x.check_no : ''] : [x.intake_id, x.ferment ? 'Ferment ' + x.ferment : '', F.lbsText(x.lbs) ? F.lbsText(x.lbs) + ' lbs' : '']).filter(Boolean).join(' · ');
    var rec = el('td', { className: 'fin-t-rec' }, [
      el('div', { className: 'strike fin-t-what', text: TIME_WORDS[t.type] }),
      el('div', { className: 'strike fin-t-sub' }, [t.date ? el('span', { className: 'fin-t-day', text: day(t.date) + ' · ' }) : null, ids,
        !pay && spot && spot[t.id] ? (function () { var b = ui.pill('warn', 'Paid on the spot'); b.classList.add('fin-t-spot'); return b; })() : null]), // on a phone the date leads the second line; 2.22.0: an open hint, a word only
    ]);
    if (pay && x.note) rec.appendChild(el('div', { className: 'strike fin-t-sub', text: x.note }));
    if (pay && x.covered && x.covered.length) rec.appendChild(el('div', { className: 'strike fin-t-sub', text: 'Covers ' + x.covered.join(', ') }));
    if (pay) rec.appendChild(el('div', { className: 'strike fin-t-sub', text: 'Recorded by ' + (x.by || 'an admin') + (x.at ? ' on ' + day(x.at) : '') }));
    if (off) rec.appendChild(el('div', { className: 'fin-t-cancel' }, [ui.pill('bad', 'Cancelled'), el('span', { text: ' by ' + (x.cancelled_by || 'an admin') + ' on ' + day(x.cancelled_at) + ': ' + x.cancel_reason })]));
    var amt = el('td', { className: 'n strike fin-t-amt' });
    if (t.cents === null) none(amt); else amt.textContent = money(pay ? -t.cents : t.cents); // what it does to the balance: "-EC$ 402.00" for a payment
    if (!pay) { var tip = F.deliveryTip(x, p.name); if (tip) amt.title = tip; }
    var tr = el('tr', { className: 'fin-t fin-t-' + t.type + (off ? ' is-cancelled' : ''), 'data-id': t.id, 'data-type': t.type }, [dt, rec, amt, timeBalance(t), el('td', { className: 'act' })]);
    if (pay && canPay && !off) {
      var dots = el('button', { type: 'button', className: 'btn btn-ghost btn-icon btn-sm', 'aria-label': 'Actions for ' + x.id }, [icon('ellipsis', 18)]);
      ui.menu(dots, [{ label: t.type === 'advance' ? 'Cancel this advance…' : 'Cancel this payment…', danger: true, onSelect: function () { askCancel(tr, x); } }]);
      tr.lastChild.appendChild(dots);
    } else if (!pay && x.intake_id && p.name !== F.NO_PAYEE) { // 1.39.0 (NEXT-UX 3.7): a bean purchase's ⋯ → Open receipt (read only: for everyone who can open the panel; "Print receipt" until 1.40.2)
      var more = el('button', { type: 'button', className: 'btn btn-ghost btn-icon btn-sm', 'aria-label': 'Actions for ' + x.intake_id }, [icon('ellipsis', 18)]);
      ui.menu(more, [{ label: 'Open receipt', onSelect: function () { openReceipt(x.intake_id); } }]);
      tr.lastChild.appendChild(more);
    }
    return tr;
  }
  /** The balance after a row, in the Payments table's words: an amount, Settled at 0, Advance … or Overpaid … below 0; a dash when cancelled. */
  function timeBalance(t) {
    var td = el('td', { className: 'n fin-t-bal', 'data-p': '2', 'data-label': 'Balance' });
    if (t.balance === null || t.balance === undefined) return none(td);
    td.setAttribute('data-v', String(t.balance));
    if (t.balance === 0) { td.appendChild(ui.pill('', 'Settled')); return td; }
    if (t.balance > 0) { td.textContent = money(t.balance); return td; }
    td.removeAttribute('data-label'); // the pill says it all
    var two = function (word, c) { var b = ui.pill('info', ''); b.appendChild(document.createTextNode(word + ' ')); b.appendChild(el('span', { className: 'nw', text: money(c) })); return b; }; // the figure never wraps
    if (t.ahead) {
      var pill = two('Advance', t.ahead); pill.classList.add('fin-ahead'); pill.title = 'Advanced, beans still to come: ' + money(t.ahead);
      pill.insertBefore(el('span', { className: 'sr-only', text: 'Advanced, beans still to come: ' }), pill.firstChild);
      td.appendChild(pill);
    }
    if (t.over) td.appendChild(two('Overpaid', t.over));
    return td;
  }

  /* ---------- Mark paid ---------- */
  function payForm(p, keep) {
    var o = S.open;
    if (!S.data.can_pay) {
      o.form = null;
      return el('section', { className: 'fin-sec' }, [el('h3', { className: 'fin-h', text: 'Mark paid' }),
        el('div', { className: 'notice info', id: 'fin-pay-off' }, [icon('info', 20), el('div', { className: 'notice-body', text: S.data.suspended ? 'Payments cannot be recorded while the company is paused.' : 'Sign in with your own email and password to record payments.' })])]);
    }
    var b = cents(p.balance);
    var tomorrow = new Date(Date.parse(S.data.today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    var on = el('input', { type: 'date', id: 'fp-on', max: tomorrow, value: keep ? keep.on : S.data.today, required: true });
    var amt = el('input', { type: 'text', id: 'fp-amount', inputmode: 'decimal', autocomplete: 'off', value: keep ? keep.amt : b > 0 ? F.plain(b) : '' });
    var chk = el('input', { type: 'text', id: 'fp-check', autocomplete: 'off', maxlength: '30', value: keep ? keep.chk : '' });
    var note = el('input', { type: 'text', id: 'fp-note', autocomplete: 'off', maxlength: '200', value: keep ? keep.note : '' });
    var spot = F.spotOpen(p), unpaid = F.unpaid(p);
    unpaid = unpaid.filter(function (d) { return spot[d.intake_id]; }).concat(unpaid.filter(function (d) { return !spot[d.intake_id]; })); // 2.22.0: an open Paid on the spot first (never ticked for you)
    var boxes = unpaid.map(function (d, i) {
      var cb = el('input', { type: 'checkbox', id: 'fp-d' + i, value: d.intake_id });
      if (keep && keep.ticks.indexOf(d.intake_id) >= 0) cb.checked = true;
      return el('label', { className: 'check', 'for': 'fp-d' + i }, [cb, el('span', { text: ' ' + (d.date ? day(d.date) + ' · ' : '') + 'Ferment ' + d.ferment + ' · ' + money(cents(d.due)) + (spot[d.intake_id] ? ' · Paid on the spot' : '') })]);
    });
    var err = el('p', { className: 'field-msg bad', id: 'fp-err', role: 'alert', hidden: true });
    var conf = el('div', { id: 'fp-confirm', hidden: true });
    var save = el('button', { type: 'button', className: 'btn btn-primary', id: 'fp-save', text: 'Mark paid' });
    var form = el('form', { className: 'fin-form', id: 'fp-form', novalidate: true }, [
      el('div', { className: 'f' }, [el('label', { 'for': 'fp-on', text: 'Paid on' }), on]),
      el('div', { className: 'f' }, [el('label', { 'for': 'fp-amount', text: 'Amount (EC$)' }), amt, el('span', { className: 'hint', text: b > 0 ? 'Balance ' + money(b) : F.ahead(p).ahead ? 'Nothing owed: ' + money(F.ahead(p).ahead) + ' advanced' : 'Nothing owed' })]),
      el('div', { className: 'f' }, [el('label', { 'for': 'fp-check' }, ['Check number ', el('span', { className: 'opt', text: '(optional)' })]), chk]),
      el('div', { className: 'f' }, [el('label', { 'for': 'fp-note' }, ['Note ', el('span', { className: 'opt', text: '(optional)' })]), note]),
      boxes.length ? el('fieldset', { className: 'ticks' }, [el('legend', {}, ['Deliveries covered ', el('span', { className: 'opt', text: '(optional)' })])].concat(boxes)) : null,
      err, conf,
      el('div', { className: 'fin-actions' }, [save]),
    ]);
    o.form = { on: on, amt: amt, chk: chk, note: note, ticks: function () { return boxes.map(function (l) { return l.querySelector('input'); }).filter(function (c) { return c.checked; }).map(function (c) { return c.value; }); } };
    var showErr = function (t) { err.hidden = !t; err.textContent = t || ''; o.msg = t || ''; }; // kept when the panel is drawn again with fresh numbers
    if (o.msg) showErr(o.msg);
    form.addEventListener('submit', function (ev) { ev.preventDefault(); save.click(); });
    save.addEventListener('click', function () {
      showErr('');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(on.value)) { showErr('Choose the day the payment was made.'); on.focus(); return; }
      if (on.value > tomorrow) { showErr('The date is in the future. Use the day the payment was made.'); on.focus(); return; }
      var a = F.amountOf(amt.value, S.data.max_amount);
      if (a.error) { showErr(a.error); amt.focus(); return; }
      if (/^[=+\-@]/.test(chk.value.trim())) { showErr('A check number cannot start with = + - or @.'); chk.focus(); return; }
      var body = { action: 'payment_add', entry_id: o.entry, paid_to: p.name, season: p.season || S.season, paid_on: on.value, amount: a.text, check_no: chk.value.trim(), note: note.value.trim(), covered: o.form.ticks(), from_balance: p.balance };
      confirmBox(conf, 'Mark ' + money(a.cents) + ' paid to ' + p.name + ' on ' + day(on.value) + '?', '', '', 'Mark paid', function (yes) {
        if (a.cents <= b) { send(body, yes, conf, showErr); return; }
        // more than the balance owed: asked again, here, before anything is sent (the server asks too: needs_confirm)
        confirmBox(conf, money(a.cents) + ' is more than the ' + money(Math.max(0, b)) + ' balance owed to ' + p.name + '. Record it anyway?', 'warn',
          p.name + ' will show as overpaid by ' + money(a.cents - b) + '.', 'Record it anyway', function (y2) { send(Object.assign({}, body, { confirm_over: true }), y2, conf, showErr); });
      });
    });
    return el('section', { className: 'fin-sec' }, [el('h3', { className: 'fin-h', text: 'Mark paid' }), form]);
  }
  /** An in-page confirmation (never the browser's confirm): the question, an optional note, Yes and Back. */
  function confirmBox(host, question, tone, extra, yesWords, onYes) {
    var pre = host.id === 'fa-confirm' ? 'fa' : 'fp'; // 2.19.0: the advance form sits beside Mark paid in one panel: its own button IDs
    var yes = el('button', { type: 'button', className: 'btn ' + (tone === 'bad' ? 'btn-danger' : 'btn-primary'), id: pre + '-yes', text: yesWords });
    var back = el('button', { type: 'button', className: 'btn btn-secondary', id: pre + '-back', text: 'Back' });
    host.replaceChildren(el('div', { className: 'confirm' + (tone ? ' ' + tone : ''), role: 'group', 'aria-label': 'Confirm' }, [
      el('span', { className: 'confirm-title', text: question }), extra ? el('span', { className: 'confirm-note', text: extra }) : null,
      el('div', { className: 'confirm-actions' }, [back, yes]),
    ]));
    host.hidden = false;
    var acts = host.parentNode && host.parentNode.querySelector('.fin-actions');
    if (acts) acts.hidden = true; // one set of buttons at a time: the question's
    back.addEventListener('click', function () { host.hidden = true; host.replaceChildren(); if (acts) { acts.hidden = false; var b = acts.querySelector('button'); if (b) b.focus(); } });
    yes.addEventListener('click', function () { onYes(yes); });
    yes.focus();
  }
  function closeConf(conf) { conf.hidden = true; conf.replaceChildren(); var acts = conf.parentNode && conf.parentNode.querySelector('.fin-actions'); if (acts) acts.hidden = false; }
  function send(body, yes, conf, showErr, done) {
    yes.disabled = true; yes.setAttribute('aria-busy', 'true');
    ask(body).then(function (r) {
      yes.disabled = false; yes.removeAttribute('aria-busy');
      if (r.ok && (r.status === 'saved' || r.status === 'duplicate')) {
        closeConf(conf);
        if (done) done(r); // 2.19.0: an advance starts its own next draft
        else if (S.open) { S.open.entry = uuid(); S.open.form = null; }
        ui.toast(r.status === 'duplicate' ? 'Already recorded.' : 'Saved. ' + (r.message || ''));
        return read();
      }
      if (r.needs_confirm) { // the server says it is more than still to pay: ask again, here, then send the same entry with confirm_over
        confirmBox(conf, r.error, 'warn', '', 'Record it anyway', function (y2) { send(Object.assign({}, body, { confirm_over: true }), y2, conf, showErr, done); });
        return;
      }
      closeConf(conf);
      showErr(r.error || 'Not saved. Try again.');
      if (r.stale || r.suspended) read(); // the page was out of date: show what is true now
    }).catch(function (e) {
      yes.disabled = false; yes.removeAttribute('aria-busy');
      closeConf(conf);
      void e;
      showErr('Not saved: no connection. Press ' + (body.action === 'advance_add' ? 'Record advance' : 'Mark paid') + ' again; it is recorded once.'); // 1.36.0 (#15)
    });
  }

  /* ---------- 2.19.0: Record an advance… (a prepayment for beans; advance_add) ---------- */
  /**
   * 1.36.0 (FORMS-POLISH 5 #4, #7, #10): Record an advance… is in the page's ⋯ (Payments) and in a payee's ⋯. It opens its own
   * side panel: for that payee (their name and the season shown), or with a name to type and a season to pick. No intro; what the
   * QuickBooks Desktop file does with it (2.21.0) is the (i) by the title.
   */
  function newAdvance(p) {
    var st = { entry: uuid(), advMsg: '' };
    var pnl = ui.panel({ title: p ? 'Record an advance: ' + p.name : 'Record an advance', body: el('div', { className: 'fin-panel' }) });
    var h = pnl.node.querySelector('.panel-head h2');
    if (h && A.infoTip) { var t = A.infoTip('Advances', 'An advance is a prepayment for beans still to come, set against the beans that payee brings. The QuickBooks Desktop file records it as a check, then sets it against the beans as they arrive.'); t.classList.add('fin-title-tip'); h.appendChild(t); }
    var f = advanceForm(p || null, null, { entry: function () { return st.entry; }, done: function () { st.entry = uuid(); try { pnl.close(); } catch (e) { /* closed already */ } }, msg: st });
    pnl.body.firstChild.replaceChildren(f.node);
    if (A.fill) A.fill(pnl.body.firstChild);
    var n = document.getElementById(p ? 'fa-amount' : 'fa-name'); if (n) n.focus();
  }
  /** The form itself. p: the payee (its panel), or null (a name to type and a season to pick). keep: what was typed. ctx: {entry(), done(), msg (keeps the error)}. */
  function advanceForm(p, keep, ctx) {
    var tomorrow = new Date(Date.parse(S.data.today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    var names = (S.data && Array.isArray(S.data.payee_names) ? S.data.payee_names : ((S.data && S.data.payees) || []).map(function (x) { return x.name; })); // every season's (2.19.0 review nit)
    var name = null, seasonSel = null, fields = [];
    if (!p) {
      var dl = el('datalist', { id: 'fa-names' }, names.map(function (n) { return el('option', { value: n }); }));
      name = el('input', { type: 'text', id: 'fa-name', autocomplete: 'off', maxlength: '200', list: 'fa-names', value: keep ? keep.name : '' });
      fields.push(el('div', { className: 'f' }, [el('label', { 'for': 'fa-name', text: 'Advance to' }), name, dl, el('span', { className: 'hint', text: 'Name as on their deliveries.' })]));
      var seasons = [];
      [S.data.current_season, S.season].concat(S.data.seasons || []).forEach(function (x) { x = String(x || '').trim(); if (x && seasons.indexOf(x) < 0) seasons.push(x); });
      seasonSel = el('select', { id: 'fa-season' }, seasons.map(function (x) { return el('option', { value: x, text: 'Season ' + x + (x === String(S.data.current_season || '') ? ' (this season)' : '') }); }));
      if (keep && keep.season) seasonSel.value = keep.season;
      fields.push(el('div', { className: 'f' }, [el('label', { 'for': 'fa-season', text: 'Season' }), seasonSel]));
    }
    var on = el('input', { type: 'date', id: 'fa-on', max: tomorrow, value: keep ? keep.on : S.data.today, required: true });
    var amt = el('input', { type: 'text', id: 'fa-amount', inputmode: 'decimal', autocomplete: 'off', value: keep ? keep.amt : '' });
    var chk = el('input', { type: 'text', id: 'fa-check', autocomplete: 'off', maxlength: '30', value: keep ? keep.chk : '' });
    var note = el('input', { type: 'text', id: 'fa-note', autocomplete: 'off', maxlength: '200', value: keep ? keep.note : '' });
    var err = el('p', { className: 'field-msg bad', id: 'fa-err', role: 'alert', hidden: true });
    var conf = el('div', { id: 'fa-confirm', hidden: true });
    var save = el('button', { type: 'button', className: 'btn btn-primary', id: 'fa-save', text: 'Record advance' });
    var form = el('form', { className: 'fin-form', id: 'fa-form', novalidate: true }, fields.concat([
      el('div', { className: 'f' }, [el('label', { 'for': 'fa-on', text: 'Paid on' }), on]),
      el('div', { className: 'f' }, [el('label', { 'for': 'fa-amount', text: 'Amount (EC$)' }), amt]),
      el('div', { className: 'f' }, [el('label', { 'for': 'fa-check' }, ['Check number ', el('span', { className: 'opt', text: '(optional)' })]), chk]),
      el('div', { className: 'f' }, [el('label', { 'for': 'fa-note' }, ['Note ', el('span', { className: 'opt', text: '(optional)' })]), note]),
      err, conf,
      el('div', { className: 'fin-actions' }, [save]),
    ]));
    var showErr = function (t) { err.hidden = !t; err.textContent = t || ''; ctx.msg.advMsg = t || ''; };
    if (ctx.msg.advMsg) showErr(ctx.msg.advMsg);
    form.addEventListener('submit', function (ev) { ev.preventDefault(); save.click(); });
    save.addEventListener('click', function () {
      showErr('');
      var who = p ? p.name : name.value.trim();
      var season = p ? p.season || S.season : seasonSel.value; // 1.38.0: a payee's own season
      if (!who) { showErr('Say who the advance is for.'); name.focus(); return; }
      if (F.formulaLike(who)) { showErr('A name cannot start with = + - or @.'); if (name) name.focus(); return; }
      if (!season) { showErr('Choose the season the beans are for.'); if (seasonSel) seasonSel.focus(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(on.value)) { showErr('Choose the day the advance was paid.'); on.focus(); return; }
      if (on.value > tomorrow) { showErr('The date is in the future. Use the day the advance was paid.'); on.focus(); return; }
      var a = F.amountOf(amt.value, S.data.max_amount);
      if (a.error) { showErr(a.error); amt.focus(); return; }
      if (/^[=+\-@]/.test(chk.value.trim())) { showErr('A check number cannot start with = + - or @.'); chk.focus(); return; }
      // the balance this page shows for that name in that season (0 for someone new): the server refuses if it is no longer true
      var shown = season === S.season, empty = (S.data.seasons || []).indexOf(season) < 0, known = p || (shown ? find(who) : null);
      if (!p && !shown && !empty) { showErr('Show season ' + season + ' first (the season menu at the top), then record the advance there.'); return; }
      var body = { action: 'advance_add', entry_id: ctx.entry(), paid_to: who, season: season, paid_on: on.value, amount: a.text, check_no: chk.value.trim(), note: note.value.trim(), from_balance: known ? known.balance : '0.00' };
      confirmBox(conf, 'Record an advance of ' + money(a.cents) + ' to ' + who + ' on ' + day(on.value) + '?', '', 'For the beans of season ' + season + '.', 'Record advance', function (yes) {
        send(body, yes, conf, showErr, function () { if (!p) S.season = season; ctx.done(); }); // then the page shows that season (a payee's panel keeps the page's)
      });
    });
    return { node: form, keep: function () { return { name: name ? name.value : '', season: seasonSel ? seasonSel.value : '', on: on.value, amt: amt.value, chk: chk.value, note: note.value }; } };
  }

  /* ---------- Cancel this payment… (a reason, confirmed in the panel) ---------- */
  /** row: the record's Timeline row; the box is a full-width row under it (1.38.0). */
  function askCancel(row, x) {
    var tb = row.parentNode;
    Array.prototype.slice.call(tb.querySelectorAll('tr.fin-cancel-row')).forEach(function (r) { r.remove(); });
    var reason = el('input', { type: 'text', id: 'fc-reason', maxlength: '200', autocomplete: 'off' });
    var err = el('p', { className: 'field-msg bad', role: 'alert', hidden: true });
    var adv = x.kind === 'advance', what = adv ? 'advance' : 'payment'; // 2.19.0
    var yes = el('button', { type: 'button', className: 'btn btn-danger', id: 'fc-yes', text: 'Cancel ' + what });
    var keepIt = el('button', { type: 'button', className: 'btn btn-secondary', id: 'fc-keep', text: 'Keep it' });
    var box = el('div', { className: 'confirm bad fin-cancel-box' }, [
      el('span', { className: 'confirm-title', text: 'Cancel ' + x.id + ' (' + money(cents(x.amount)) + ' on ' + day(x.paid_on) + ')?' }),
      el('span', { className: 'confirm-note', text: 'It stays in the list, struck through, and no longer counts as ' + (adv ? 'advanced' : 'paid') + '. This cannot be undone: record it again if it was right.' }),
      el('div', { className: 'f' }, [el('label', { 'for': 'fc-reason', text: 'Why' }), reason]), err,
      el('div', { className: 'confirm-actions' }, [keepIt, yes]),
    ]);
    var holder = el('tr', { className: 'fin-cancel-row' }, [el('td', { colspan: '5' }, [box])]);
    tb.insertBefore(holder, row.nextSibling);
    reason.focus();
    var entry = uuid(), sure = false; // 2.14.0: sure = the admin said yes after "exported to QuickBooks Desktop"
    keepIt.addEventListener('click', function () { holder.remove(); });
    yes.addEventListener('click', function () {
      var why = reason.value.trim();
      if (!why) { err.hidden = false; err.textContent = 'Say why the ' + what + ' is cancelled.'; reason.focus(); return; }
      yes.disabled = true; yes.setAttribute('aria-busy', 'true');
      ask({ action: 'payment_cancel', entry_id: entry, payment_id: x.id, reason: why, confirm_exported: sure || undefined }).then(function (r) {
        yes.disabled = false; yes.removeAttribute('aria-busy');
        if (r.ok && (r.status === 'saved' || r.status === 'duplicate')) { ui.toast('Cancelled ' + x.id + '.'); return read(); }
        if (r.needs_confirm && !sure) { sure = true; err.hidden = false; err.textContent = r.error; yes.textContent = 'Yes, cancel it here too'; yes.focus(); return; } // already in a QuickBooks Desktop file: nothing was changed; ask once more, here
        err.hidden = false; err.textContent = r.error || 'Not cancelled. Try again.';
        if (r.stale || r.suspended) read();
      }).catch(function (e) {
        yes.disabled = false; yes.removeAttribute('aria-busy');
        void e; err.hidden = false; err.textContent = 'Not cancelled: no connection. Press Cancel ' + what + ' again; it is done once.';
      });
    });
  }

  /* ---------- P3-B: the two views (Payments, Local sales), kept in the address as ?view=sales ---------- */
  function tabButtons() { return Array.prototype.slice.call($('fin-tabs').querySelectorAll('[role="tab"]')); }
  function showView(v, focus) {
    S.view = VIEWS.indexOf(v) >= 0 ? v : 'payees';
    tabButtons().forEach(function (b) {
      var on = b.getAttribute('data-tab') === S.view;
      b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    var sales = S.view === 'sales', invs = S.view === 'invoices', recs = S.view === 'records';
    if (recs && S.data && !S.data.__all_asked && !S.busy) setTimeout(read, 0); // review LOW 4: the other seasons are read when the tab opens
    $('view-payees').hidden = S.view !== 'payees'; $('view-sales').hidden = !sales; $('view-invoices').hidden = !invs; $('view-records').hidden = !recs;
    $('season').hidden = S.view !== 'payees' || !(S.data && (S.data.seasons || []).length);
    $('sale-year').hidden = !sales;
    $('fin-more').hidden = !(S.data && (S.view === 'payees' ? (S.data.payees || []).some(function (x) { return x.name !== F.NO_PAYEE; }) || canRecord() : S.data.can_pay && !S.data.suspended && sales && window.CH_LISTS && (load('ch.admin', {}) || {}).session)); // 2.21.0: Print statements (read only) on Payments for everyone
    $('page-sub').textContent = sales ? 'Local sales.' : invs ? 'Invoices by pallet.' : recs ? 'Every money record, newest first.' : 'Bean payments by payee.'; // 1.36.0 (FORMS-POLISH 5 #1); 2.21.0: All records
    if (invs && A.infoTip) $('page-sub').appendChild(A.infoTip('Invoices', 'A pallet\'s invoice is the pounds of nibs shipped × the price per lb. Make one by hand for anything not recorded in the app. Print it, then mark it paid.'));
    var q = new URLSearchParams(location.search);
    if (S.view !== 'payees') q.set('view', S.view); else q.delete('view');
    if (sales && S.year && S.year !== thisYear()) q.set('year', S.year); else q.delete('year');
    var qs = q.toString();
    try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) { /* the address stays */ }
  }
  $('fin-tabs').addEventListener('click', function (ev) { var b = ev.target.closest('[role="tab"]'); if (b) showView(b.getAttribute('data-tab')); });
  $('fin-tabs').addEventListener('keydown', function (ev) { // arrow keys move along the tabs, as the other pages' do
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') return;
    var bs = tabButtons(), i = bs.indexOf(document.activeElement);
    if (i < 0) return;
    ev.preventDefault();
    var n = ev.key === 'Home' ? 0 : ev.key === 'End' ? bs.length - 1 : (i + (ev.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length;
    showView(bs[n].getAttribute('data-tab'), true);
  });

  /* ---------- P3-B: Local sales: one calendar year (a sale has no ferment, so no season) ---------- */
  function thisYear() { return S.data && S.data.today ? S.data.today.slice(0, 4) : String(new Date().getFullYear()); }
  function qty(s) { return s.quantity === null || s.quantity === undefined ? '' : (Math.round(s.quantity * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + (s.unit ? ' ' + s.unit : ''); } // no quantity: nothing (the cell shows the dash), never just a unit
  function findSale(id) { return ((S.data && S.data.local_sales) || []).filter(function (x) { return x.id === id; })[0] || null; }
  function drawSales(p) {
    var sales = p.local_sales || [], now = thisYear(), years = F.saleYears(sales, now);
    if (years.indexOf(S.year) < 0) S.year = now;
    var ys = $('sale-year');
    ys.replaceChildren.apply(ys, years.map(function (y) { return new Option(y, y); })); // 1.36.0: plain years
    ys.value = S.year;
    var y = F.localSales(sales, S.year), mine = S.year === now;
    var live = y.sales.filter(function (s) { return !s.cancelled_at; }).length, gone = y.sales.length - live;
    var counted = count(live, 'sale', 'sales') + (gone ? ' · ' + gone + ' cancelled' : ''); // 1.36.0 (#12): the tile and the count say the same
    var paidN = y.sales.filter(function (s) { return !s.cancelled_at && s.paid; }).length;
    $('sale-stats').replaceChildren(
      tile(mine ? 'Sold this year' : 'Sold in ' + S.year, y.sold, counted, 'fin-lead'),
      tile('Paid', y.paid, count(paidN, 'sale', 'sales')),
      tile('Not yet paid', y.unpaid, count(y.open || 0, 'sale', 'sales') + ' to collect', y.unpaid > 0 ? 'fin-due' : ''));
    $('sale-add').hidden = !p.can_pay;
    $('sale-signin').hidden = !!p.can_pay || !!p.suspended;
    $('sale-count').textContent = counted;
    var body = $('sale-rows');
    body.replaceChildren.apply(body, y.sales.map(function (s) { return saleRow(s, p.can_pay); }));
    $('sale-box').hidden = !y.sales.length;
    $('sale-none').hidden = !!y.sales.length;
    if (!y.sales.length) $('sale-none').replaceChildren(ui.empty('No local sales ' + (mine ? 'this year' : 'in ' + S.year), p.can_pay ? 'Add a sale to start.' : 'Sales an admin writes down show here.'));
    ui.sortable($('sale-table'), { keep: true });
  }
  function saleRow(s, canPay) {
    var off = !!s.cancelled_at;
    var dt = el('td', { className: 'strike', 'data-v': s.date, text: day(s.date) });
    var what = el('td', { className: 'sale-what', 'data-p': '2' }, [el('span', { className: 'strike', text: s.what }),
      s.note ? el('span', { className: 'sale-note', text: s.note }) : null,
      off ? el('span', { className: 'sale-note sale-cancel', text: 'Cancelled by ' + (s.cancelled_by || 'an admin') + ' on ' + day(s.cancelled_at) + ': ' + s.cancel_reason }) : null]);
    var q = el('td', { className: 'n strike', 'data-p': '2', 'data-v': s.quantity === null || s.quantity === undefined ? '' : String(s.quantity), text: qty(s) });
    var buyer = el('td', { className: 'strike', 'data-p': '2' });
    if (s.buyer) buyer.textContent = s.buyer; else none(buyer);
    var total = amountCell(s.total, { cls: 'strike' });
    total.setAttribute('data-p', '2');
    var paid = el('td', { className: 'sale-paid', 'data-p': '2', 'data-v': off ? 'c' : s.paid ? 'p' + s.paid_on : 'n' }, [off ? ui.pill('bad', 'Cancelled') : s.paid ? ui.pill('ok', 'Paid ' + day(s.paid_on)) : ui.pill('warn', 'Not paid')]);
    var act = el('td', { className: 'act' });
    if (canPay && !off) {
      var dots = el('button', { type: 'button', className: 'btn btn-ghost btn-icon btn-sm', 'aria-label': 'Actions for ' + s.id }, [icon('ellipsis', 18)]);
      ui.menu(dots, [s.paid ? null : { label: 'Mark as paid…', onSelect: function () { askSale(s, 'paid', dots); } },
        { label: 'Cancel this sale…', danger: true, onSelect: function () { askSale(s, 'cancel', dots); } }]);
      act.appendChild(dots);
    }
    return dashEmpty(el('tr', { className: 'sale' + (off ? ' is-cancelled' : ''), 'data-id': s.id }, [dt, what, q, buyer, total, paid, act]));
  }
  /** The facts of one sale, for the panels. */
  function saleFacts(s) {
    var fact = function (k, v) { var dd = el('dd', {}); if (v) dd.textContent = v; else none(dd); return el('div', {}, [el('dt', { text: k }), dd]); };
    return el('dl', { className: 'facts' }, [fact('Date', day(s.date)), fact('What', s.what), fact('Quantity', qty(s)), fact('Buyer', s.buyer),
      fact('Price per unit', s.price === null ? '' : money(cents(s.price))), fact('Total', s.total === null ? '' : money(cents(s.total))),
      fact('Paid', s.paid ? day(s.paid_on) : 'Not yet'), fact('Note', s.note), fact('Recorded by', (s.by || 'an admin') + (s.at ? ' on ' + day(s.at) : ''))]);
  }
  /** Mark as paid… or Cancel this sale…: the side panel, with one question to confirm (never the browser's confirm). */
  function askSale(s, kind, from) {
    if (from && from.focus) from.focus(); // the panel gives the keyboard back here when it closes
    var paid = kind === 'paid', entry = uuid();
    var tomorrow = new Date(Date.parse(S.data.today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    var input = paid ? el('input', { type: 'date', id: 'sp-on', max: tomorrow, value: S.data.today, required: true })
      : el('input', { type: 'text', id: 'sc-reason', maxlength: '200', autocomplete: 'off' });
    var err = el('p', { className: 'field-msg bad', id: paid ? 'sp-err' : 'sc-err', role: 'alert', hidden: true });
    var yes = el('button', { type: 'button', className: 'btn ' + (paid ? 'btn-primary' : 'btn-danger'), id: paid ? 'sp-yes' : 'sc-yes', text: paid ? 'Mark paid' : 'Cancel sale' });
    var back = el('button', { type: 'button', className: 'btn btn-secondary', id: paid ? 'sp-back' : 'sc-keep', text: paid ? 'Back' : 'Keep it' });
    var title = (paid ? 'Mark ' + s.id : 'Cancel ' + s.id) + ' (' + money(cents(s.total)) + (s.buyer ? (paid ? ' from ' : ' to ') + s.buyer : '') + ')' + (paid ? ' as paid?' : '?');
    var box = el('div', { className: 'confirm' + (paid ? '' : ' bad'), role: 'group', 'aria-label': 'Confirm' }, [
      el('span', { className: 'confirm-title', text: title }),
      el('span', { className: 'confirm-note', text: paid ? 'It then counts as paid. This is filled in once.' : 'It stays in the list, struck through, and no longer counts. This cannot be undone: add it again if it was right.' }),
      el('div', { className: 'f' }, [el('label', { 'for': input.id, text: paid ? 'Paid on' : 'Why' }), input]), err,
      el('div', { className: 'confirm-actions' }, [back, yes]),
    ]);
    var pnl = ui.panel({ title: (paid ? 'Mark as paid: ' : 'Cancel: ') + s.id, body: el('div', { className: 'fin-panel' }, [saleFacts(s), box]) });
    input.focus();
    back.addEventListener('click', function () { pnl.close(); });
    var fail = function (t) { err.hidden = false; err.textContent = t; };
    yes.addEventListener('click', function () {
      err.hidden = true;
      var v = input.value.trim(), body;
      if (paid) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { fail('Choose the day it was paid.'); input.focus(); return; }
        if (v > tomorrow) { fail('The date is in the future. Use the day it was paid.'); input.focus(); return; }
        body = { action: 'local_sale_paid', entry_id: entry, sale_id: s.id, paid_on: v };
      } else {
        if (!v) { fail('Say why the sale is cancelled.'); input.focus(); return; }
        body = { action: 'local_sale_cancel', entry_id: entry, sale_id: s.id, reason: v, confirm_exported: yes.dataset.sure === '1' || undefined };
      }
      yes.disabled = true; yes.setAttribute('aria-busy', 'true');
      ask(body).then(function (r) {
        yes.disabled = false; yes.removeAttribute('aria-busy');
        if (r.ok && (r.status === 'saved' || r.status === 'duplicate' || r.already)) { pnl.close(); ui.toast(r.status === 'duplicate' ? 'Already done.' : r.message || 'Saved.'); return read(); } // already: marked paid on that day before, nothing changed
        if (r.needs_confirm && yes.dataset.sure !== '1') { yes.dataset.sure = '1'; fail(r.error); yes.textContent = 'Yes, cancel it here too'; yes.focus(); return; } // 2.14.0: in a QuickBooks Desktop file: nothing changed; ask once more, here
        fail(r.error || 'Not saved. Try again.');
        if (r.stale || r.suspended) read();
      }).catch(function (e) {
        yes.disabled = false; yes.removeAttribute('aria-busy');
        void e; fail('Not saved: no connection. Press ' + yes.textContent + ' again; it is done once.');
      });
    });
  }

  /* ---------- P3-B: Add a sale (the side panel; asked in the page before anything is sent) ---------- */
  /** A pick list from Answer choices, with Other… (a typed answer) at the end. */
  function pick(id, items, label) {
    var otherOpt = el('option', { value: '', 'data-other': '1', text: 'Other…' });
    var sel = el('select', { id: id }, [el('option', { value: '', text: 'Choose…' })].concat((items || []).map(function (x) { return el('option', { value: x, text: x }); }), [otherOpt]));
    var other = el('input', { type: 'text', id: id + '-other', maxlength: '80', autocomplete: 'off', 'aria-label': label + ': other', placeholder: 'Type it', hidden: true });
    var isOther = function () { return sel.selectedIndex === sel.options.length - 1; };
    if (!(items || []).length) { otherOpt.selected = true; other.hidden = false; }
    sel.addEventListener('change', function () { other.hidden = !isOther(); if (!other.hidden) other.focus(); });
    return { sel: sel, other: other, value: function () { return isOther() ? other.value.trim() : sel.value; } };
  }
  function addSale() {
    if (!S.data || !S.data.can_pay) return;
    var lists = S.data.sale_lists || {}, max = S.data.max_amount, entry = uuid();
    var tomorrow = new Date(Date.parse(S.data.today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    var date = el('input', { type: 'date', id: 'ls-date', max: tomorrow, value: S.data.today, required: true });
    var what = pick('ls-what', lists.items, 'What was sold'), unit = pick('ls-unit', lists.units, 'Unit');
    var qn = el('input', { type: 'text', id: 'ls-qty', inputmode: 'decimal', autocomplete: 'off' });
    var buyer = el('input', { type: 'text', id: 'ls-buyer', maxlength: '200', autocomplete: 'off' });
    var price = el('input', { type: 'text', id: 'ls-price', inputmode: 'decimal', autocomplete: 'off' });
    var total = el('input', { type: 'text', id: 'ls-total', inputmode: 'decimal', autocomplete: 'off' });
    var totalHint = el('span', { className: 'hint', id: 'ls-total-hint' });
    var yesR = el('input', { type: 'radio', name: 'ls-paid', id: 'ls-paid-yes', value: 'yes' }), noR = el('input', { type: 'radio', name: 'ls-paid', id: 'ls-paid-no', value: 'no' });
    var paidOn = el('input', { type: 'date', id: 'ls-paid-on', max: tomorrow, value: S.data.today });
    var paidOnBox = el('div', { className: 'f', id: 'ls-paid-on-box', hidden: true }, [el('label', { 'for': 'ls-paid-on', text: 'Paid on' }), paidOn]);
    var note = el('input', { type: 'text', id: 'ls-note', maxlength: '200', autocomplete: 'off' });
    var err = el('p', { className: 'field-msg bad', id: 'ls-err', role: 'alert', hidden: true });
    var conf = el('div', { id: 'ls-confirm', hidden: true });
    var save = el('button', { type: 'button', className: 'btn btn-primary', id: 'ls-save', text: 'Add sale' });
    var opt = function (t) { return [t + ' ', el('span', { className: 'opt', text: '(optional)' })]; };
    var form = el('form', { className: 'fin-form', id: 'ls-form', novalidate: true }, [
      el('div', { className: 'f' }, [el('label', { 'for': 'ls-date', text: 'Date' }), date]),
      el('div', { className: 'f' }, [el('label', { 'for': 'ls-what', text: 'What was sold' }), what.sel, what.other]),
      el('div', { className: 'sale-two' }, [
        el('div', { className: 'f' }, [el('label', { 'for': 'ls-qty', text: 'Quantity' }), qn]),
        el('div', { className: 'f' }, [el('label', { 'for': 'ls-unit', text: 'Unit' }), unit.sel, unit.other]),
      ]),
      el('div', { className: 'f' }, [el('label', { 'for': 'ls-buyer' }, opt('Buyer')), buyer]),
      el('div', { className: 'f' }, [el('label', { 'for': 'ls-price' }, opt('Price per unit (EC$)')), price]),
      el('div', { className: 'f' }, [el('label', { 'for': 'ls-total', text: 'Total (EC$)' }), total, totalHint]),
      el('fieldset', { className: 'ticks' }, [el('legend', { text: 'Paid?' }), el('div', { className: 'chips' }, [
        el('label', { className: 'chip-opt', 'for': 'ls-paid-yes' }, [yesR, el('span', { text: 'Yes' })]),
        el('label', { className: 'chip-opt', 'for': 'ls-paid-no' }, [noR, el('span', { text: 'Not yet' })]),
      ])]),
      paidOnBox,
      el('div', { className: 'f' }, [el('label', { 'for': 'ls-note' }, opt('Note')), note]),
      err, conf,
      el('div', { className: 'fin-actions' }, [save]),
    ]);
    var pnl = ui.panel({ title: 'Add a sale', body: el('div', { className: 'fin-panel' }, [form]) });
    if (A.fill) A.fill(form);
    // the total works itself out from quantity × price; with no price it is typed
    var paidOnTouched = false;
    var sum = function () {
      if (price.value.trim()) {
        var q = F.quantityOf(qn.value), pr = F.amountOf(price.value, max);
        total.readOnly = true;
        total.value = !q.error && !pr.error ? F.plain(F.saleTotal(q.hundredths, pr.cents)) : '';
        totalHint.textContent = 'Quantity × price per unit.';
      } else {
        if (total.readOnly) { total.readOnly = false; total.value = ''; }
        totalHint.textContent = 'Type the total, or a price per unit to work it out.';
      }
    };
    sum();
    qn.addEventListener('input', sum); price.addEventListener('input', sum);
    var paidChoice = function () { paidOnBox.hidden = !yesR.checked; };
    yesR.addEventListener('change', paidChoice); noR.addEventListener('change', paidChoice);
    paidOn.addEventListener('input', function () { paidOnTouched = true; });
    date.addEventListener('input', function () { if (!paidOnTouched) paidOn.value = date.value; }); // paid on the day of the sale, unless changed
    var showErr = function (t) { err.hidden = !t; err.textContent = t || ''; };
    form.addEventListener('submit', function (ev) { ev.preventDefault(); save.click(); });
    save.addEventListener('click', function () {
      showErr('');
      var d = date.value, w = what.value(), u = unit.value(), b = buyer.value.trim(), n = note.value.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { showErr('Choose the day of the sale.'); date.focus(); return; }
      if (d > tomorrow) { showErr('The date is in the future. Use the day of the sale.'); date.focus(); return; }
      if (!w) { showErr('Choose what was sold, or type it under Other…'); (what.other.hidden ? what.sel : what.other).focus(); return; }
      var q = F.quantityOf(qn.value);
      if (q.error) { showErr(q.error); qn.focus(); return; }
      if (!u) { showErr('Choose the unit, or type it under Other…'); (unit.other.hidden ? unit.sel : unit.other).focus(); return; }
      var pr = null;
      if (price.value.trim()) { pr = F.amountOf(price.value, max); if (pr.error) { showErr('Price per unit: ' + pr.error); price.focus(); return; } }
      var t = F.amountOf(total.value, max);
      if (t.error) { showErr('Total: ' + t.error); total.focus(); return; }
      if (pr && Math.abs(t.cents - F.saleTotal(q.hundredths, pr.cents)) > 1) { showErr('The total does not match quantity × price.'); return; }
      if (!yesR.checked && !noR.checked) { showErr('Say whether it has been paid.'); yesR.focus(); return; }
      var isPaid = yesR.checked;
      if (isPaid && !/^\d{4}-\d{2}-\d{2}$/.test(paidOn.value)) { showErr('Choose the day it was paid.'); paidOn.focus(); return; }
      if (isPaid && paidOn.value > tomorrow) { showErr('The paid date is in the future. Use the day it was paid.'); paidOn.focus(); return; }
      var body = { action: 'local_sale_add', entry_id: entry, sale_date: d, what: w, quantity: q.text, unit: u, buyer: b, price: pr ? pr.text : '', total: t.text,
        paid: isPaid, paid_on: isPaid ? paidOn.value : '', note: n };
      confirmBox(conf, 'Add ' + q.text + ' ' + u + ' of ' + w + (b ? ' to ' + b : '') + ' on ' + day(d) + ', ' + money(t.cents) + (isPaid ? ', paid on ' + day(paidOn.value) : ', not yet paid') + '?', '', '', 'Add sale', function (yes) {
        yes.disabled = true; yes.setAttribute('aria-busy', 'true');
        ask(body).then(function (r) {
          yes.disabled = false; yes.removeAttribute('aria-busy');
          if (r.ok && (r.status === 'saved' || r.status === 'duplicate')) {
            pnl.close();
            ui.toast(r.status === 'duplicate' ? 'Already recorded.' : 'Saved. ' + (r.message || ''));
            S.year = F.yearOf(d) || S.year; // show the year the sale is in
            return read();
          }
          closeConf(conf);
          showErr(r.error || 'Not saved. Try again.');
          if (r.suspended) read();
        }).catch(function (e) {
          yes.disabled = false; yes.removeAttribute('aria-busy');
          closeConf(conf);
          void e; showErr('Not saved: no connection. Press Add sale again; it is recorded once.');
        });
      });
    });
  }
  /* ---------- P3-C: Invoices: one per pallet to the US company, in US$ ---------- */
  function usd(c) { return F.usd(c); }
  function usdT(t) { var c = cents(t); return c === null ? '' : usd(c); }
  /** A row's empty cells show the muted dash (a real 0 stays 0): nothing is left blank. */
  function dashEmpty(tr) {
    Array.prototype.forEach.call(tr.cells, function (c) { if (!c.classList.contains('act') && !c.classList.contains('go') && !c.classList.contains('none') && !c.children.length && c.textContent.trim() === '') none(c); });
    return tr;
  }
  function lbsV(t) { var h = F.lbsHundredths(t); return h === null ? '' : String(h); } // sorts by hundredths; nothing recorded is empty, not 0
  function lbsT(t) { var h = F.lbsHundredths(t); return h === null ? '' : lbs(h / 100); }
  function invUrl(no) { return 'invoice.html?no=' + encodeURIComponent(no); }
  function findInvoice(no) { return ((S.data && S.data.invoices) || []).filter(function (x) { return x.no === no; })[0] || null; }
  function findPallet(id) { return ((S.data && S.data.to_invoice) || []).filter(function (x) { return x.shipment_id === id; })[0] || null; }
  function invStatus(x) {
    var td = el('td', { className: 'inv-status', 'data-p': '2', 'data-v': x.cancelled_at ? 'c' : x.paid_on ? 'p' + x.paid_on : 'n' });
    td.appendChild(x.cancelled_at ? ui.pill('bad', 'Cancelled') : x.paid_on ? ui.pill('ok', 'Paid ' + day(x.paid_on)) : ui.pill('warn', 'Not paid'));
    if (x.changed) { td.appendChild(document.createTextNode(' ')); td.appendChild(ui.pill('info', 'Pallet changed since')); }
    if (x.paid_on && x.payment_note) td.appendChild(el('span', { className: 'inv-note', text: x.payment_note })); // shown here only, never on the printed invoice
    return td;
  }
  function drawInvoices(p) {
    var list = (p.invoices || []).slice().reverse(), pals = p.to_invoice || [], t = F.invoiceTotals(p.invoices || []);
    if (!$('view-invoices')) return;
    var paidN = (p.invoices || []).filter(function (x) { return !x.cancelled_at && x.paid_on; }).length;
    $('inv-stats').replaceChildren(tile('Invoiced', t.invoiced, count(t.count || 0, 'invoice', 'invoices'), 'fin-lead', usd), tile('Paid', t.paid, count(paidN, 'invoice', 'invoices'), '', usd),
      tile('Outstanding', t.outstanding, count(t.open || 0, 'invoice', 'invoices') + ' to collect', t.outstanding > 0 ? 'fin-due' : '', usd));
    $('inv-signin').hidden = !!p.can_pay || !!p.suspended;
    $('inv-hand').hidden = !p.can_pay; $('inv-bar').hidden = !p.can_pay; // 1.30.1
    // pallets not invoiced yet
    var pb = $('pal-rows');
    pb.replaceChildren.apply(pb, pals.map(function (x) { return palRow(x, p.can_pay); }));
    $('pal-box').hidden = !pals.length; $('pal-none').hidden = !!pals.length;
    if (!pals.length) $('pal-none').replaceChildren(ui.empty('Nothing to invoice', 'Shipped pallets appear here until invoiced.'));
    ui.sortable($('pal-table'), { keep: true });
    // the invoices, newest number first
    var ib = $('inv-rows');
    ib.replaceChildren.apply(ib, list.map(function (x) { return invRow(x, p.can_pay); }));
    $('inv-box').hidden = !list.length; $('inv-none').hidden = !!list.length;
    if (!list.length) $('inv-none').replaceChildren(ui.empty('No invoices yet', p.can_pay ? 'Make one from a pallet above, or press New invoice.' : 'No invoices have been made.'));
    ui.sortable($('inv-table'), { keep: true });
  }
  function palRow(x, canPay) {
    var nibs = (x.packages || []).filter(function (k) { return !k.shells; }).length, shells = (x.packages || []).length - nibs;
    var to = el('td', { 'data-v': x.ship_date, 'data-p': '2', 'data-label': 'To port' }); if (x.ship_date) to.textContent = day(x.ship_date); else none(to);
    var act = el('td', { className: 'act' });
    if (canPay && !nibs) act.appendChild(el('span', { className: 'muted', text: 'Shells only' }));
    else if (canPay) {
      var b = el('button', { type: 'button', className: 'btn btn-secondary btn-sm', id: 'make-' + x.shipment_id, text: 'Make invoice…', 'aria-label': 'Make invoice for pallet ' + x.shipment_id });
      b.addEventListener('click', function () { askInvoice(x.shipment_id, b); });
      act.appendChild(b);
    }
    return dashEmpty(el('tr', { 'data-id': x.shipment_id }, [
      el('td', { className: 'id', text: x.shipment_id }), to,
      el('td', { className: 'n', 'data-p': '2', 'data-label': 'Packages', 'data-v': String((x.packages || []).length), text: nibs ? nibs + (shells ? ' + ' + shells + ' shells' : '') : shells + ' shells' }),
      el('td', { className: 'n', 'data-p': '2', 'data-label': 'Nib lbs', 'data-v': lbsV(x.lbs), text: lbsT(x.lbs) }),
      act,
    ]));
  }
  function invRow(x, canPay) {
    var off = !!x.cancelled_at;
    var link = el('a', { href: invUrl(x.no), className: 'id', text: x.no });
    var dt = el('td', { className: 'strike', 'data-v': x.date, text: day(x.date) });
    var total = el('td', { className: 'n strike', 'data-p': '2', 'data-label': 'Total', 'data-v': String(cents(x.total) || 0), text: usdT(x.total) });
    var act = el('td', { className: 'act' });
    var dots = el('button', { type: 'button', className: 'btn btn-ghost btn-icon btn-sm', 'aria-label': 'Actions for ' + x.no }, [icon('ellipsis', 18)]);
    ui.menu(dots, [{ label: 'Open', href: invUrl(x.no) },
      canPay && !off && !x.paid_on ? { label: 'Mark as paid…', onSelect: function () { askInvoiceDone(x.no, 'paid', dots); } } : null,
      canPay && !off && !x.paid_on ? { label: 'Cancel…', danger: true, onSelect: function () { askInvoiceDone(x.no, 'cancel', dots); } } : null]);
    act.appendChild(dots);
    return dashEmpty(el('tr', { className: 'inv' + (off ? ' is-cancelled' : ''), 'data-no': x.no }, [
      el('td', { 'data-v': String(x.no) }, [link]), dt,
      forCell(x),
      el('td', { className: 'n strike', 'data-p': '2', 'data-label': 'Lbs', 'data-v': lbsV(x.lbs), text: lbsT(x.lbs) }),
      total, invStatus(x), act,
    ]));
  }
  /** 1.30.1: what an invoice is for: "Pallet S26-03", or "By hand" with its For words. */
  function byHand(x) { return x.kind === 'by hand'; }
  function forWords(x) { return byHand(x) ? 'By hand' + (x.for_ref ? ': ' + x.for_ref : '') : 'Pallet ' + x.shipment_id; }
  function forCell(x) {
    var td = el('td', { className: 'strike inv-for', 'data-p': '2', 'data-v': byHand(x) ? 'b ' + (x.for_ref || '') : 'p ' + x.shipment_id });
    if (byHand(x)) { td.appendChild(el('span', { className: 'inv-kind', text: 'By hand' })); if (x.for_ref) td.appendChild(el('span', { className: 'inv-note', text: x.for_ref })); }
    else td.appendChild(el('span', { className: 'id', text: 'Pallet ' + x.shipment_id }));
    return td;
  }
  /** The packages of a pallet or an invoice: package, roast, lbs (shells marked, at no charge). */
  function packTable(pk) {
    return el('div', { className: 'table-wrap' }, [el('table', { className: 'table fin-deliveries inv-packs' }, [
      el('thead', {}, [el('tr', {}, ['Package', 'Roast', 'Lbs'].map(function (h, i) { return el('th', { className: i === 2 ? 'n' : '', text: h }); }))]),
      el('tbody', {}, (pk || []).map(function (k) {
        return dashEmpty(el('tr', {}, [el('td', { className: 'id', text: k.id }), el('td', { className: 'id', text: k.roast || '' }),
          el('td', { className: 'n', text: (k.lbs === null || k.lbs === undefined ? '' : lbs(k.lbs)) + (k.shells ? ' shells, no charge' : '') })]));
      })),
    ])]);
  }
  /** Make invoice…: the side panel; asked in the page before anything is sent. */
  function askInvoice(id, from) {
    var x = findPallet(id);
    if (!x || !S.data.can_pay) return;
    if (from && from.focus) from.focus();
    var set = S.data.invoice_settings || {}, entry = uuid();
    var fact = function (k, v) { var dd = el('dd', {}); if (v) dd.textContent = v; else none(dd); return el('div', {}, [el('dt', { text: k }), dd]); };
    var facts = el('dl', { className: 'facts' }, [fact('Pallet', x.shipment_id), fact('To port', x.ship_date ? day(x.ship_date) : ''), fact('Nibs', lbsT(x.lbs) + ' lbs'), fact('Bill to', set.bill_to)]);
    var body = el('div', { className: 'fin-panel' }, [facts, el('section', { className: 'fin-sec' }, [el('h3', { className: 'fin-h', text: 'Packages' }), packTable(x.packages)])]);
    var pnl = ui.panel({ title: 'Invoice for pallet ' + x.shipment_id, body: body });
    var setLink = function (words) { return el('p', { className: 'notice warn inv-set', id: 'inv-noprice' }, [el('span', { text: words + ' ' }), el('a', { href: 'settings.html#sec-invoice', text: 'Settings → Invoices' })]); };
    if (!set.price_per_lb) { body.appendChild(setLink('Set the price per lb under')); return; } // the price is a company setting (Q9)
    if (!set.bill_to) body.appendChild(el('p', { className: 'hint', id: 'inv-nobill', text: 'Bill to is not set. Set it in Settings → Invoices.' }));
    var tomorrow = new Date(Date.parse(S.data.today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    var date = el('input', { type: 'date', id: 'iv-date', max: tomorrow, value: S.data.today, required: true });
    var price = el('input', { type: 'text', id: 'iv-price', inputmode: 'decimal', autocomplete: 'off', value: set.price_per_lb });
    var lines = [];
    for (var i = 0; i < (set.lines_max || 3); i++) {
      lines.push({ label: el('input', { type: 'text', id: 'iv-l' + i, maxlength: String(set.label_max || 40), autocomplete: 'off', 'aria-label': 'Other line ' + (i + 1) + ': what for', placeholder: i ? '' : 'e.g. Freight' }),
        amount: el('input', { type: 'text', id: 'iv-a' + i, inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Other line ' + (i + 1) + ': US$' }) });
    }
    var sum = el('p', { className: 'inv-sum', id: 'iv-sum', 'aria-live': 'polite' });
    var err = el('p', { className: 'field-msg bad', id: 'iv-err', role: 'alert', hidden: true });
    var conf = el('div', { id: 'iv-confirm', hidden: true });
    var save = el('button', { type: 'button', className: 'btn btn-primary', id: 'iv-save', text: 'Make invoice' });
    var form = el('form', { className: 'fin-form', id: 'iv-form', novalidate: true }, [
      el('div', { className: 'f' }, [el('label', { 'for': 'iv-date', text: 'Invoice date' }), date]),
      el('div', { className: 'f' }, [el('label', { 'for': 'iv-price', text: 'Price per lb (US$)' }), price, el('span', { className: 'hint', text: 'From Settings → Invoices. Change it here for this invoice only.' })]),
      el('fieldset', { className: 'ticks inv-lines' }, [el('legend', {}, ['Other lines ', el('span', { className: 'opt', text: '(optional, up to ' + lines.length + ')' })])].concat(lines.map(function (l) { return el('div', { className: 'sale-two' }, [l.label, l.amount]); }))),
      sum, err, conf,
      el('div', { className: 'fin-actions' }, [save]),
    ]);
    body.appendChild(form);
    var lbsH = F.lbsHundredths(x.lbs) || 0;
    /** What the panel would bill: {error} or {priceText, amount, lines: [{label, amount (text)}], total} in cents. */
    var work = function () {
      var pr = F.priceOf(price.value, set.price_max);
      if (pr.error) return { error: pr.error, at: price };
      var out = [], extra = 0;
      for (var k = 0; k < lines.length; k++) {
        var lb = lines[k].label.value.replace(/\s+/g, ' ').trim(), am = lines[k].amount.value.trim();
        if (!lb && !am) continue;
        if (!lb || lb.indexOf(';') >= 0) return { error: 'Other line ' + (k + 1) + ': say what it is for (no ;).', at: lines[k].label };
        var a = F.amountOf(am.replace(/^US\$\s*/i, ''), set.max_total);
        if (a.error) return { error: 'Other line ' + (k + 1) + ': type the amount as a plain number of US$, like 120 or 120.50.', at: lines[k].amount };
        out.push({ label: lb, amount: a.text }); extra += a.cents;
      }
      var amt = F.invoiceAmount(lbsH, pr.units);
      return { price: pr, amount: amt, lines: out, total: amt + extra };
    };
    var show = function () {
      var w = work();
      sum.textContent = w.error ? '' : lbsT(x.lbs) + ' lbs × US$ ' + w.price.text + ' per lb = ' + usd(w.amount) + (w.lines.length ? ' · other lines ' + usd(w.total - w.amount) : '') + ' · Total ' + usd(w.total);
    };
    show();
    [price].concat(lines.map(function (l) { return l.label; }), lines.map(function (l) { return l.amount; })).forEach(function (n) { n.addEventListener('input', show); });
    if (A.fill) A.fill(body);
    date.focus();
    var showErr = function (t) { err.hidden = !t; err.textContent = t || ''; };
    form.addEventListener('submit', function (ev) { ev.preventDefault(); save.click(); });
    save.addEventListener('click', function () {
      showErr('');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { showErr('Choose the invoice date.'); date.focus(); return; }
      if (date.value > tomorrow) { showErr('The invoice date cannot be in the future.'); date.focus(); return; }
      var w = work();
      if (w.error) { showErr(w.error); w.at.focus(); return; }
      var no = set.next_no;
      var req = { action: 'invoice_create', entry_id: entry, shipment_id: x.shipment_id, invoice_date: date.value, price_per_lb: w.price.text, other_lines: w.lines, from_lbs: x.lbs, expect_no: no, from_bill_to: set.bill_to || '' }; // review L3: the Bill to this panel showed
      confirmBox(conf, 'Make invoice ' + no + ' for ' + usd(w.total) + '?', '', 'Pallet ' + x.shipment_id + ', dated ' + day(date.value) + '. The number is not reused, even if the invoice is cancelled.', 'Make invoice', function (yes) {
        yes.disabled = true; yes.setAttribute('aria-busy', 'true');
        ask(req).then(function (r) {
          yes.disabled = false; yes.removeAttribute('aria-busy');
          if (r.ok && (r.status === 'saved' || r.status === 'duplicate')) {
            pnl.close();
            ui.toast(r.status === 'duplicate' ? 'Already made.' : 'Saved. ' + (r.message || ''));
            return read();
          }
          closeConf(conf);
          showErr(r.error || 'Not saved. Try again.');
          if (r.stale || r.suspended) { pnl.close(); ui.toast(r.error || 'The page was out of date.'); read(); } // the pallet or the next number changed: show what is true now, then ask again
        }).catch(function (e) {
          yes.disabled = false; yes.removeAttribute('aria-busy');
          closeConf(conf);
          void e; showErr('Not saved: no connection. Press Make invoice again; it is made once.');
        });
      });
    });
  }
  /**
   * 1.30.1: Make an invoice by hand…, for a pallet (or anything) not recorded in the app. The side panel: date, For, up to
   * hand_lines_max lines (a description, then lbs or a quantity and a price, or just an amount), notes; the worked-out total
   * (CH_FIN.handInvoice, rounded to the cent exactly as the script does); asked in the page before anything is sent. Bill to,
   * From and the terms come from Settings → Invoices, as for a pallet's invoice.
   */
  function askHand(from) {
    if (!S.data || !S.data.can_pay) return;
    if (from && from.focus) from.focus();
    var set = S.data.invoice_settings || {}, entry = uuid(), most = set.hand_lines_max || 10;
    var fact = function (k, v) { var dd = el('dd', {}); if (v) dd.textContent = v; else none(dd); return el('div', {}, [el('dt', { text: k }), dd]); };
    var body = el('div', { className: 'fin-panel' }, [el('dl', { className: 'facts' }, [fact('Bill to', set.bill_to), fact('Number', set.next_no)])]);
    var pnl = ui.panel({ title: 'New invoice', body: body }); // 1.36.0: was Make an invoice by hand
    if (!set.bill_to) body.appendChild(el('p', { className: 'hint', id: 'ih-nobill' }, [el('span', { text: 'Bill to is not set. Set it in ' }), el('a', { href: 'settings.html#sec-invoice', text: 'Settings → Invoices' }), el('span', { text: '.' })]));
    var tomorrow = new Date(Date.parse(S.data.today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    var date = el('input', { type: 'date', id: 'ih-date', max: tomorrow, value: S.data.today, required: true });
    var ref = el('input', { type: 'text', id: 'ih-for', maxlength: String(set.for_max || 60), autocomplete: 'off', placeholder: 'e.g. Pallet of 12 Nov', required: true });
    var notes = el('input', { type: 'text', id: 'ih-notes', maxlength: String(set.notes_max || 300), autocomplete: 'off' });
    var rows = [], box = el('div', { className: 'ih-lines', id: 'ih-lines' });
    var addLine = function () {
      var i = rows.length, n = i + 1;
      var r = {
        description: el('input', { type: 'text', id: 'ih-d' + i, maxlength: String(set.desc_max || 80), autocomplete: 'off', 'aria-label': 'Line ' + n + ': what for', placeholder: i ? '' : 'e.g. Cocoa nibs' }),
        qty: el('input', { type: 'text', id: 'ih-q' + i, inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Line ' + n + ': lbs or quantity' }),
        unit: el('select', { id: 'ih-u' + i, 'aria-label': 'Line ' + n + ': lbs or a quantity' }, [el('option', { value: 'lbs', text: 'lbs' }), el('option', { value: 'qty', text: 'each' })]),
        price: el('input', { type: 'text', id: 'ih-p' + i, inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Line ' + n + ': price US$' }),
        amount: el('input', { type: 'text', id: 'ih-a' + i, inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Line ' + n + ': amount US$' }),
        auto: false,
      };
      rows.push(r);
      box.appendChild(el('div', { className: 'ih-line', 'data-line': String(i) }, [
        el('span', { className: 'ih-n', text: String(n) }), r.description,
        el('div', { className: 'ih-calc' }, [r.qty, r.unit, el('span', { className: 'ih-x', 'aria-hidden': 'true', text: '×' }), r.price, el('span', { className: 'ih-x', 'aria-hidden': 'true', text: '=' }), r.amount]),
      ]));
      [r.description, r.qty, r.price, r.amount].forEach(function (x) { x.addEventListener('input', show); });
      r.unit.addEventListener('change', show);
      more.hidden = rows.length >= most;
      return r;
    };
    var more = el('button', { type: 'button', className: 'btn btn-secondary btn-sm', id: 'ih-more' }, [icon('plus', 16), document.createTextNode('Add a line')]);
    var sum = el('p', { className: 'inv-sum', id: 'ih-sum', 'aria-live': 'polite' });
    var err = el('p', { className: 'field-msg bad', id: 'ih-err', role: 'alert', hidden: true });
    var conf = el('div', { id: 'ih-confirm', hidden: true });
    var save = el('button', { type: 'button', className: 'btn btn-primary', id: 'ih-save', text: 'Make invoice' });
    var form = el('form', { className: 'fin-form', id: 'ih-form', novalidate: true }, [
      el('div', { className: 'f' }, [el('label', { 'for': 'ih-date', text: 'Invoice date' }), date]),
      el('div', { className: 'f' }, [el('label', { 'for': 'ih-for', text: 'For' }), ref, el('span', { className: 'hint', text: 'Shown on the invoice.' })]),
      el('fieldset', { className: 'ticks inv-lines' }, [el('legend', {}, ['Lines ', el('span', { className: 'opt', text: '(up to ' + most + ')' }), A.infoTip ? A.infoTip('Lines', 'Enter lbs or a quantity and a price, or just an amount.') : null]), box, more]),
      el('div', { className: 'f' }, [el('label', { 'for': 'ih-notes' }, ['Notes ', el('span', { className: 'opt', text: '(optional, printed on the invoice)' })]), notes]),
      sum, err, conf,
      el('div', { className: 'fin-actions' }, [save]),
    ]);
    body.appendChild(form);
    var typed = function () { return rows.map(function (r) { return { description: r.description.value, qty: r.qty.value, unit: r.unit.value, price: r.price.value, amount: r.auto ? '' : r.amount.value }; }); };
    /** A line with lbs (or a quantity) or a price works out its own amount (shown, not typed); otherwise the amount is typed. */
    function show() {
      rows.forEach(function (r) {
        var calc = !!(r.qty.value.trim() || r.price.value.trim());
        if (calc) {
          var one = F.handInvoice([{ description: 'x', qty: r.qty.value, unit: r.unit.value, price: r.price.value }], set);
          r.amount.value = one.error ? '' : one.lines[0].amount;
          r.amount.readOnly = true; r.auto = true;
        } else if (r.auto) { r.amount.value = ''; r.amount.readOnly = false; r.auto = false; }
      });
      var w = F.handInvoice(typed(), set);
      sum.textContent = w.error ? '' : w.count + (w.count === 1 ? ' line' : ' lines') + ' · Total ' + usd(w.total);
    }
    more.addEventListener('click', function () { var r = addLine(); r.description.focus(); });
    for (var k = 0; k < 3; k++) addLine();
    show();
    if (A.fill) A.fill(body);
    date.focus();
    var showErr = function (t) { err.hidden = !t; err.textContent = t || ''; };
    form.addEventListener('submit', function (ev) { ev.preventDefault(); save.click(); });
    save.addEventListener('click', function () {
      showErr('');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { showErr('Choose the invoice date.'); date.focus(); return; }
      if (date.value > tomorrow) { showErr('The invoice date cannot be in the future.'); date.focus(); return; }
      var f = ref.value.replace(/\s+/g, ' ').trim(), nt = notes.value.replace(/\s+/g, ' ').trim();
      if (!f) { showErr('Enter what the invoice is for.'); ref.focus(); return; }
      if (F.formulaLike(f)) { showErr('What the invoice is for cannot start with = + - or @.'); ref.focus(); return; }
      if (F.formulaLike(nt)) { showErr('The notes cannot start with = + - or @.'); notes.focus(); return; }
      var w = F.handInvoice(typed(), set);
      if (w.error) { showErr(w.error); var at = rows[w.line] && rows[w.line][w.field]; if (at) at.focus(); return; }
      var no = set.next_no;
      var req = { action: 'invoice_manual', entry_id: entry, invoice_date: date.value, for_ref: f, lines: w.lines, notes: nt, from_total: F.plain(w.total), expect_no: no, from_bill_to: set.bill_to || '' };
      confirmBox(conf, 'Make invoice ' + no + ' for ' + usd(w.total) + '?', '', 'By hand, for ' + f + ', dated ' + day(date.value) + ', ' + w.count + (w.count === 1 ? ' line' : ' lines') + '. The number is not reused, even if the invoice is cancelled.', 'Make invoice', function (yes) {
        yes.disabled = true; yes.setAttribute('aria-busy', 'true');
        ask(req).then(function (r) {
          yes.disabled = false; yes.removeAttribute('aria-busy');
          if (r.ok && (r.status === 'saved' || r.status === 'duplicate')) {
            pnl.close();
            ui.toast(r.status === 'duplicate' ? 'Already made.' : 'Saved. ' + (r.message || ''));
            return read();
          }
          closeConf(conf);
          showErr(r.error || 'Not saved. Try again.');
          if (r.stale || r.suspended) { pnl.close(); ui.toast(r.error || 'The page was out of date.'); read(); } // the number or the Bill to changed: show what is true now, then ask again
        }).catch(function (e) {
          yes.disabled = false; yes.removeAttribute('aria-busy');
          closeConf(conf);
          void e; showErr('Not saved: no connection. Press Make invoice again; it is made once.');
        });
      });
    });
  }
  /** Mark as paid… or Cancel…: the side panel, with one question to confirm. */
  function askInvoiceDone(no, kind, from) {
    var x = findInvoice(no);
    if (!x) return;
    if (from && from.focus) from.focus();
    var paid = kind === 'paid', entry = uuid();
    var tomorrow = new Date(Date.parse(S.data.today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    var input = paid ? el('input', { type: 'date', id: 'ip-on', max: tomorrow, value: S.data.today, required: true }) : el('input', { type: 'text', id: 'ic-reason', maxlength: '200', autocomplete: 'off' });
    var note = paid ? el('input', { type: 'text', id: 'ip-note', maxlength: '200', autocomplete: 'off' }) : null;
    var err = el('p', { className: 'field-msg bad', id: paid ? 'ip-err' : 'ic-err', role: 'alert', hidden: true });
    var yes = el('button', { type: 'button', className: 'btn ' + (paid ? 'btn-primary' : 'btn-danger'), id: paid ? 'ip-yes' : 'ic-yes', text: paid ? 'Mark paid' : 'Cancel invoice' });
    var back = el('button', { type: 'button', className: 'btn btn-secondary', id: paid ? 'ip-back' : 'ic-keep', text: paid ? 'Back' : 'Keep it' });
    var box = el('div', { className: 'confirm' + (paid ? '' : ' bad'), role: 'group', 'aria-label': 'Confirm' }, [
      el('span', { className: 'confirm-title', text: (paid ? 'Mark ' + x.no + ' (' + usdT(x.total) + ') as paid?' : 'Cancel ' + x.no + ' (' + usdT(x.total) + ', ' + (byHand(x) ? 'by hand' + (x.for_ref ? ': ' + x.for_ref : '') : 'pallet ' + x.shipment_id) + ')?') }),
      el('span', { className: 'confirm-note', text: paid ? 'This is filled in once. A paid invoice cannot be cancelled here.' : 'It stays in the list, struck through, and its number is never used again.' + (byHand(x) ? '' : ' The pallet can then be invoiced again.') }),
      el('div', { className: 'f' }, [el('label', { 'for': input.id, text: paid ? 'Paid on' : 'Why' }), input]),
      paid ? el('div', { className: 'f' }, [el('label', { 'for': 'ip-note' }, ['Note ', el('span', { className: 'opt', text: '(optional)' })]), note]) : null,
      err, el('div', { className: 'confirm-actions' }, [back, yes]),
    ]);
    var fact = function (k, v) { var dd = el('dd', {}); if (v) dd.textContent = v; else none(dd); return el('div', {}, [el('dt', { text: k }), dd]); };
    var facts = el('dl', { className: 'facts' }, [fact('Invoice', x.no), fact('Date', day(x.date)), byHand(x) ? fact('For', forWords(x)) : fact('Pallet', x.shipment_id), fact('Total', usdT(x.total))]);
    var pnl = ui.panel({ title: (paid ? 'Mark as paid: ' : 'Cancel: ') + x.no, body: el('div', { className: 'fin-panel' }, [facts, box]) });
    input.focus();
    back.addEventListener('click', function () { pnl.close(); });
    var fail = function (t) { err.hidden = false; err.textContent = t; };
    yes.addEventListener('click', function () {
      err.hidden = true;
      var v = input.value.trim(), req;
      if (paid) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { fail('Choose the day it was paid.'); input.focus(); return; }
        if (v > tomorrow) { fail('The date is in the future. Use the day it was paid.'); input.focus(); return; }
        req = { action: 'invoice_paid', entry_id: entry, invoice_no: x.no, paid_on: v, note: note.value.trim() };
      } else {
        if (!v) { fail('Say why the invoice is cancelled.'); input.focus(); return; }
        req = { action: 'invoice_cancel', entry_id: entry, invoice_no: x.no, reason: v, confirm_exported: yes.dataset.sure === '1' || undefined };
      }
      yes.disabled = true; yes.setAttribute('aria-busy', 'true');
      ask(req).then(function (r) {
        yes.disabled = false; yes.removeAttribute('aria-busy');
        if (r.ok && (r.status === 'saved' || r.status === 'duplicate' || r.already)) { pnl.close(); ui.toast(r.status === 'duplicate' ? 'Already done.' : r.message || 'Saved.'); return read(); }
        if (r.needs_confirm && yes.dataset.sure !== '1') { yes.dataset.sure = '1'; fail(r.error); yes.textContent = 'Yes, cancel it here too'; yes.focus(); return; } // 2.14.0: in a QuickBooks Desktop file: nothing changed; ask once more, here
        fail(r.error || 'Not saved. Try again.');
        if (r.stale || r.suspended) read();
      }).catch(function (e) {
        yes.disabled = false; yes.removeAttribute('aria-busy');
        void e; fail('Not saved: no connection. Press ' + yes.textContent + ' again; it is done once.');
      });
    });
  }

  /* ---------- 2.21.0 (money plan 1a): All records: every money record, newest first; read only ---------- */
  /*
   * One row per bean purchase, payment, advance, local sale and invoice (CH_FIN.records over the read's `all`: every season).
   * No action of its own: a row opens the place that owns the record (a person's panel, the Local sales or Invoices tab).
   * Filters are whole-word tokens with no space; a person is an index (p0, p1…), never a name, since the filters are kept in
   * the page's address.
   */
  var recFilt = null, recSort = null, recList = [];
  function curLabel(fmt) { return fmt(0).replace(/\s*0\.00$/, ''); } // "EC$", "US$": from the formatters, never typed
  function recMoney(r) { return r.cents === null ? '' : r.currency === 'usd' ? F.usd(r.cents) : F.money(r.cents); }
  function recStatus(r) {
    var td = el('td', { className: 'rec-status', 'data-p': '2', 'data-v': r.status ? r.status + (r.paid_on || '') : '' });
    if (r.status === 'cancelled') td.appendChild(ui.pill('bad', 'Cancelled'));
    else if (r.status === 'paid') td.appendChild(ui.pill('ok', 'Paid' + (r.paid_on ? ' ' + day(r.paid_on) : '')));
    else if (r.status === 'open') td.appendChild(ui.pill('warn', 'Not paid'));
    else if (r.spot) td.appendChild(ui.pill('warn', 'Paid on the spot')); // 2.22.0: an open hint on a bean purchase (its status stays empty: the Status filter gains nothing)
    return td;
  }
  function fillSelect(sel, first, items, groups) {
    var was = sel.value, kids = [new Option(first, '')];
    if (groups) groups.forEach(function (g) { if (g.items.length) kids.push(el('optgroup', { label: g.label }, g.items.map(function (x) { return new Option(x[1], x[0]); }))); });
    else items.forEach(function (x) { kids.push(new Option(x[1], x[0])); });
    sel.replaceChildren.apply(sel, kids);
    sel.value = was; if (sel.value !== was) sel.value = '';
  }
  function drawRecords(p) {
    if (!$('view-records')) return;
    var list = recList = F.records(p), people = F.recordPeople(list), at = Object.create(null);
    people.forEach(function (n, i) { at[n] = 'p' + i; });
    var seasons = F.seasonsOf(p).map(function (x) { return x.season; });
    var years = [];
    list.forEach(function (r) { if (r.year && years.indexOf(r.year) < 0) years.push(r.year); });
    years.sort(function (a, b) { return a < b ? 1 : a > b ? -1 : 0; });
    fillSelect($('rec-person'), 'Everyone', people.map(function (n, i) { return ['p' + i, n]; }));
    fillSelect($('rec-period'), 'All dates', null, [{ label: 'Season', items: seasons.map(function (x) { return ['s' + encodeURIComponent(x), 'Season ' + x]; }) }, { label: 'Year', items: years.map(function (y) { return ['y' + y, y]; }) }]);
    fillSelect($('rec-currency'), 'All currencies', [['xcd', curLabel(F.money)], ['usd', curLabel(F.usd)]]);
    var old = p.__all_asked && !Array.isArray(p.all) && !!p.season; // asked, and an older script answered: the loaded season only
    $('rec-old').hidden = !old;
    if (old) $('rec-old-text').textContent = 'Showing season ' + p.season + ' only. Earlier seasons need an update. Ask Batchstory.';
    var body = $('rec-rows');
    body.replaceChildren.apply(body, list.map(function (r) { return recRow(r, at[r.person] || ''); }));
    $('rec-box').hidden = !list.length; $('rec-bar').hidden = !list.length; $('rec-none').hidden = !!list.length;
    if (!list.length) $('rec-none').replaceChildren(ui.empty('No money records', 'Bean purchases, payments, advances, local sales and invoices appear here.'));
    var table = $('rec-table');
    recSort = ui.sortable(table, { keep: true });
    if (!table.__sort) recSort.sort(0, 'descending'); // Date, newest first (the list's own order on one date stays)
    var noun = function (n) { $('rec-count').textContent = count(n, 'record', 'records'); };
    if (!recFilt) {
      recFilt = ui.filter(table, { search: $('rq'), q: 'rq', filters: ['rec-type', 'rec-person', 'rec-period', 'rec-status', 'rec-currency'].map($), noun: ['record', 'records'], onChange: noun });
      ui.paged(table, { key: 'rec-table', label: 'All records' });
    }
    recFilt.run();
  }
  function recRow(r, who) {
    var off = r.status === 'cancelled', type = F.recordType(r.type);
    var dt = el('td', { className: 'strike rec-date', 'data-v': r.date }); if (r.date) dt.textContent = day(r.date); else none(dt);
    var person = r.person ? el('td', { className: 'strike rec-person', text: r.person }) // on a phone, the type leads a row with no person
      : el('td', { className: 'strike rec-person', 'data-v': '' }, [none(el('span', { className: 'rec-dash' })), el('span', { className: 'rec-m', text: type })]);
    var open = el('button', { type: 'button', className: 'open rec-open', text: r.id, 'aria-label': 'Open ' + type + ' ' + r.id });
    var rest = r.details.slice(1).join(' · ');
    var line2 = [r.date ? day(r.date) : '', r.person ? type : ''].filter(Boolean).join(' · ');
    var det = el('td', { className: 'rec-details' }, [
      el('span', { className: 'strike' }, [el('span', { className: 'rec-m', text: line2 ? line2 + ' · ' : '' }), open, rest ? ' · ' + rest : '']),
      off ? el('span', { className: 'rec-cancel', text: 'Cancelled by ' + (r.cancelled_by || 'an admin') + ' on ' + day(r.cancelled_at) + ': ' + r.cancel_reason }) : null,
    ]);
    var amt = el('td', { className: 'n strike rec-amt', 'data-v': r.cents === null ? '' : String(r.cents), title: r.tip || null, text: recMoney(r) });
    if (r.cents === null) none(amt);
    var tr = el('tr', { className: 'is-link rec' + (off ? ' is-cancelled' : ''), 'data-id': r.id, 'data-type': r.type, 'data-person': who, 'data-status': r.status, 'data-currency': r.currency,
      'data-period': (r.year ? 'y' + r.year : '') + (r.season ? ' s' + encodeURIComponent(r.season) : '') }, [
      dt, el('td', { className: 'strike rec-type', text: type }), person, det, amt, recStatus(r), el('td', { className: 'go' }, [icon('chevron-right', 18)]),
    ]);
    open.addEventListener('click', function () { openRecord(r, open); });
    tr.addEventListener('click', function (ev) { if (!ev.target.closest('a, button, input, select')) openRecord(r, open); });
    return tr;
  }
  /** A row opens the owner of its record: a person's panel (in that record's season), or the Local sales or Invoices tab at that row. */
  function openRecord(r, from) {
    if (r.ref.payee !== undefined) return openRecordPayee({ name: r.ref.payee, season: r.ref.season, id: r.id, from: from });
    var row = null;
    if (r.ref.sale !== undefined) {
      if (r.year && r.year !== S.year) { S.year = r.year; drawSales(S.data); }
      showView('sales');
      row = $('sale-rows').querySelector('tr[data-id="' + cssEsc(r.ref.sale) + '"]');
    } else if (r.ref.invoice !== undefined) {
      showView('invoices');
      row = $('inv-rows').querySelector('tr[data-no="' + cssEsc(r.ref.invoice) + '"]');
    }
    if (row) { row.tabIndex = -1; row.classList.add('is-found'); row.scrollIntoView({ block: 'center' }); row.focus({ preventScroll: true }); row.addEventListener('blur', function () { row.classList.remove('is-found'); }, { once: true }); }
  }
  /**
   * The person's panel for that record's season, over All records. 1.38.0 (money plan C): the panel takes its season from the
   * payee, so a record of another season opens straight from the read's `all` and the page keeps its season. Only when the read
   * does not hold that season (an older script) is that season read first (the Payments tab then shows it too).
   */
  function openRecordPayee(go) {
    var from = go.from && document.contains(go.from) ? go.from : $('rec-rows').querySelector('tr[data-id="' + cssEsc(go.id) + '"] .rec-open');
    if (find(go.name, go.season)) { openPayee(go.name, from, false, go.season); return; }
    if (go.season !== S.season) { S.pending = go; S.season = go.season; read(); return; }
  }
  function cssEsc(t) { return window.CSS && CSS.escape ? CSS.escape(t) : String(t).replace(/["\\]/g, '\\$&'); }

  /** 2.21.0 (money plan 2): the farmer statement in a new tab. The name goes in the fragment, never the query string (D7). */
  function openStatement(season, name) {
    var url = 'statement.html#season=' + encodeURIComponent(season || '') + (name !== null && name !== undefined ? '&payee=' + encodeURIComponent(name) : '');
    window.open(url, '_blank', 'noopener');
  }

  /** 1.39.0 (NEXT-UX 3.7): one delivery's receipt to print, in a new tab (receipt.html; the ID in the fragment, like the statement). */
  function openReceipt(intakeId) { window.open('receipt.html#d=' + encodeURIComponent(intakeId), '_blank', 'noopener'); }

  $('sale-add').addEventListener('click', addSale);
  // 1.36.0 (FORMS-POLISH 4 and 5 #4): the page's ⋯: Record an advance… on Payments; Sale items… and Units… on Local sales (the
  // answers panel of Forms, lists.js through CH_LISTS). Only for someone who can record (a named signed-in admin).
  function openList(name, title) {
    var L = window.CH_LISTS;
    if (!L || !ui.panel) return;
    if (L.start) L.start(); // the lists are read once, the first time one is opened here
    var host = el('div', { className: 'qa-panel' });
    ui.panel({ title: title, body: host, onClose: function () { L.close(); read(); } }); // Add a sale offers the new answers at once
    L.open(name, host);
    var add = document.getElementById('lp-add'); if (add) add.focus();
  }
  function moreItems() {
    if (S.view === 'payees') return [canRecord() ? { label: 'Record an advance…', onSelect: function () { newAdvance(null); } } : null,
      (S.data.payees || []).some(function (x) { return x.name !== F.NO_PAYEE; }) ? { label: 'Print statements', onSelect: function () { openStatement(S.season, null); } } : null]; // 2.21.0
    if (S.view === 'sales' && window.CH_LISTS) return [{ label: 'Sale items…', onSelect: function () { openList('Sale item', 'Sale items'); } }, { label: 'Units…', onSelect: function () { openList('Sale unit', 'Units'); } }];
    return [];
  }
  ui.menu($('fin-more'), moreItems);
  $('inv-hand').addEventListener('click', function () { askHand($('inv-hand')); }); // 1.30.1
  $('sale-year').addEventListener('change', function () { S.year = $('sale-year').value; if (S.data) { drawSales(S.data); showView('sales'); } });

  $('season').addEventListener('change', function () { S.season = $('season').value; read(); });
  $('refresh').addEventListener('click', function () { read(); });
  // 1.38.0 (money plan C): finances.html?view=payees&season=5#payee=<name> opens that person's panel (Trace and the statement link here)
  S.deep = hashPayee();
  window.addEventListener('hashchange', function () {
    var nm = hashPayee();
    if (nm === null) return;
    if (!S.data) { S.deep = nm; return; }
    if (find(nm) && !(S.open && S.open.name === nm && S.open.season === S.season)) openPayee(nm);
  });
  read();
})();
