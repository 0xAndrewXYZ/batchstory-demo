/*
 * Scan a paper form (P4-B part 2), behind a switch. An admin takes or chooses a photo. 1.33.0: the page reads the code printed
 * on the paper (CH.paperCode: the company, the form, which questions were printed) from the original photo, on this device:
 * BarcodeDetector where the browser has it, else the bundled jsQR on a smaller copy, then on full-size corners. Recognised:
 * "✓ <Form> · Recognised from the code on the paper" and reading starts by itself (Cancel while it reads). Not recognised:
 * Take the photo again, Choose the form yourself (then the reader is also asked for the printed title, and a title that is not
 * the chosen form's refuses the read: nothing kept), or Type this form in instead (always there). Another company's paper, a
 * form switched off, two codes in one photo: said plainly, nothing read. The photo is made smaller here (CH_PHOTOS.shrink, 2000 px, at most 4 MB)
 * and sent with the form's questions, as schema.js has them for this company, to the script (action scan_read), which asks
 * the reading service and checks every suggestion with our own rules. The answer becomes a scan to review on this
 * device (localStorage "ch.scans": the suggestions only; the photo in its own database, CH_PHOTOS.scans). "Review"
 * opens the normal form in the field app (index.html#/form/<form>?__scan=<id>) in paper mode, filled in, with every unsure
 * answer left empty and marked Check this beside the photo; saving it is an ordinary entry, and the app comes back here (1.31.1).
 * 1.32.0: a successful read opens its review at once; the list is for the scans still waiting.
 * Nothing reaches the records here.
 *
 * Code.gs decides who may read (a named admin signed in with their own password) and whether scanning is on (read settings:
 * scan). Off: this page shows one line and nothing else. Every word from the reader goes on the page as text, never as markup.
 *
 * 1.41.0 (P4-B part 3): "From phones": paper photos workers sent from the field app (read paper_photos; named admins). Check
 * loads one into the upload card (read photo: a data: image), and it goes exactly as an upload: the code read here, the
 * reader asked, the review beside it. The scan remembers the phone entry (phone.entry), the review's entry carries it
 * (from_photo), and the script saves it once. Set aside… (⋯) asks for a reason (paper_set_aside). Scanning off: the card
 * still shows, and Check goes straight to typing it in beside the photo. A PDF (pdfpage.js) gives its first page as a picture.
 */
