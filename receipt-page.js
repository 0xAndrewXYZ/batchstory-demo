/*
 * Delivery receipts to print (app 1.39.0, NEXT-UX 3.7, chunk H): receipt.html#d=I031 prints one delivery's receipt;
 * receipt.html#d=I031,I034 prints several, two to a Letter page. Opened from Finances: the payee panel's Timeline, a bean
 * purchase's ⋯ → Open receipt (was "Print receipt" until app 1.40.2). The farmer's statement (every delivery and payment of a season, and the balance) is
 * statement.html, not this page: one statement page, not two (decision in handbook/decisions.md, 4 Dec).
 *
 * On the paper: the company's name and logo (brand slots), "Delivery receipt", the receipt number, the farm, "Pay to" when
 * the payee is not the farm, the date, the wet lbs and buckets, the price per lb and the amount (only for a delivery with an
 * amount), the delivery ID, the ferment and who recorded it. Never printed: the delivery's note, payments, Payment IDs, the
 * balance, Paid on the spot.
 *
 * The receipt number is the one the phone shows (NEXT-UX 3.6): the first six characters of the entry ID ("Source entry"),
 * in capitals, a dash, and the delivery's place in that entry (its Intakes rows in Intake ID order): "7F3K2A-1". An admin types
 * the six characters into the Entries search to find the entry. A delivery with no Source entry (an old row) has no number.
 *
 * This page only asks. It reads "finances" by POST (all_seasons): the server answers only an admin or a person with "Can see
 * money"; anyone else gets the note and no numbers, and "data" is never read for them. The money figures (payee, price, amount)
 * are the same ones as the payee panel's. Then it reads "data" for the delivery's buckets, entry and "Recorded by" (the
 * server leaves money columns out of it for anyone without money). IDs are matched as exact text ("I2.10" is not "I2.1").
 * Everything goes on the page as text, never as markup. Light colours on paper whatever the theme (report.css).
 *
 * App 1.40.2: sending the receipt to the farmer from this page. One receipt: Share (with a share sheet) or Copy text, then
 * Print or save as PDF, and a ⋯ with Copy text and Email (no share sheet: Email, and Text message on a touch screen). Several
 * receipts: Print or save as PDF only. The words are the phone's own (receipt.js CH_RECEIPT.shareText, never a second
 * version), built from the row this page already has: the Sheet's recorded amount (never price × weight), this page's receipt
 * number, the time only if the row has one. They are built only after the server has answered the finances read, so someone
 * without money gets the note and no actions. Email and Text message open the person's own app with no address or number:
 * nothing is stored, logged or sent from here. Price and amount, on paper and in the words, only while the company's "Show
 * amounts on receipts" is on, as the data answer says it now (company.receipt_amounts; an older server sends none: off).
 */
