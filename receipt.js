/*
 * Batchstory delivery receipt on the phone (NEXT-UX item 3, chunk E; app 1.39.0). Pure: no DOM, no network, no storage. Used by
 * app.js (the receipt screen and its Share text) and tested in Node (tests/receipt.test.js).
 *
 * What it is: after a delivery is saved on this phone (New ferment, Add beans), the worker shows the farmer what was recorded
 * and can send the same facts to the farmer's own phone through the phone's share sheet. It records nothing and changes nothing.
 *
 * Rules (spec § 3, as amended by Andrew on 4 Dec 2026):
 *   - Everything comes from the entry's own answers, typed on this phone. Nothing is read from the server: no balance, no other
 *     delivery, no payment, no money figure from the records.
 *   - Price and amount show only when the company's "Show amounts on receipts" switch is on (CH_CONFIG.receiptAmounts). The
 *     worker typed them, so "Can see money" does not hide this delivery's own price from them (amended rule).
 *   - The amount is price × weight in whole cents, exactly as schema.js writes "Amount paid (XCD)" for the delivery.
 *   - No farmer phone number is ever asked for, kept or sent: the share sheet (or SMS with no number) lets the worker pick.
 *   - The receipt number is made on the phone: the entry ID's first six characters in capitals, a dash, the delivery's position
 *     (7F3K2A-1). It never changes, and the Entries page finds the entry by those six characters.
 *   - Paper forms typed in, and scans: no receipt (the farmer is not there).
 */