(function () {
  'use strict';
  var C = window.CH_CONFIG || {}, A = window.CH_ADMIN || {}, ui = A.ui, P = window.CH_PHOTOS, CH = window.CH;
  var $ = function (id) { return document.getElementById(id); };
  var el = ui.el;
  var PG = window.CH_PAGE, load = PG.load; // refactor 2.1: the shared page helpers (common.js)
  var uuid = PG.uuid.bind(null, 's-'); // the fallback ID starts s- on this page, as before

  var adm = load('ch.admin', null);
  if (!adm || !adm.url || !adm.key || !adm.session) { if (window.CH_SIGNIN) CH_SIGNIN.show(); return; } // a named admin's sign-in only (the server checks it too)
  var ask = PG.asker(adm, 'The Sheet sent back something unexpected.'); // refactor 2.1 (review L1): common.js

  /* ---------- the scans waiting on this device ---------- */
  var KEY = 'ch.scans', MAX_WAITING = 30, TYPES = ['text', 'textarea', 'number', 'choice', 'chips', 'yesno', 'date', 'time', 'ferment', 'ref', 'temps', 'buckets'];
  function mine() { return String(adm.id || ''); }
  function all() { var v = load(KEY, []); return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object' && typeof x.id === 'string'; }) : []; }
  function waiting() { return all().filter(function (x) { return String(x.by || '') === mine(); }); }
  function put(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; } }

  /* ---------- the form's questions, as printed (CH.paperFields), for the reader ---------- */
  var LISTS = {};
  function listOf(name) { return (LISTS[name] && LISTS[name].length ? LISTS[name] : CH.DEFAULT_LISTS[name]) || []; }
  /**
   * [{key, n, label, type, options (as printed), …}] and, per question, printed option → saved value (optionLabels).
   * printed: the questions as the paper printed them (CH.printedFields, from its code); else today's (CH.paperFields).
   */
  function questions(form, printed) {
    var out = [], back = {};
    (printed || CH.paperFields(form)).forEach(function (q) {
      var f = q.field;
      if (!q.n || TYPES.indexOf(f.type) < 0) return; // a list of deliveries is left for the admin to type
      var opts = f.type === 'yesno' ? ['Yes', 'No'] : f.type === 'choice' || f.type === 'chips' ? (f.options ? CH.optionsOf(f) : listOf(f.list)) : [];
      var map = {};
      var printed = opts.map(function (o) { var l = (f.optionLabels && f.optionLabels[o]) || o; map[l] = o; return l; });
      var x = { key: f.key, n: q.n, label: q.label || f.label, type: f.type, required: !!f.required && !f.showIf && !f.requiredIf }; // app 1.39.0 (review): the words printed on that paper (CH.printedFields: "Overall score" on a paper from before "Liking")
      if (printed.length) x.options = printed.slice(0, 80);
      if (f.unit) x.unit = f.unit;
      if (typeof f.min === 'number') x.min = f.min;
      if (typeof f.max === 'number') x.max = f.max;
      if (f.of) x.of = f.of;
      if (f.multiple) x.multiple = true;
      var note = CH.paperNote ? CH.paperNote(f) : f.paperNote; // 2.20.0: may follow a renamed answer
      if (note) x.note = note; // review L3: printed beside the label; never part of an answer
      if (f.type === 'text' && (f.pattern || /^next/.test(String(f.default || '')))) x.new_id = true; // review M1: a new ID (Ferment ID, Batch): always left for a person
      out.push(x);
      back[f.key] = map;
    });
    return { fields: out, back: back };
  }
  /** The script's answers, with each printed choice turned back into the value the form saves ("Move to next box" → Turn). */
  function tidy(answers, back) {
    return (Array.isArray(answers) ? answers : []).filter(function (a) { return a && typeof a.key === 'string'; }).map(function (a) {
      var m = back[a.key] || {}, v = a.value;
      var one = function (x) { return Object.prototype.hasOwnProperty.call(m, x) ? m[x] : x; };
      v = Array.isArray(v) ? v.map(function (x) { return one(String(x)); }) : v === null || v === undefined ? '' : one(String(v));
      return { key: a.key, value: v, read: String(a.read === undefined || a.read === null ? '' : a.read).slice(0, 300), unsure: a.unsure === true, why: typeof a.why === 'string' ? a.why.slice(0, 30) : '' };
    });
  }

  /** 1.32.0: the name read beside "Your name" at the top of the paper, as text: {value, confidence}, or null (an older script). */
  function writer(w) {
    if (!w || typeof w !== 'object') return null;
    var c = Number(w.confidence);
    return { value: String(w.value === undefined || w.value === null ? '' : w.value).replace(/\s+/g, ' ').trim().slice(0, 60), confidence: isFinite(c) ? Math.max(0, Math.min(1, c)) : 0 };
  }

  /* ---------- the code on the paper (1.33.0) ---------- */
  /** The photo as an image to read the code from, the right way up (the original: never the smaller copy that is sent). */
  function bitmapOf(file) {
    if (typeof window.createImageBitmap !== 'function') return Promise.reject(new Error('no bitmap'));
    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(file); });
  }
  /** Every QR code BarcodeDetector finds (the browser's own reader, on most Android phones), or null when there is none. */
  function viaDetector(bmp) {
    var BD = window.BarcodeDetector;
    if (typeof BD !== 'function') return Promise.resolve(null);
    return Promise.resolve(BD.getSupportedFormats ? BD.getSupportedFormats() : ['qr_code']).then(function (f) {
      if (f.indexOf('qr_code') < 0) return null;
      return new BD({ formats: ['qr_code'] }).detect(bmp).then(function (list) { return (list || []).map(function (c) { return String(c.rawValue || ''); }); });
    }).catch(function () { return null; });
  }
  var later = function () { return new Promise(function (r) { setTimeout(r, 0); }); }; // let the page draw between the slow steps
  /**
   * jsQR on one part of the photo, made at most `side` px: every code in it as {text, x, y} (its middle, in the photo's own
   * pixels). A code found is painted over and the part read again (at most three times), so a second code shows up too.
   */
  function jsqrIn(bmp, sx, sy, sw, sh, side) {
    var k = Math.min(1, side / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
    var out = [];
    for (var i = 0; i < 3; i++) {
      var r = null;
      try { var d = g.getImageData(0, 0, w, h); r = window.jsQR(d.data, w, h, { inversionAttempts: 'dontInvert' }); } catch (e) { r = null; } // review L6: a throw ends this pass only; what it found stays
      if (!r || !r.location) break;
      var L = r.location, pts = [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner];
      var cx = (pts[0].x + pts[2].x) / 2, cy = (pts[0].y + pts[2].y) / 2;
      out.push({ text: String(r.data || ''), x: sx + cx / k, y: sy + cy / k });
      g.fillStyle = '#fff'; g.beginPath();
      pts.forEach(function (p, j) { var x = cx + (p.x - cx) * 1.3, y = cy + (p.y - cy) * 1.3; if (j) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath(); g.fill();
    }
    c.width = c.height = 0;
    return out;
  }
  /**
   * The whole photo made smaller, then each quarter (a little over: two forms side by side, or a code too small in the whole);
   * only when still nothing, full-size corners (the code is printed top right; a photo can be upside down or sideways). The
   * same code seen twice in the same place counts once; two codes in two places are two (jsQR alone reads none of two).
   */
  function viaJsqr(bmp) {
    if (typeof window.jsQR !== 'function') return Promise.resolve([]);
    var W = bmp.width, H = bmp.height, m = Math.min(W, H), found = [];
    var part = function (x, y, w, h, side) { return function () { return jsqrIn(bmp, Math.round(x), Math.round(y), Math.round(w), Math.round(h), side); }; };
    var q = 0.55, always = [part(0, 0, W, H, 1400)], corners = [];
    [[0, 0], [1 - q, 0], [0, 1 - q], [1 - q, 1 - q]].forEach(function (at) { always.push(part(at[0] * W, at[1] * H, q * W, q * H, 1400)); });
    [0.45, 0.3].forEach(function (f) {
      var s = m * f;
      [[W - s, 0], [0, H - s], [0, 0], [W - s, H - s]].forEach(function (at) { corners.push(part(at[0], at[1], s, s, 1600)); });
    });
    var add = function (list) { list.forEach(function (c) { if (!found.some(function (f) { return f.text === c.text && Math.abs(f.x - c.x) < m * 0.08 && Math.abs(f.y - c.y) < m * 0.08; })) found.push(c); }); };
    function run(steps, i, stopAtOne) {
      if (i >= steps.length || (stopAtOne && found.length)) return Promise.resolve();
      var at = i++;
      return later().then(function () {
        try { add(steps[at]()); } catch (e) { /* review L6: this pass only (a canvas too big, the library failing): the others still run */ }
        return run(steps, i, stopAtOne);
      });
    }
    return run(always, 0, false).then(function () { return found.length ? null : run(corners, 0, true); })
      .then(function () { return found.map(function (f) { return f.text; }); });
  }
  /** Is this a paper form's code (ours, another company's or the demo's), not any other QR code? */
  function ours(t) { return CH.readPaperCode(t, CH.paperTag()).why !== 'not_paper'; }
  /** The texts of the QR codes on the photo ([] when none could be read). */
  function findCodes(file) {
    return bitmapOf(file).then(function (bmp) {
      return viaDetector(bmp).then(function (got) { return got && got.some(ours) ? got : viaJsqr(bmp); }) // review L3: only other codes (a bag label's), or none: jsQR too
        .then(function (got) { if (bmp.close) bmp.close(); return got; }, function () { if (bmp.close) bmp.close(); return []; });
    }).catch(function () { return []; });
  }
  /**
   * What the codes say: {state: 'recognised', form, printed, changed} or {state: 'none' | 'other' | 'off' | 'two', form?}.
   * Only our paper codes count (a bag label's code in the photo is ignored). Never a guess: anything unsure is 'none'.
   */
  function judge(codes) {
    var mine = codes.map(function (t) { return CH.readPaperCode(t, CH.paperTag()); }).filter(function (r) { return r.why !== 'not_paper'; });
    if (mine.length > 1) return { state: 'two' };
    var r = mine[0];
    if (!r) return { state: 'none' };
    if (r.why === 'other_company') return { state: 'other' };
    var form = r.ok && CH.formById(r.form);
    if (!form) return { state: 'none' };
    if (CH.formOn && !CH.formOn(form)) return { state: 'off', form: form };
    return { state: 'recognised', form: form, printed: CH.printedFields(form, r.mask, r.length), changed: !!r.stale || r.mask !== CH.paperMask(form) || !!(r.length && CH.PAPER_MOVED && CH.PAPER_MOVED[form.id] && CH.PAPER_MOVED[form.id][r.length]), stale: !!r.stale }; // app 1.39.0: printed before a question moved is "changed" too
  }

  /* ---------- the page ---------- */
  var S = { photo: null, file: null, busy: false, run: 0, found: null, version: '', phone: null, pages: 0, scanOn: true, phones: [] };
  function forms() { return CH.FORMS.filter(function (f) { return !f.noPaper && (!CH.formOn || CH.formOn(f)); }); } // 1.41.0: never Photo of a paper form
  function status(t) { $('scan-status').textContent = t || ''; }
  function when(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  /**
   * Review L4: "Type this form in instead" hands the form to the field app once, in this tab's sessionStorage, never in the
   * address (app.js paperHandover): a link someone shares cannot switch a draft into paper mode.
   */
  function typeIn(form) {
    if (S.phone && S.photo) { typeWith(form); return; } // 1.41.0: a phone's paper photo stays beside the form
    try { sessionStorage.setItem('ch.paper_open', JSON.stringify({ form: form.id, at: Date.now() })); } catch (e) { /* the form opens as usual: the switch is there */ }
    location.href = './#/form/' + encodeURIComponent(form.id);
  }
  function norm(t) { return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); }

  var WORDS = {
    none: ['Couldn\'t read the code on the paper.', 'Every printed form has a square code at the top right. Take the photo again with the whole form flat and in good light, or choose the form yourself.'],
    other: ['This paper is from another company. It can\'t be read here.', ''],
    two: ['Photograph one form at a time.', ''],
    update: ['Update needed.', 'Choosing the form yourself needs a newer version of scanning for this company. Ask Batchstory. Meanwhile take the photo again with the code in view, or type the form in.'],
    untitled: ['Couldn\'t read the title at the top of the paper, so it can\'t be checked. Take the photo again or choose again.', ''],
  };
  /**
   * The slot under the photo: what was found, and what can be done next. f: {state, form?, chosen?, title?, changed?}.
   * 1.33.1: no photo yet: "Or type it in" under the drop area, its own step, with "Choose a form to type in".
   */
  function show(f) {
    S.found = f;
    var slot = $('scan-found'), acts = $('scan-acts'), or = $('scan-or');
    slot.replaceChildren(); acts.replaceChildren();
    Array.prototype.slice.call(or.querySelectorAll('.btn')).forEach(function (b) { b.remove(); });
    closeChoose(false);
    slot.hidden = !f;
    or.hidden = !!(f || S.file || S.busy);
    if (!f) { if (or.hidden) acts.appendChild(typeBtn(null)); else or.insertBefore(typeBtn(null, true), $('scan-or-note')); return; }
    var line = el('div', { className: 'scan-found-t' });
    if (f.state === 'recognised') {
      slot.className = 'scan-found is-ok';
      line.appendChild(el('span', { className: 'scan-found-name' }, [el('b', { text: '\u2713 ' + f.form.title }), ' \u00b7']));
      line.appendChild(el('span', { className: 'meta', text: ' Recognised from the code on the paper' }));
      slot.appendChild(line);
      if (f.changed && S.scanOn) slot.appendChild(el('p', { className: 'meta scan-note', id: 'scan-changed', text: 'Printed before your questions changed. The reader follows the paper.' }));
    } else {
      slot.className = 'scan-found is-warn';
      var w = f.state === 'off' ? ['This is a ' + f.form.title + ' form, which is switched off in Settings.', '']
        : f.state === 'mismatch' ? ['This looks like a ' + f.title + ' form, not ' + f.chosen.title + '. Take the photo again or choose again.', '']
        : f.state === 'clash' ? ['This looks like a ' + f.title + ' form, but its code says ' + f.form.title + '. Take the photo again.', '']
        : f.state === 'cancelled' ? ['Cancelled. Nothing was saved.', ''] : WORDS[f.state];
      line.appendChild(el('b', { text: w[0] }));
      if (w[1]) line.appendChild(A.infoTip(w[0].replace(/\.$/, ''), w[1]));
      slot.appendChild(line);
    }
    if (S.pages > 1) slot.appendChild(el('p', { className: 'meta scan-note', id: 'scan-pages', text: 'Only the first page is read.' })); // 1.41.0: a PDF of several pages
    slot.setAttribute('data-state', f.state);
    if (!S.scanOn) { // 1.41.0: scanning is off, a phone's photo: typed in beside it (nothing is read)
      if (f.state === 'recognised') acts.appendChild(el('button', { type: 'button', className: 'btn btn-primary', id: 'scan-type', 'data-form': f.form.id, onclick: function () { typeWith(f.form); } }, [A.icon('pencil', 18), 'Type this form in']));
      else acts.appendChild(typeBtn(null));
      acts.appendChild(el('button', { type: 'button', className: 'btn btn-secondary', id: 'scan-close', text: 'Close', onclick: close }));
      return;
    }
    if (f.state === 'recognised' && S.busy) {
      acts.appendChild(el('button', { type: 'button', className: 'btn btn-secondary', id: 'scan-cancel', text: 'Cancel', onclick: cancel }));
    } else {
      var re = f.state === 'recognised' && f.again;
      if (re) acts.appendChild(el('button', { type: 'button', className: 'btn btn-primary', id: 'scan-retry', text: 'Read again', onclick: function () { status(''); read(re.form, re.o); } }));
      if (S.phone) acts.appendChild(el('button', { type: 'button', className: 'btn btn-secondary', id: 'scan-close', text: 'Close', onclick: close })); // 1.41.0: a phone's photo cannot be taken again here
      else acts.appendChild(el('button', { type: 'button', className: re ? 'btn btn-secondary' : 'btn btn-primary', id: 'scan-again', text: 'Take the photo again', onclick: again }));
      if (/^(none|mismatch|untitled)$/.test(f.state)) acts.appendChild(el('button', { type: 'button', className: 'btn btn-secondary', id: 'scan-choose-btn', 'aria-expanded': 'false', 'aria-controls': 'scan-choose', text: f.state === 'none' ? 'Choose the form yourself' : 'Choose again', onclick: function () { choose('read'); } }));
    }
    acts.appendChild(typeBtn(f.state === 'recognised' ? f.form : null)); // a form switched off, or another company's: choose which to type in
  }
  /**
   * "Type this form in instead": always there, a secondary button with a pencil (1.33.1: it looked like a caption). The
   * recognised form opens in the field app in paper mode; else it opens and closes the list of forms below. idle: no photo
   * yet, so "Choose a form to type in", described by the note under it.
   */
  function typeBtn(form, idle) {
    var pen = A.icon('pencil', 18); // decorative (aria-hidden)
    if (form) return el('button', { type: 'button', className: 'btn btn-secondary', id: 'scan-type', 'data-form': form.id, onclick: function () { typeIn(form); } }, [pen, 'Type this form in instead']);
    return el('button', { type: 'button', className: 'btn btn-secondary', id: 'scan-type', 'aria-expanded': 'false', 'aria-controls': 'scan-choose', 'aria-describedby': idle ? 'scan-or-note' : null,
      onclick: function () { choose('type'); } }, [pen, idle ? 'Choose a form to type in' : 'Type this form in instead']);
  }
  var OPENER = { type: 'scan-type', read: 'scan-choose-btn' };
  /** The list of forms closed; back: focus returns to the button that opened it (Cancel, Esc, a second press). */
  function closeChoose(back) {
    var box = $('scan-choose'), mode = box.getAttribute('data-mode');
    box.hidden = true;
    box.removeAttribute('data-mode');
    Object.keys(OPENER).forEach(function (m) { var b = $(OPENER[m]); if (b && b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', 'false'); });
    var o = back && mode && $(OPENER[mode]);
    if (o) o.focus();
  }
  /** The forms in schema order, under their area's name (Fermentation, Roasting, Making; Tasting for the one in every area). */
  function byArea(list) {
    var out = [], at = {};
    list.forEach(function (f) {
      var name = Array.isArray(f.area) ? (f.group || '') : ((CH.AREA_TITLES || {})[f.area] || '');
      if (!Object.prototype.hasOwnProperty.call(at, name)) { at[name] = { name: name, forms: [] }; out.push(at[name]); }
      at[name].forms.push(f);
    });
    return out;
  }
  /**
   * The company's switched-on forms, to read the photo as (mode 'read') or to type in (mode 'type'), grouped by area. The same
   * button again closes it; opening one mode closes the other.
   */
  function choose(mode) {
    var box = $('scan-choose');
    if (!box.hidden && box.getAttribute('data-mode') === mode) { closeChoose(true); return; }
    closeChoose(false);
    var kids = [el('div', { className: 'card-head' }, [
      el('h3', { className: 'scan-choose-h', id: 'scan-choose-h', text: mode === 'type' ? 'Which form are you typing in?' : 'Which form is it?' }),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', id: 'scan-choose-x', text: 'Cancel', onclick: function () { closeChoose(true); } }),
    ])];
    byArea(forms()).forEach(function (g) {
      if (g.name) kids.push(el('h4', { className: 'note scan-area-h', text: g.name }));
      kids.push(el('ul', { className: 'scan-forms' }, g.forms.map(function (f) {
        return el('li', {}, [el('button', { type: 'button', className: 'btn btn-secondary', text: f.title, 'data-form': f.id, onclick: function () { if (mode === 'type') typeIn(f); else readChosen(f); } })]);
      })));
    });
    box.replaceChildren.apply(box, kids);
    box.setAttribute('data-mode', mode);
    box.hidden = false;
    var b = $(OPENER[mode]);
    if (b) b.setAttribute('aria-expanded', 'true');
    var first = box.querySelector('.scan-forms button');
    if (first) first.focus();
  }
  function again() { show(null); status(''); $('scan-photo').value = ''; $('scan-photo').click(); }
  function cancel() { S.run++; S.busy = false; show({ state: 'cancelled' }); status(''); }
  function reset() {
    S.run++; S.busy = false; S.photo = null; S.file = null; S.phone = null; S.pages = 0;
    show(null); $('scan-thumb').hidden = true; $('scan-from').hidden = true; $('scan-phone-thumb').hidden = true;
    $('scan-new').hidden = !S.scanOn; // scanning off: the upload card shows only while a phone's photo is open
    $('scan-drop').parentNode.hidden = false;
  }
  /** 1.41.0: Close a phone's photo (nothing kept; it stays on the From phones list). */
  function close() { reset(); status(''); var b = $('phone-list').querySelector('.scan-check'); if (b) b.focus(); }

  function reviewHref(it) { return './#/form/' + encodeURIComponent(it.form) + '?__scan=' + encodeURIComponent(it.id); }
  function drawWaiting() {
    var list = $('scan-list'), items = waiting().slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    list.replaceChildren();
    $('scan-none').hidden = !!items.length;
    $('scan-wait-h').textContent = 'Review scan and save data' + (items.length ? ' \u00b7 ' + items.length : '');
    items.forEach(function (it) {
      var form = CH.formById(it.form), look = (it.answers || []).filter(function (a) { return a.unsure; }).length;
      var li = el('li', { className: 'scan-item', 'data-id': it.id });
      var confirmBox = el('div', { className: 'scan-confirm', hidden: true }, [
        el('span', { text: 'Discard this scan and its photo? Nothing from it has been saved.' }),
        el('button', { type: 'button', className: 'btn btn-danger', text: 'Discard', onclick: function () { drop(it.id); } }),
        el('button', { type: 'button', className: 'btn btn-secondary', text: 'Cancel', onclick: function () { confirmBox.hidden = true; } }),
      ]);
      li.appendChild(el('div', { className: 'scan-what' }, [
        el('b', { text: form ? form.title : it.title || it.form }),
        el('span', { className: 'meta', text: when(it.at) }),
        look ? ui.pill('warn', look + ' to check') : ui.pill('info', 'Ready'),
      ]));
      li.appendChild(el('div', { className: 'scan-acts' }, [
        el('a', { className: 'btn btn-primary', href: reviewHref(it), text: 'Review' }),
        el('button', { type: 'button', className: 'btn btn-secondary', text: 'Discard…', onclick: function () { confirmBox.hidden = false; } }),
      ]));
      li.appendChild(confirmBox);
      list.appendChild(li);
    });
  }
  /**
   * Review L1: entries saved on this device that have not reached the Sheet yet (the field app's own queue, CH.DB, never the
   * Sheet), so a reviewed scan still waiting is not mistaken for a lost one. The field app sends them when it is open.
   */
  function drawUnsent() {
    var box = $('scan-unsent');
    if (!box || !CH.DB || !CH.DB.waiting) return;
    CH.DB.waiting().then(function (rows) {
      var n = rows.length;
      box.hidden = !n;
      box.replaceChildren();
      if (!n) return;
      box.appendChild(document.createTextNode(n + (n === 1 ? ' entry' : ' entries') + ' waiting to send. '));
      box.appendChild(el('a', { href: './', text: 'Open the field app' }));
      box.appendChild(document.createTextNode(' to send ' + (n === 1 ? 'it.' : 'them.')));
    }).catch(function () { box.hidden = true; });
  }
  function drop(id) {
    put(all().filter(function (x) { return x.id !== id; }));
    if (P && P.scans) P.scans.drop(id).catch(function () {});
    drawWaiting();
    ui.toast('Scan discarded.');
  }

  /** A photo chosen, taken or dropped: made smaller for the reader and, at the same time, its code read from the original. */
  function pick(file, phone) {
    reset();
    if (!file) return;
    if (!phone && window.CH_PDFPAGE && CH_PDFPAGE.isPdf(file)) { pdf(file); return; } // 1.41.0: a scanner's PDF: its first page
    if (phone) showPhone(phone);
    pickImage(file);
  }
  /** 1.41.0: a PDF → its first page as a picture (pdfpage.js), then as a photo. Refused: said plainly, nothing kept. */
  var PDF_WORDS = { protected: 'This PDF is protected. Save the scan without a password, or as a JPEG, and upload that.', too_big: 'This PDF is too large to read.' };
  function pdf(file) {
    var run = S.run;
    S.busy = true; show(null);
    status('Opening the PDF…');
    CH_PDFPAGE.firstPage(file).then(function (r) {
      if (run !== S.run) return;
      S.busy = false;
      pickImage(r.blob);
      S.pages = r.pages;
    }, function (e) {
      if (run !== S.run) return;
      S.busy = false; show(null);
      status(PDF_WORDS[e && e.code] || 'This PDF can\'t be read. Save the scan as a JPEG and upload that.');
    });
  }
  function pickImage(file) {
    var run = S.run;
    S.file = file;
    show(null); // a photo: "Or type it in" gives way to the row under it
    status('Looking for the code on the paper…');
    var small = P.shrink(file, { side: 2000, maxBytes: 4000000 }).then(function (blob) {
      if (run !== S.run) return null;
      S.photo = blob;
      var thumb = S.phone ? $('scan-phone-thumb') : $('scan-thumb'); // 1.41.0: a phone's photo shows under its "From …'s phone" line
      return P.base64(blob).then(function (b) { if (run === S.run) { thumb.src = 'data:image/jpeg;base64,' + b; thumb.hidden = false; } return blob; });
    });
    Promise.all([small, findCodes(file)]).then(function (got) {
      if (run !== S.run) return;
      status('');
      var f = judge(got[1]);
      show(f);
      if (f.state === 'recognised' && S.scanOn) read(f.form, { printed: f.printed, check: f.stale }); // 1.33.0: no Read form press: reading starts by itself; review L1: a code whose check fails is not trusted alone: the printed title must match too
    }).catch(function () { if (run === S.run) { show(null); status('Could not open this photo. Try another.'); } }); // CH_PHOTOS.shrink fails only on a picture it cannot open
  }

  /** "Choose the form yourself": read as that form, with the title printed at the top checked against it. */
  function readChosen(form) {
    closeChoose(false);
    read(form, { check: true });
  }
  /** The title read at the top of the paper is the chosen form's, exactly (case and spacing aside) and surely? */
  function titleOk(t, form) { return !!t && Number(t.confidence) >= 0.8 && norm(t.value) !== '' && norm(t.value) === norm(form.title); }

  /**
   * Ask the script to read the photo as this form. o.printed: the questions as printed (from the code); o.check: the admin chose
   * the form, or (review L1) its code's check failed, so the printed title must be this form's, or the read is refused (nothing
   * kept). Review L2: the printed title is asked for in every mode; recognised from a sure code, only a title that is surely
   * another of the company's forms refuses the read.
   */
  function read(form, o) {
    o = o || {};
    if (!S.photo || S.busy) return;
    if (o.check && S.version && CH.versionCmp && CH.versionCmp(S.version, '2.17.0') < 0) { S.busy = false; status(''); show({ state: 'update' }); return; } // an older script reads no title
    if (waiting().length >= MAX_WAITING) { show(S.found); status(MAX_WAITING + ' scans are waiting for review. Review or discard some first.'); return; }
    var q = questions(form, o.printed);
    if (!q.fields.length) { show(S.found); status('This form cannot be read from a photo. Type it in instead.'); return; }
    var run = ++S.run;
    S.busy = true;
    var chosen = o.check && !(S.found && S.found.state === 'recognised');
    show(chosen ? null : S.found); // recognised: its row stays, with Cancel
    if (chosen) $('scan-acts').replaceChildren(el('button', { type: 'button', className: 'btn btn-secondary', id: 'scan-cancel', text: 'Cancel', onclick: cancel }));
    status(chosen ? 'Reading the form as ' + form.title + '… up to 30 seconds.' : 'Reading the form… up to 30 seconds.');
    if (S.found) delete S.found.again;
    var blob = S.photo, body = { action: 'scan_read', form: form.id, title: form.title, fields: q.fields }, answered = false;
    body.check_title = true; // review L2: the printed title is a cross-check in every mode (the same read: nothing extra)
    P.base64(blob).then(function (image) {
      body.image = image;
      return ask(body);
    }).then(function (p) {
      if (run !== S.run) return null; // cancelled: whatever came back is dropped
      answered = true;
      if (!p || !p.ok) { var no = new Error((p && p.error) || 'The Sheet refused the request.'); no.retry = !!(p && p.retry === true); throw no; }
      var t = p.printed_title;
      if (!o.check && t && typeof t === 'object' && Number(t.confidence) >= 0.8) {
        // review L2: recognised from its code, so an unsure or missing title never blocks; but a title that is surely another
        // of this company's forms means the code and the paper disagree: refused, nothing kept
        var other = CH.FORMS.filter(function (x) { return x.id !== form.id && norm(x.title) === norm(t.value); })[0];
        if (other) { S.busy = false; status(''); show({ state: 'clash', title: other.title, form: form }); return null; }
      }
      if (o.check) {
        if (!t || typeof t !== 'object') { S.busy = false; status(''); show({ state: 'update' }); return null; } // an older script: no title, no read
        if (!titleOk(t, form)) { // refused: the scan is not kept, nothing saved
          S.busy = false; status('');
          var said = String(t.value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
          show(said && norm(said) !== norm(form.title) ? { state: 'mismatch', title: said, chosen: form } : { state: 'untitled' });
          return null;
        }
      }
      var item = { id: uuid(), form: form.id, title: form.title, at: new Date().toISOString(), by: mine(), answers: tidy(p.answers, q.back) };
      if (S.phone) item.phone = phoneOf(S.phone); // 1.41.0: read from a phone's paper photo: saving takes it off the list
      var w = writer(p.writer);
      if (w) item.writer = w; // 1.32.0 (script 2.15.0): the name beside "Your name"; an older script sends none
      return P.scans.keep(item.id, blob).then(function () {
        if (!put(all().concat([item]))) { P.scans.drop(item.id).catch(function () {}); throw new Error('No room on this device for another scan. Review or discard some first.'); }
        return item;
      });
    }).then(function (item) {
      if (!item || run !== S.run) return;
      S.photo = null;
      $('scan-photo').value = ''; $('scan-thumb').hidden = true;
      status('Opening the review…');
      drawWaiting();
      location.href = reviewHref(item); // 1.32.0: straight to its review (the list below is for the others); S.busy stays on until the page goes
    }).catch(function (e) {
      if (run !== S.run) return;
      S.busy = false;
      // review L5: read automatically and it failed for a while only (busy, slow, not reached): "Read again" reads the same photo
      // once more (each press is one read, counted like any other)
      if (!chosen && S.found && (e && e.retry || !answered)) S.found.again = { form: form, o: o };
      show(chosen ? { state: 'none' } : S.found);
      status((e && e.message) || 'Could not read the form. Try again, or type it in.');
    });
  }

  /* ---------- 1.41.0: paper photos from phones ---------- */
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function phoneOf(ph) { return { entry: ph.entry_id, photo: ph.photo_id, by: String(ph.by || '').slice(0, 60), at: String(ph.received_at || '') }; }
  /** "From Ben Test's phone · 5 Dec, 14:05" above the found line. */
  function showPhone(ph) {
    S.phone = ph;
    $('scan-new').hidden = false;
    $('scan-drop').parentNode.hidden = true; // the drop area gives way to the phone's photo (shown below it as the thumb)
    var line = $('scan-from');
    line.textContent = 'From ' + (ph.by ? ph.by + '’s' : 'a') + ' phone' + (when(ph.received_at) ? ' · ' + when(ph.received_at) : '');
    line.hidden = false;
  }
  /**
   * Type a phone's paper photo in beside it: a scan with no answers (nothing read), kept on this device like any scan, so the
   * review opens with the photo and paper mode on; saving carries from_photo, as a read one does.
   */
  function typeWith(form) {
    if (!S.photo || !S.phone) return;
    if (waiting().length >= MAX_WAITING) { status(MAX_WAITING + ' scans are waiting for review. Review or discard some first.'); return; }
    var item = { id: uuid(), form: form.id, title: form.title, at: new Date().toISOString(), by: mine(), answers: [], phone: phoneOf(S.phone) };
    var blob = S.photo;
    S.busy = true;
    P.scans.keep(item.id, blob).then(function () {
      if (!put(all().concat([item]))) { P.scans.drop(item.id).catch(function () {}); throw new Error('No room on this device for another scan. Review or discard some first.'); }
      location.href = reviewHref(item);
    }).catch(function (e) { S.busy = false; status((e && e.message) || 'Could not open the form. Try again.'); });
  }
  /** Which phone entries are in review on this device (a scan of it waiting), or saved here and not yet sent. */
  function localState() {
    var inReview = {};
    waiting().forEach(function (x) { if (x.phone && x.phone.entry) inReview[x.phone.entry] = x; });
    // re-review L-c: an entry saved from it on this device that is waiting to send ("Saved, sending"), or that the server held
    // ("Needs a look": it is fixed on the Entries page, never checked again here)
    return (CH.DB && CH.DB.all ? CH.DB.all() : Promise.resolve([])).then(function (rows) {
      var sent = {}, held = {};
      rows.forEach(function (e) {
        if (!e || typeof e.from_photo !== 'string') return;
        if (e.status === 'waiting') sent[e.from_photo] = true;
        else if (e.status === 'review') held[e.from_photo] = true;
      });
      return { review: inReview, saving: sent, held: held };
    }, function () { return { review: inReview, saving: {}, held: {} }; });
  }
  function drawPhones() {
    var card = $('phone-card'), list = $('phone-list'), items = S.phones;
    var on = !!(CH.formOn && CH.formById('paper_photo') && CH.formOn(CH.formById('paper_photo')));
    card.hidden = !items.length && !on; // niche: out of sight until switched on or used
    $('phone-h').firstChild.textContent = 'From phones' + (items.length ? ' · ' + items.length + ' ' : ' ');
    list.replaceChildren();
    $('phone-none').hidden = !!items.length;
    if (!items.length) { $('phone-none').replaceChildren(ui.empty('No photos to check', 'Photos of paper forms from phones appear here.')); return; }
    localState().then(function (st) {
      list.replaceChildren();
      items.forEach(function (ph) {
        var li = el('li', { className: 'scan-item', 'data-entry': ph.entry_id });
        var form = ph.form && CH.formById(ph.form);
        li.appendChild(el('div', { className: 'scan-what' }, [
          el('b', { text: ph.missing ? 'Photo not received yet' : form ? form.title : (ph.form_title || 'Form not read') }), // review L4: an entry whose photo has not come (a day on; it may still be on the phone)
          el('span', { className: 'meta', text: [ph.by, when(ph.received_at)].filter(Boolean).join(' · ') }),
          st.saving[ph.entry_id] ? ui.pill('info', 'Saved, sending') : st.held[ph.entry_id] ? ui.pill('bad', 'Needs a look') : st.review[ph.entry_id] ? ui.pill('warn', 'In review') : null,
          ph.late ? el('span', { className: 'meta', text: 'Arrived after being set aside' }) : null, // re-review M-1
        ]));
        var acts = el('div', { className: 'scan-acts' });
        if (st.saving[ph.entry_id] || st.held[ph.entry_id]) { /* saved on this device (sending, or held: fixed on the Entries page) */ }
        else if (st.review[ph.entry_id]) acts.appendChild(el('a', { className: 'btn btn-secondary scan-check', href: reviewHref(st.review[ph.entry_id]), text: 'Review' }));
        else if (!ph.missing) acts.appendChild(el('button', { type: 'button', className: 'btn btn-secondary scan-check', text: 'Check', onclick: function () { check(ph, this); } }));
        var more = el('button', { type: 'button', className: 'btn btn-secondary btn-icon', 'aria-label': 'More for this photo' }, [A.icon('ellipsis', 18)]);
        var box = asideBox(ph, li);
        ui.menu(more, [{ label: 'Set aside…', onSelect: function () { box.open(); } }]);
        if (!st.saving[ph.entry_id]) acts.appendChild(more);
        li.appendChild(acts);
        li.appendChild(box.node);
        list.appendChild(li);
      });
    });
  }
  /** Check: the phone's photo into the upload card, then as an upload (the code read here; read, or typed in, beside it). */
  function check(ph, btn) {
    if (S.busy) return;
    if (btn) btn.disabled = true;
    reset();
    showPhone(ph);
    status('Opening the photo…');
    var run = S.run;
    $('scan-new').scrollIntoView({ block: 'start', behavior: 'smooth' });
    ask({ action: 'read', what: 'photo', photo_id: ph.photo_id }).then(function (p) {
      if (btn) btn.disabled = false;
      if (run !== S.run) return;
      if (!p || !p.ok || typeof p.data !== 'string' || p.mime !== 'image/jpeg') throw new Error((p && p.error) || 'That photo could not be opened.');
      var bin = atob(p.data), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      pick(new Blob([bytes], { type: 'image/jpeg' }), ph);
    }).catch(function (e) {
      if (btn) btn.disabled = false;
      if (run !== S.run) return;
      reset(); status(((e && e.message) || 'That photo could not be opened.') + ' Try again.');
    });
  }
  var REASONS = ['Photographed twice', 'Not a form', 'Can’t be read', 'Other'], NEVER = 'Photo never arrived';
  /** Set aside… in the row: the reason (chips; Other: a box), then Cancel or Set aside. The photo is kept; nothing is deleted. */
  function asideBox(ph, li) {
    var name = 'aside-' + ph.entry_id, other = el('input', { className: 'input', type: 'text', maxlength: '100', 'aria-label': 'Other reason', hidden: true });
    var err = el('p', { className: 'field-msg', role: 'alert', hidden: true });
    var chips = (ph.missing ? [NEVER] : REASONS).map(function (r, i) { // review L4: a photo that never came has one reason
      var inp = el('input', { type: 'radio', name: name, value: r, id: name + '-' + i, checked: ph.missing ? true : null });
      inp.addEventListener('change', function () { other.hidden = r !== 'Other'; err.hidden = true; if (r === 'Other') other.focus(); });
      return el('label', { className: 'chip-opt', 'for': name + '-' + i }, [inp, el('span', { text: r })]);
    });
    var go = el('button', { type: 'button', className: 'btn btn-primary', text: 'Set aside' });
    var node = el('div', { className: 'confirm scan-aside', hidden: true }, [
      el('p', { className: 'confirm-title', text: ph.missing ? 'Set aside this entry?' : 'Set aside this photo?' }),
      el('p', { text: ph.missing ? 'It leaves the list.' : 'It leaves the list. The photo is kept.' }),
      el('fieldset', { className: 'ticks' }, [el('legend', { className: 'sr-only', text: 'Reason' }), el('div', { className: 'chips' }, chips)]),
      other, err,
      el('div', { className: 'confirm-actions' }, [el('button', { type: 'button', className: 'btn btn-secondary', text: 'Cancel', onclick: function () { node.hidden = true; } }), go]),
    ]);
    var id = null;
    go.addEventListener('click', function () {
      var pickd = node.querySelector('input[type=radio]:checked'), why = pickd ? (pickd.value === 'Other' ? other.value.replace(/\s+/g, ' ').trim() : pickd.value) : '';
      if (!why) { err.textContent = pickd ? 'Enter the reason.' : 'Choose a reason.'; err.hidden = false; return; }
      id = id || uuid(); // kept for a retry: the same change is recorded once
      go.disabled = true; err.hidden = true;
      ask({ action: 'paper_set_aside', entry_id: id, of: ph.entry_id, reason: why }).then(function (r) {
        go.disabled = false;
        if (!r || !r.ok) throw new Error((r && r.error) || 'Not set aside. Try again.');
        S.phones = S.phones.filter(function (x) { return x.entry_id !== ph.entry_id; });
        if (S.phone && S.phone.entry_id === ph.entry_id) reset();
        drawPhones();
        ui.toast(ph.missing ? 'Set aside.' : 'Set aside. The photo is kept.');
      }).catch(function (e) { go.disabled = false; err.textContent = (e && e.message) || 'Not set aside: no connection. Press Set aside again; it is recorded once.'; err.hidden = false; });
    });
    return { node: node, open: function () { node.hidden = false; var c = node.querySelector('input[type=radio]'); if (c) c.focus(); } };
  }
  /** The From phones list (a script from 2.23.0; an older one has none: the card stays hidden). */
  function loadPhones() {
    if (S.version && CH.versionCmp && CH.versionCmp(S.version, '2.23.0') < 0) return Promise.resolve();
    return ask({ action: 'read', what: 'paper_photos' }).then(function (p) {
      S.phones = p && p.ok && Array.isArray(p.photos) ? p.photos.filter(function (x) { return x && UUID.test(String(x.entry_id)) && (x.missing === true ? !x.photo_id : UUID.test(String(x.photo_id))); }) : [];
      drawPhones();
    }, function () { S.phones = []; drawPhones(); });
  }

  /**
   * Review nit: scans of another admin sign-in on this browser (someone who signed out and never came back) are tidied away,
   * with their photos, 30 days after they were read. Your own scans stay until you save or throw them away.
   */
  function tidyOthers() {
    var cut = Date.now() - 30 * 864e5, keep = [], gone = [];
    all().forEach(function (x) { var t = Date.parse(x.at); if (String(x.by || '') !== mine() && (!(t > cut))) gone.push(x.id); else keep.push(x); });
    if (!gone.length) return;
    if (put(keep) && P && P.scans) gone.forEach(function (id) { P.scans.drop(id).catch(function () {}); });
  }
  function start() {
    tidyOthers();
    $('loading').replaceChildren(ui.skeleton('lines', 3));
    ask({ action: 'read', what: 'settings' }).then(function (p) {
      if (!p || !p.ok) throw new Error((p && p.error) || 'The Sheet refused the request.');
      if (p.company && C.setCompany) C.setCompany(p.company);
      S.version = typeof p.version === 'string' ? p.version : ''; // 1.33.0: "choose the form yourself" needs script 2.17.0 (the printed title)
      S.scanOn = p.scan === true;
      var paperOn = !!(CH.formById('paper_photo') && CH.formOn(CH.formById('paper_photo'))); // 1.41.0: paper photos from phones
      if (A.navScan) A.navScan(p.scan === true || paperOn);
      return ask({ action: 'read', what: 'lists' }).then(function (l) {
        LISTS = (l && l.ok && l.lists) || {};
        return loadPhones();
      }).then(function () {
        $('loading').replaceChildren();
        if (!S.scanOn) { // switched off: one line; 1.41.0: and the From phones card when there are photos (typed in beside them)
          $('scan-off').hidden = false;
          if (!S.phones.length) return;
          $('main').hidden = false; $('scan-new').hidden = true; $('scan-wait').hidden = true;
          $('phone-card').hidden = false;
          return;
        }
        $('main').hidden = false;
        if (!$('scan-tip').firstChild) $('scan-tip').replaceWith(A.infoTip('Upload scanned paper form', 'The form is recognised from the square code at its top right, and reading starts by itself. A PDF: its first page. The photo is sent to an outside reading service. Nothing is saved until you review it and press Save.'));
        if ($('phone-tip') && !$('phone-tip').firstChild) $('phone-tip').replaceWith(A.infoTip('From phones', 'Photos of paper forms that workers took with Photo of a paper form. Check opens one beside the form, as an upload. Set aside takes one off the list; the photo is kept.'));
        show(null); drawWaiting(); drawUnsent();
      });
    }).catch(function (e) {
      $('loading').replaceChildren();
      $('problem').hidden = false;
      $('problem-text').textContent = 'Could not open scanning (' + ((e && e.message) || e) + '). Check the connection and reload.';
    });
  }
  $('scan-photo').addEventListener('change', function () { pick(this.files && this.files[0]); });
  // 1.33.1: a touch screen takes the photo with the camera (capture="environment"); "or drop it here" is hidden by admin.css
  if (window.matchMedia && matchMedia('(hover: none)').matches) $('scan-drop-t').querySelector('b').textContent = 'Take a photo';
  document.addEventListener('keydown', function (ev) { // Esc closes the list of forms, from inside it or from its button
    var box = $('scan-choose');
    if (ev.key !== 'Escape' || box.hidden) return;
    var o = $(OPENER[box.getAttribute('data-mode')]);
    if (box.contains(document.activeElement) || (o && document.activeElement === o)) { ev.preventDefault(); closeChoose(true); }
  });
  (function () { // drop an image on the Upload area (a laptop); a phone taps it for the camera
    var zone = $('scan-drop'), over = function (on) { zone.classList.toggle('is-over', on); };
    zone.addEventListener('dragover', function (ev) { ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy'; over(true); });
    zone.addEventListener('dragleave', function (ev) { if (!zone.contains(ev.relatedTarget)) over(false); });
    zone.addEventListener('drop', function (ev) {
      ev.preventDefault(); over(false);
      var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (!f) return;
      if (!/^image\//.test(f.type) && !(window.CH_PDFPAGE && CH_PDFPAGE.isPdf(f))) { status('That file is not an image or a PDF.'); return; }
      $('scan-photo').value = ''; pick(f);
    });
    window.addEventListener('dragover', function (ev) { ev.preventDefault(); }); // a near miss never opens the image in the tab
    window.addEventListener('drop', function (ev) { if (!zone.contains(ev.target)) ev.preventDefault(); });
  })();
  (function () { // 1.31.1: a reviewed scan was just saved in the field app, which came back here (app.js backToScan)
    var said = '';
    try { said = sessionStorage.getItem('ch.scan_saved') || ''; sessionStorage.removeItem('ch.scan_saved'); } catch (e) { /* the toast only */ }
    if (said) ui.toast(said.slice(0, 120));
  })();
  window.addEventListener('storage', function (ev) { if (ev.key === KEY) drawWaiting(); }); // saved in the field app in another tab
  window.addEventListener('pageshow', function (ev) { if (S.busy && !S.photo) { reset(); status(''); } if (!$('main').hidden) { drawWaiting(); drawUnsent(); if (ev.persisted) loadPhones(); } }); // back from a review (1.32.0); 1.41.0: and the phones' list again
  start();
})();