(function (root) {
  'use strict';
  function text(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  /**
   * The phone's receipt number for an Intakes row: the entry's first six characters in capitals, "-", its place among that
   * entry's Intakes rows in Intake ID order (compare: CH_FIN.compareId, the order the script appended them), so sorting the tab
   * or moving rows by hand never changes a number. No Source entry (or a short one): no number ('').
   */
  function receiptNo(row, intakes, compare) {
    var entry = text(row['Source entry']);
    if (entry.length < 6) return '';
    var ids = intakes.filter(function (r) { return text(r['Source entry']) === entry; }).map(function (r) { return text(r['Intake ID']); });
    ids.sort(compare);
    return entry.slice(0, 6).toUpperCase() + '-' + (ids.indexOf(text(row['Intake ID'])) + 1);
  }
  root.CH_RECEIPT_NO = receiptNo;
  if (typeof module !== 'undefined' && module.exports) module.exports = { receiptNo: receiptNo }; // tests/receipt-number.test.js
})(typeof window !== 'undefined' ? window : this);

(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return; // in Node only the number above is loaded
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
  function day(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : String(iso || ''); }
  function text(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function company() { return (C.brand && C.brand.company) || C.company || ''; }
  var CUR = F.money(0).replace(/\s*0\.00$/, ''); // "EC$": from the formatter, never typed

  /* ---------- the address: #d=I031 or #d=I031,I034 (?d= also works) ---------- */
  function wanted() {
    var h = new URLSearchParams(location.hash.replace(/^#/, '')), q = new URLSearchParams(location.search);
    var list = (h.get('d') || q.get('d') || '').split(',').map(text).filter(Boolean), seen = Object.create(null);
    return list.filter(function (id) { if (seen[id]) return false; seen[id] = true; return true; }).slice(0, 40);
  }


  var paper = document.createElement('style');
  paper.textContent = '@page { size: Letter; margin: 0.5in 0.6in; }'; // two receipts to a page
  document.head.appendChild(paper);

  /* ---------- one receipt ---------- */
  function tile(label, value, note) {
    return el('div', { className: 'rpt-tile' }, [el('span', { className: 'rpt-tile-l', text: label }), el('span', { className: 'rpt-tile-v', text: value }), el('span', { className: 'rpt-tile-n', text: note || '' })]);
  }
  function fact(label, value) { return el('tr', {}, [el('th', { scope: 'row', text: label }), el('td', { text: value })]); }
  /**
   * app 1.40.2: the delivery as receipt.js describes one (CH_RECEIPT.of's fields), from this page's row, so the phone's own
   * words (shareText) and money rule (payment) apply. The amount is the Sheet's (the finances answer's due), the number is
   * this page's, the time only when the row has one.
   */
  function receiptOf(r) {
    var row = r.row, d = r.d;
    var farm = text(row['Farm']) || (d && d.farm) || '';
    var lbs = d && typeof d.lbs === 'number' ? d.lbs : typeof row['Wet lbs'] === 'number' ? row['Wet lbs'] : null;
    var buckets = typeof row['Buckets'] === 'number' && row['Buckets'] > 0 ? row['Buckets'] : null;
    var price = d && typeof d.price === 'number' ? d.price : typeof row['Price per lb (XCD)'] === 'number' ? row['Price per lb (XCD)'] : null;
    var time = text(row['Time']);
    return {
      entry_id: text(row['Source entry']), number: r.no, farm: farm, payee: r.payee && r.payee !== farm ? r.payee : '', paidTo: text(row['Paid to']),
      lbs: lbs, buckets: buckets, price: price, priceCents: price === null ? null : Math.round(price * 100),
      amountCents: d ? F.signedCents(d.due) : null,
      date: (text(row['Date added']) || (d && text(d.date)) || '').slice(0, 10), time: /^\d{1,2}:\d{2}$/.test(time) ? time : '',
      ferment: text(row['Ferment ID']), by: text(row['Recorded by']).split(' ')[0] || '',
    };
  }
  /** r: { id, row (Intakes, from "data"), d (the delivery from "finances", or null: no amount), payee, no }; amounts: the company's switch */
  function paperOf(r, amounts) {
    var row = r.row, d = r.d, R = window.CH_RECEIPT, rc = receiptOf(r);
    var farm = rc.farm, lbs = rc.lbs, buckets = rc.buckets;
    var pay = R.payment(rc, amounts); // the phone's rule: 'amounts', 'statement' ("Payment: On your statement") or 'none'
    var logo = el('img', { src: 'icons/cocoahead-64.png', alt: '', width: '40', height: '40', 'data-brand-logo': '' });
    var head = el('div', { className: 'rpt-head' }, [
      el('div', { className: 'rpt-brand' }, [logo, el('span', { className: 'rpt-company', 'data-brand': 'company', text: company() })]),
      el('div', { className: 'rpt-title' }, [el('h2', { text: 'Delivery receipt' }), r.no ? el('p', { className: 'rcpt-no', text: 'Receipt ' + r.no }) : null]),
    ]);
    var who = el('div', { className: 'stmt-who' }, [
      el('div', {}, [el('h3', { className: 'stmt-name', text: farm || r.payee || 'Delivery ' + r.id }),
        r.payee && r.payee !== farm ? el('p', { className: 'rcpt-pay', text: 'Pay to: ' + r.payee }) : null]),
      el('p', { className: 'stmt-meta', text: day(text(row['Date added']) || (d && d.date)) }),
    ]);
    var tiles = [tile('Wet beans', lbs === null ? '–' : F.lbsText(lbs) + ' lbs', buckets === null ? '' : count(buckets, 'bucket', 'buckets'))];
    if (pay === 'amounts') tiles.push(tile('Amount', F.money(rc.amountCents), F.money(rc.priceCents) + ' per lb'));
    var facts = [pay === 'statement' ? fact('Payment', 'On your statement') : null, fact('Delivery', r.id), text(row['Ferment ID']) ? fact('Ferment', text(row['Ferment ID'])) : null,
      text(row['Recorded by']) ? fact('Recorded by', text(row['Recorded by'])) : null].filter(Boolean);
    return el('section', { className: 'rpt-section inv-paper rcpt-paper', 'aria-label': 'Delivery receipt ' + r.id, 'data-id': r.id }, [
      head, who,
      el('div', { className: 'rpt-tiles rcpt-tiles' + (tiles.length === 1 ? ' one' : ' two') }, tiles),
      el('div', { className: 'table-wrap rpt-wrap' }, [el('table', { className: 'rpt-table rcpt-facts' }, [el('tbody', {}, facts)])]),
      el('div', { className: 'rpt-notes' }, [el('p', { text: 'Weights are wet pounds as delivered.' + (pay === 'amounts' ? ' Amounts are in ' + CUR + '.' : '') })]),
    ]);
  }

  /* ---------- the page ---------- */
  function problem(t) { $('loading').replaceChildren(); $('problem').hidden = false; $('problem-text').textContent = t; }
  function emptyState(title) {
    var back = el('a', { href: 'finances.html', text: 'Back to Finances' });
    $('rc-empty').replaceChildren(el('div', { className: 'tablebox' }, [ui.empty(title, '', back)]));
    $('rc-empty').hidden = false;
  }
  /* ---------- app 1.40.2: sending one receipt (the phone's words; nothing stored, logged or sent from here) ---------- */
  var ACTS = ['print', 'rc-share', 'rc-copy', 'rc-more'];
  function hideActions() { ACTS.forEach(function (id) { $(id).hidden = true; }); words = ''; moreItems = []; }
  var words = '', moreItems = [], moreMenu = null;
  /** Copies text: true when it worked (the phone's way: the clipboard, else a hidden box and the copy command). */
  function copyText(t) {
    var old = function () {
      var ta = el('textarea', { 'aria-hidden': 'true', className: 'sr-only', readonly: true }); ta.value = t; document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove(); return ok;
    };
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return old(); });
    return Promise.resolve(old());
  }
  function copy() { copyText(words).then(function (ok) { ui.toast(ok ? 'Copied.' : 'Could not copy. Use Email.'); }); }
  /** mailto: with no address; line breaks as %0D%0A (RFC 6068). */
  function mailHref(subject, body) {
    var enc = function (t) { return encodeURIComponent(t).replace(/%0A/g, '%0D%0A'); };
    return 'mailto:?subject=' + enc(subject) + '&body=' + enc(body);
  }
  function touchScreen() { return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0; }
  /** found: the receipts on the page; amounts: the company's "Show amounts on receipts". Several receipts: print only. */
  function actions(found, amounts) {
    hideActions();
    if (!found.length) return;
    var print = $('print');
    print.className = 'btn ' + (found.length > 1 ? 'btn-primary' : 'btn-secondary'); // one primary button in the view
    print.hidden = false;
    if (found.length > 1 || !window.CH_RECEIPT) return;
    var R = window.CH_RECEIPT, rc = receiptOf(found[0]);
    words = R.shareText(rc, { company: company(), amounts: amounts, money: R.money });
    var subject = [company() ? company() + ':' : '', 'delivery receipt', rc.number].filter(Boolean).join(' ');
    var canShare = typeof navigator.share === 'function';
    $(canShare ? 'rc-share' : 'rc-copy').hidden = false;
    var items = canShare ? [{ label: 'Copy text', onSelect: copy }, { label: 'Email', href: mailHref(subject, words) }]
      : [{ label: 'Email', href: mailHref(subject, words) }].concat(touchScreen() ? [{ label: 'Text message', href: 'sms:?body=' + encodeURIComponent(words) }] : []);
    moreItems = items;
    if (!moreMenu) moreMenu = ui.menu($('rc-more'), function () { return moreItems; });
    $('rc-more').hidden = false;
  }
  $('rc-share').addEventListener('click', function () {
    if (!words || typeof navigator.share !== 'function') return;
    try { navigator.share({ text: words }).catch(function () { /* cancelled, or the sheet failed: stay on the receipt */ }); } catch (err) { /* the same */ }
  });
  $('rc-copy').addEventListener('click', function () { if (words) copy(); });

  function draw(fin, data) {
    var ids = wanted(), byId = Object.create(null);
    // app 1.40.2: "Show amounts on receipts" as this answer says it now (an older server sends none: off; never assumed on)
    var amounts = !!(data.company && data.company.receipt_amounts === true);
    // every season's deliveries with an amount, by exact Intake ID, with their payee (the payee panel's figures)
    [{ payees: fin.payees || [] }].concat(Array.isArray(fin.all) ? fin.all : []).forEach(function (s) {
      (s.payees || []).forEach(function (p) { (p.deliveries || []).forEach(function (d) { if (d.intake_id && !byId[d.intake_id]) byId[d.intake_id] = { d: d, payee: p.name }; }); });
    });
    var intakes = (data.tabs && Array.isArray(data.tabs.Intakes)) ? data.tabs.Intakes : [];
    var rows = Object.create(null);
    intakes.forEach(function (r) { var k = text(r['Intake ID']); if (k && !rows[k]) rows[k] = r; });
    var found = ids.filter(function (id) { return rows[id]; }).map(function (id) {
      var f = byId[id] || null, row = rows[id];
      var payee = f ? (f.payee === F.NO_PAYEE ? '' : f.payee) : text(row['Paid to']);
      return { id: id, row: row, d: f ? f.d : null, payee: payee, no: window.CH_RECEIPT_NO(row, intakes, F.compareId) };
    });
    $('rc-empty').hidden = true; $('rc-empty').replaceChildren();
    var many = found.length > 1;
    $('rc-title').textContent = many ? 'Delivery receipts' : 'Delivery receipt';
    document.title = $('rc-title').textContent;
    $('rc-sub').hidden = !amounts;
    actions(found, amounts);
    if (!found.length) {
      $('sheet').replaceChildren();
      emptyState(ids.length === 1 ? 'No delivery ' + ids[0] : 'No deliveries to print');
      return;
    }
    $('sheet').replaceChildren.apply($('sheet'), found.map(function (r) { return paperOf(r, amounts); }));
    if (A.fill) A.fill($('sheet')); // the company's own name and logo
  }
  function read() {
    $('problem').hidden = true;
    $('loading').replaceChildren(ui.skeleton('lines', 6));
    ask({ action: 'read', what: 'finances', all_seasons: true }).then(function (fin) {
      if (!fin.ok) {
        $('loading').replaceChildren();
        if (fin.suspended) { problem(fin.error || 'The company is paused.'); return null; }
        $('no-money').hidden = false; // no numbers, no names: only the note
        return null;
      }
      if (A.navRole) A.navRole(true);
      return ask({ action: 'read', what: 'data' }).then(function (data) {
        $('loading').replaceChildren();
        if (!data.ok) { problem(data.error || 'Could not load the delivery. Reload the page.'); return; }
        draw(fin, data);
      });
    }).catch(function (err) { problem('Could not load the receipt (' + (err.message || err) + '). Check the internet connection and reload the page.'); });
  }
  window.addEventListener('hashchange', function () { $('sheet').replaceChildren(); $('rc-empty').hidden = true; $('rc-empty').replaceChildren(); hideActions(); read(); });
  $('print').addEventListener('click', function () { window.print(); });
  read();
})();