(function (root) {
  'use strict';
  var FORMS = ['new_ferment', 'add_beans'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function text(v) { return v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  /** A plain number typed on the phone ("240.5", "1,250", "7,5"), or null. */
  function num(v) {
    var t = text(v).replace(/^'/, '');
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, ''); else t = t.replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(t)) return null;
    var n = Number(t);
    return isFinite(n) ? n : null;
  }
  /** "240.5", "11", never "240.50000001". */
  function plainNum(n) { return String(Math.round(n * 100) / 100); }

  /** Is this entry a delivery that gets a receipt? Not a paper form typed in or scanned. */
  function isDelivery(e) { return !!e && FORMS.indexOf(e.form) >= 0 && !e.paper && !!e.data && typeof e.data === 'object'; }
  /**
   * The receipt number: 7F3K2A-1. Exactly the admin print page's rule (receipt-page.js receiptNo, NEXT-UX 3.6): the entry ID's
   * ("Source entry") first six characters in capitals, a dash, the delivery's 1-based place among that entry's Intakes rows
   * (the phone's deliveries, in order: schema.js appends one Intakes row per delivery). No entry ID of six characters: none.
   */
  function number(entryId, pos) { var e = text(entryId); return e.length < 6 ? '' : e.slice(0, 6).toUpperCase() + '-' + pos; }
  /** The deliveries of an entry, in order (New ferment: its list; Add beans: the one). */
  function deliveriesOf(e) {
    if (!isDelivery(e)) return [];
    if (e.form === 'add_beans') return [e.data];
    return (Array.isArray(e.data.deliveries) ? e.data.deliveries : []).filter(function (x) { return x && typeof x === 'object'; });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /** The time to print: the form's own (New ferment's load time), else the time it was saved when that was on the same day. */
  function timeOf(e) {
    var t = text(e.data.time);
    if (/^\d{1,2}:\d{2}$/.test(t)) return t;
    var c = new Date(e.created_at || '');
    if (isNaN(c.getTime())) return '';
    var day = c.getFullYear() + '-' + pad(c.getMonth() + 1) + '-' + pad(c.getDate());
    return day === text(e.data.date) ? pad(c.getHours()) + ':' + pad(c.getMinutes()) : '';
  }

  /**
   * One delivery's receipt, or null. pos: 1, 2, 3… (its place in the entry). Fields: number, pos, count (how many in the entry),
   * farm, payee ('' when none, or the same as the farm), lbs (number), buckets (number or null), price (number or null),
   * priceCents, amountCents (null without a price), date (ISO), time ('HH:MM' or ''), ferment, by (first name), status.
   */
  function of(e, pos) {
    var list = deliveriesOf(e), x = list[pos - 1];
    if (!x) return null;
    var farm = text(x.farm), payee = text(x.paid_to), lbs = num(x.lbs), price = num(x.price), b = num(x.buckets);
    return {
      entry_id: text(e.entry_id), number: number(e.entry_id, pos), pos: pos, count: list.length,
      farm: farm, payee: payee && payee !== farm ? payee : '', paidTo: payee, // paidTo: as typed (own beans: none)
      lbs: lbs, buckets: b !== null && b > 0 ? b : null,
      price: price, priceCents: price === null ? null : Math.round(price * 100),
      amountCents: price === null || lbs === null ? null : Math.round(lbs * price * 100),
      date: text(e.data.date), time: timeOf(e), ferment: text(e.data.ferment),
      by: text(e.recorded_by).split(' ')[0] || '', status: text(e.status),
    };
  }
  function all(e) { return deliveriesOf(e).map(function (x, i) { return of(e, i + 1); }); }

  /**
   * What the money part of a receipt shows. amounts: the company's "Show amounts on receipts" switch.
   *   'amounts'   Price and Amount rows (switch on, a price above 0 typed)
   *   'statement' "Payment: On your statement" (switch off, or no price typed)
   *   'none'      nothing: a price of 0 typed (nothing to pay), or own beans (no "Pay to" typed and no price; spec 3.12)
   */
  function payment(r, amounts) {
    if (!r) return 'none';
    if (r.price === 0) return 'none';
    if (r.price === null && !r.paidTo) return 'none'; // own beans: the raw "Pay to" (payee is blanked when it is the farm)
    return amounts && r.price !== null && r.amountCents !== null ? 'amounts' : 'statement';
  }

  /**
   * Whole cents as money: "EC$ 3.00", "EC$ 1,250.00". The SAME output as finance-model.js F.money (the one money formatter):
   * that file is a money page's script and is never kept on a phone (tests/shell.test.js), but the receipt must work with no
   * signal, so the formatter is repeated here and tests/receipt.test.js holds the two equal. Change both together.
   */
  function money(c) {
    if (c === null || c === undefined || !isFinite(c)) return '';
    var a = Math.abs(Math.round(c)), whole = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (c < 0 ? '-' : '') + 'EC$ ' + whole + '.' + ('0' + (a % 100)).slice(-2);
  }

  /** "Thu 12 Nov 2026" (screen), "12 Nov 2026" (short: the shared text). '' for a date that is not one. */
  function dayText(iso, short) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(iso));
    if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    var s = Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1];
    return short ? s : DAYS[d.getDay()] + ' ' + s;
  }
  function lbsText(r) { return r.lbs === null ? '' : plainNum(r.lbs) + ' lbs'; }
  function bucketsText(n) { return n === null ? '' : plainNum(n) + (n === 1 ? ' bucket' : ' buckets'); }

  /**
   * The text the Share button sends (spec § 3.4). o: { company, amounts, money (cents → "EC$ 3.00"; this file's money) }.
   * Plain words only: never a link, a key, an internal name, or anything from the server.
   */
  function shareText(r, o) {
    o = o || {};
    if (!r) return '';
    var fmt = typeof o.money === 'function' ? o.money : null, lines = [];
    lines.push((text(o.company) ? text(o.company) + ': ' : '') + 'delivery receipt');
    lines.push([r.farm, r.payee ? 'Pay to ' + r.payee : ''].filter(Boolean).join(' · '));
    lines.push([dayText(r.date, true), r.time].filter(Boolean).join(', '));
    if (r.lbs !== null) lines.push(lbsText(r) + ' wet beans' + (r.buckets !== null ? ' (' + bucketsText(r.buckets) + ')' : ''));
    var p = payment(r, !!o.amounts && !!fmt);
    if (p === 'amounts') lines.push(fmt(r.priceCents) + ' per lb = ' + fmt(r.amountCents));
    else if (p === 'statement') lines.push('Payment: on your statement');
    lines.push([r.number ? 'Receipt ' + r.number : '', r.ferment ? 'Ferment ' + r.ferment : ''].filter(Boolean).join(' · '));
    if (r.by) lines.push('Weighed by ' + r.by);
    return lines.filter(function (l) { return text(l) !== ''; }).join('\n');
  }

  var api = { FORMS: FORMS, isDelivery: isDelivery, number: number, deliveriesOf: deliveriesOf, of: of, all: all, payment: payment, money: money, dayText: dayText, lbsText: lbsText, bucketsText: bucketsText, shareText: shareText };
  root.CH_RECEIPT = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
