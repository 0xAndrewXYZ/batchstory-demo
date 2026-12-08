/*
 * Settings page, "What you track" tab (2.3.0; admins who signed in). Batchstory's master menu (schema.js MENU) lists everything
 * that can be tracked: the areas of the work, the forms, and the optional questions on them, each on or off by default. Here a
 * company switches menu items on or off; questions the stock numbers, IDs or links between stages need are always asked.
 * Nothing is deleted: entries and tabs stay, and switching back on brings everything back. Every form can be previewed here,
 * also one whose area is off (read-only: a picture of the phone's form). The page sends the whole new state once
 * (company_forms, with the version it showed, so a change made meanwhile is never overwritten); the script checks it again,
 * records it in Raw log first and refuses it while the company is paused. Phones get it the next time they refresh.
 */
(function () {
  'use strict';
  var C = window.CH_CONFIG || {}, P = window.__settings, CH = window.CH;
  var $ = function (id) { return document.getElementById(id); };
  if (!P || !CH || !$('view-forms')) return;
  var el = window.CH_PAGE.el; // refactor 2.1: CH_PAGE.el (common.js), the same as this file's own was in every case (html: icons.js markup only)
  var AREAS = CH.AREAS;
  var S = { saved: null, draft: null, form: '', busy: false, paused: false, names: {} };

  /* ---------- the menu, with this page's (unsaved) choices ---------- */
  // Every menu item: {kind: 'area'|'form'|'field', key, form, dflt}. The state is the shape phones get: what is off, and the
  // items that start off but are on. An item it does not name is at its default.
  function items() {
    var out = AREAS.map(function (a) { return { kind: 'area', key: a, dflt: CH.AREA_DEFAULTS[a] || 'on' }; });
    CH.FORMS.forEach(function (f) {
      var sw = CH.MENU[f.id] && CH.MENU[f.id].switch;
      if (sw) out.push({ kind: 'form', key: f.id, dflt: sw.default === 'off' ? 'off' : 'on' });
      CH.switches(f).forEach(function (s) { out.push({ kind: 'field', form: f.id, key: s.key, dflt: s.default }); });
    });
    return out;
  }
  function lists(st, it) {
    if (it.kind === 'area') return [st.areas_off, st.areas_on];
    if (it.kind === 'form') return [st.forms_off, st.forms_on];
    return [st.hidden[it.form] || [], st.shown[it.form] || []];
  }
  function isOn(st, it) { var l = lists(st, it); return l[0].indexOf(it.key) >= 0 ? false : l[1].indexOf(it.key) >= 0 ? true : it.dflt !== 'off'; }
  function find(kind, key, form) { return items().filter(function (it) { return it.kind === kind && it.key === key && (!form || it.form === form); })[0]; }
  /** The state with every menu item on or off as on(it) says, in the menu's order. */
  function build(on) {
    var st = { areas_off: [], areas_on: [], forms_off: [], forms_on: [], hidden: {}, shown: {} };
    items().forEach(function (it) {
      var v = on(it);
      if (it.kind === 'field') { if (!v) (st.hidden[it.form] = st.hidden[it.form] || []).push(it.key); else if (it.dflt === 'off') (st.shown[it.form] = st.shown[it.form] || []).push(it.key); return; }
      var pre = it.kind === 'area' ? 'areas_' : 'forms_';
      if (!v) st[pre + 'off'].push(it.key); else if (it.dflt === 'off') st[pre + 'on'].push(it.key);
    });
    return st;
  }
  function tidy(st) { return build(function (it) { return isOn(st, it); }); }
  function setOn(it, v) { var d = S.draft; S.draft = build(function (x) { return x === it || (x.kind === it.kind && x.key === it.key && x.form === it.form) ? v : isOn(d, x); }); }
  function areaName(a) { return S.names[a] || CH.AREA_TITLES[a] || a; }
  function formsOf(a) { return CH.FORMS.filter(function (f) { return f.area === a; }); }
  /** 2.4.0: forms of several areas (Tasting note): on the phones while any of their areas is on. */
  function sharedForms() { return CH.FORMS.filter(function (f) { return Array.isArray(f.area); }); }
  function areaOn(a) { return isOn(S.draft, find('area', a)); }
  function formAreaOn(f) { return [].concat(f.area || []).some(areaOn); }
  function formOn(f) { var it = find('form', f.id); return formAreaOn(f) && (!it || isOn(S.draft, it)) && (!f.needsPhotos || !!C.photos); } // 1.41.0: Photo of a paper form needs photos on
  /** Asked on the phone with the choices on this page (not yet saved)? */
  // P4-A: the photo questions are listed only while the server says photos are switched on (company.photos); they stay in the
  // saved choices either way (items() still has them), so nothing about them is lost while they are not listed
  function listed(s) { return !!C.photos || !s.fields.some(function (f) { return f.type === 'photo'; }); }
  function shownSwitches(form) { return CH.switches(form).filter(listed); }
  function askedHere(form, f) { var m = f.__main || f; return f.tier !== 'optional' || isOn(S.draft, find('field', m.__path, form.id)); }

  /* ---------- drawing ---------- */
  function draw(data) {
    var forms = (data && data.company && data.company.forms) || C.forms || {};
    var was = S.saved, keep = was && S.draft && changes().length && String(forms.v || '') === was.v; // another card saved: unsaved switches here stay
    S.saved = tidy({ areas_off: forms.areas_off || [], areas_on: forms.areas_on || [], forms_off: forms.forms_off || [], forms_on: forms.forms_on || [], hidden: forms.hidden || {}, shown: forms.shown || {} });
    S.saved.v = String(forms.v || '');
    if (!keep) S.draft = tidy(S.saved);
    S.paused = !!(data && data.suspended);
    S.names = (data && data.settings && data.settings.areas) || C.areas || {};
    if (data && data.company && C.setForms) C.setForms(forms); // this computer's own pages (dashboard, labels) follow at once
    if (!S.form || !CH.formById(S.form)) S.form = CH.FORMS[0].id;
    fillPicker();
    redraw();
    fromAddress();
  }
  /** settings.html?list=Farm#track (an old Answer choices bookmark): that list opens once, when lists.js is there too. */
  function fromAddress() {
    var q = /[?&]list=([^&#]+)/.exec(location.search), want = '';
    try { want = q ? decodeURIComponent(q[1]) : ''; } catch (e) { want = ''; }
    if (!want || S.asked || !window.CH_LISTS || !S.saved || $('view-forms').hidden) return;
    S.asked = true;
    history.replaceState(null, '', location.pathname + '#track');
    openChoices(want, null);
  }
  function redraw() { drawAreas(); drawForm(); drawBar(); }

  /*
   * 1.36.0 (FORMS-POLISH 2): one row shape for areas and questions. A grid of three columns: the switch (or a lock) in a 36 px
   * slot, the name (with its tip or tag) and an optional second line, and what sits on the right (View forms, N answers,
   * Required). The switch's label covers the whole row (admin.css), so a click on the name switches too and a touch target
   * is the row's 44 px; the buttons and tips on it sit above.
   */
  function tip(about, text, end) { if (!window.CH_ADMIN || !CH_ADMIN.infoTip) return null; var t = CH_ADMIN.infoTip(about, text); if (end) t.classList.add('tip-end'); return t; }
  function switchSlot(id, on, disabled, onChange, desc) {
    var input = el('input', { type: 'checkbox', id: id, role: 'switch', 'aria-labelledby': id + '-n', 'aria-describedby': desc || null });
    input.checked = on; input.disabled = disabled;
    input.addEventListener('change', function () { onChange(input.checked); var again = $(id); if (again) again.focus(); });
    return el('label', { className: 'switch fx-switch', for: id }, [input, el('span', { className: 'switch-track fx-track', 'aria-hidden': 'true' })]);
  }
  function lockSlot() { return el('span', { className: 'fx-slot fx-lock', 'aria-hidden': 'true', html: window.CH_ICON ? CH_ICON('lock', 14) : '' }); }
  /**
   * o: { slot, id (the switch's), name, nameTip, tag, line (second line, a node or text), lineId, right: [nodes], cls, err }.
   * A question row's right side is one meta area, flush right: o.answers (N answers ›, fixed answers) then o.status (Required (i),
   * or the (i) of the answers, which then sits right after them).
   */
  function fxRow(o) {
    var name = el('span', { className: 'fx-name', id: o.id ? o.id + '-n' : null, text: o.name });
    var top = el('span', { className: 'fx-title' }, [name, o.nameTip || null, o.tag || null]);
    var line = o.line ? el('span', { className: 'fx-line', id: o.lineId || null }, [o.line]) : null;
    var right = (o.right || []).filter(Boolean);
    // 1.36.0 (Andrew, 4 Dec): one meta area flush right: the answers (with their own (i)), then Required (i), with no empty column
    var meta = o.q ? [o.answers, o.status].filter(Boolean) : right;
    var cols = meta.length ? el('span', { className: 'fx-right' + (o.q ? ' fx-meta' : '') }, meta) : null;
    return el('div', { className: 'fx-row' + (o.cls ? ' ' + o.cls : '') }, [
      o.slot || el('span', { className: 'fx-slot', 'aria-hidden': 'true' }),
      el('span', { className: 'fx-text' }, [top, line]),
      cols,
      o.err ? el('p', { className: 'err fx-row-err', role: 'alert', text: o.err }) : null,
    ]);
  }

  /* ---------- Work areas ---------- */
  function areaForms(a) {
    var fs = formsOf(a), on = fs.filter(formOn);
    if (!areaOn(a)) return 'Off · ' + fs.length + (fs.length === 1 ? ' form' : ' forms');
    var names = on.map(function (f) { return f.title; });
    return names.length <= 3 ? names.join(' · ') : names.slice(0, 2).join(' · ') + ' · +' + (names.length - 2);
  }
  function drawAreas() {
    var box = $('fx-areas');
    if (!S.areasTip && $('fx-areas-tip')) { S.areasTip = true; var t = tip('Work areas', 'Nothing is deleted. Turn an area back on and its forms and records return.'); if (t) $('fx-areas-tip').replaceWith(t); }
    box.replaceChildren.apply(box, AREAS.map(function (a) {
      var on = areaOn(a), it = find('area', a), id = 'fx-area-' + a;
      var view = el('button', { type: 'button', className: 'btn btn-ghost btn-sm fx-preview-btn', id: 'fx-preview-' + a, 'aria-label': 'View forms: ' + areaName(a), onclick: function () {
        S.form = formsOf(a)[0].id; $('fx-form').value = S.form; drawForm(); $('fx-preview').scrollTop = 0;
        var head = $('fx-forms-title');
        if (head && head.scrollIntoView) head.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } }, [el('span', { className: 'fx-view-t', text: 'View forms' }), el('span', { className: 'fx-view-i', 'aria-hidden': 'true', html: window.CH_ICON ? CH_ICON('chevron-right', 16) : '›' })]);
      return fxRow({ id: id, name: areaName(a), slot: switchSlot(id, on, S.paused, function (v) {
        if (!v && AREAS.filter(areaOn).length === 1) { S.areaErr = a; drawAreas(); return; } // 1.36.0: the last area stays on: it flips back, with the reason under it
        S.areaErr = ''; setOn(it, v); redraw();
      }, id + '-d'), line: areaForms(a), lineId: id + '-d', right: [view], cls: 'fx-area' + (on ? '' : ' is-off'), err: S.areaErr === a ? 'At least one work area must stay on.' : '' });
    }));
  }

  function fillPicker() {
    var sel = $('fx-form');
    var groups = AREAS.map(function (a) {
      return el('optgroup', { label: areaName(a) }, formsOf(a).map(function (f) { return el('option', { value: f.id, text: f.title }); }));
    });
    if (sharedForms().length) groups.push(el('optgroup', { label: 'Every area' }, sharedForms().map(function (f) { return el('option', { value: f.id, text: f.title }); })));
    sel.replaceChildren.apply(sel, groups);
    sel.value = S.form;
  }
  function pickerCounts() {
    Array.prototype.forEach.call($('fx-form').options, function (o) {
      var f = CH.formById(o.value), n = shownSwitches(f).filter(function (s) { return !isOn(S.draft, find('field', s.key, f.id)); }).length;
      o.textContent = f.title + (n ? ' (' + n + ' off)' : '') + (!formOn(f) ? ' · not on phones' : '');
    });
  }

  /* ---------- Questions ---------- */
  function offTag() { return el('span', { className: 'badge brand plain fx-tag', text: 'Off by default' }); }
  function drawForm() {
    var form = CH.formById(S.form);
    pickerCounts();
    var off = !formOn(form), fit = find('form', form.id);
    $('fx-area-off').hidden = !off;
    $('fx-area-off-text').textContent = !off ? '' : !formAreaOn(form)
      ? [].concat(form.area).map(areaName).join(', ') + ([].concat(form.area).length > 1 ? ' are' : ' is') + ' off, so phones do not show this form.'
      : form.needsPhotos && !C.photos ? 'Photos are not switched on for this company, so phones do not show this form. Ask Batchstory.' // 1.41.0
      : 'This form is off, so phones do not show it.';
    var list = $('fx-list');
    $('fx-list-legend').textContent = 'Questions on ' + form.title;
    var kids = [];
    if (fit) {
      var fid = 'fx-formsw-' + form.id;
      kids.push(el('div', { className: 'fx-box' }, [fxRow({ id: fid, name: 'Ask this form on the phones', slot: switchSlot(fid, isOn(S.draft, fit), S.paused, function (v) { setOn(fit, v); drawForm(); drawBar(); }),
        nameTip: form.switchHint ? tip('Ask this form on the phones', form.switchHint) : null, tag: fit.dflt === 'off' ? offTag() : null, cls: isOn(S.draft, fit) ? '' : 'is-off' })]));
    }
    // 1.35.0 (QA plan step 5): every question in the form's order: its switch, or a lock with the reason; and its answers.
    // 1.36.0: a question switched with another is an indented child row under it; a form with a repeat is grouped as
    // "Asked once" / "Asked for each <item>"
    var main = new Map(), goes = new Map();
    shownSwitches(form).forEach(function (s) { main.set(s.fields[0], s); s.fields.slice(1).forEach(function (f) { goes.set(f, s); }); });
    var pathOf = new Map();
    form.fields.forEach(function (f) { pathOf.set(f, f.key); if (f.type === 'repeat') (f.fields || []).forEach(function (g) { pathOf.set(g, f.key + '.' + g.key); }); });
    var childRow = function (f, parentOn) { // 1.36.0: drawn straight under the question it is switched with, wherever the form asks it
      if (f.type === 'photo' && !C.photos) return null;
      var A = answersOf(form, f, pathOf.get(f) || f.key);
      return fxRow({ name: f.label, q: true, answers: A.node, status: A.tip, cls: 'fx-child' + (parentOn ? '' : ' is-off') });
    };
    var rowOf = function (f, path) {
      if (f.type === 'photo' && !C.photos) return null; // P4-A: not on any phone while photos are switched off
      var sw = main.get(f), A = answersOf(form, f, path), ans = A.node, st = A.tip;
      if (sw) {
        var it = find('field', sw.key, form.id), on = isOn(S.draft, it), id = 'fx-q-' + form.id + '-' + sw.key.replace(/\./g, '-');
        return [fxRow({ id: id, name: sw.label, slot: switchSlot(id, on, S.paused, function (v) { setOn(it, v); drawForm(); drawBar(); }),
          nameTip: sw.effect ? tip(sw.label, sw.effect) : null, tag: sw.default === 'off' ? offTag() : null, q: true, answers: ans, status: st, cls: on ? '' : 'is-off' })] // 1.35.0: what switching it off changes, behind its (i)
          .concat(sw.fields.slice(1).map(function (c) { return childRow(c, on); }));
      }
      if (goes.get(f)) return null; // drawn under its question
      if (f.tier === 'optional') return null; // a switch not listed here (none today)
      if (ans && st) ans = el('span', { className: 'fx-ans-pair' }, [ans, st]); // (the answers' own (i) beside them: the status column holds Required's)
      return fxRow({ name: f.label, slot: lockSlot(), q: true, answers: ans, status: el('span', { className: 'fx-req' }, [el('span', { text: 'Required' }), tip(f.label, lockWhy(form, f, path), true)]), cls: 'is-locked' });
    };
    var hasRepeat = form.fields.some(function (f) { return f.type === 'repeat'; });
    var box = null;
    var group = function (heading, headTip) {
      if (heading) kids.push(el('h3', { className: 'fx-sub' }, [el('span', { text: heading }), headTip || null]));
      box = el('div', { className: 'fx-box' }); kids.push(box);
    };
    var after = ''; // 1.36.0 (release): the questions after a repeat are "Asked once, after the deliveries", never a second "Asked once"
    var plural = function (w) { return /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's'; };
    var add = function (r) { [].concat(r || []).forEach(function (n) { if (!n) return; if (!box) group(hasRepeat ? after || 'Asked once' : ''); box.appendChild(n); }); };
    form.fields.forEach(function (f) {
      if (f.type !== 'repeat') { add(rowOf(f, f.key)); return; }
      var item = (f.itemLabel || 'item').toLowerCase();
      group('Asked for each ' + item, tip('Asked for each ' + item, REPEAT_TIP[form.id + '.' + f.key] || 'These questions repeat for each ' + item + '.'));
      (f.fields || []).forEach(function (g) { add(rowOf(g, f.key + '.' + g.key)); });
      box = null; // what follows the repeat is asked once again: its own heading, in the form's (and the phone's) order
      after = 'Asked once, after the ' + plural(item);
    });
    kids = kids.filter(function (k) { return !(k.classList.contains('fx-box') && !k.children.length); });
    list.replaceChildren.apply(list, [list.querySelector('legend')].concat(kids));
    drawPreview(form);
    alignPhone();
  }
  /**
   * 1.36.0 (Andrew, 4 Dec): the phone's top level with the first bordered box of questions (under "Asked once", or a notice),
   * on a laptop; on a phone it simply follows the list. Measured, so it holds for every form; again when the list changes size.
   */
  function alignPhone() {
    var fig = document.querySelector('.fx-phone'), box = $('fx-list').querySelector('.fx-box');
    if (!fig) return;
    fig.style.marginTop = '';
    if (!box || !box.offsetParent || (window.matchMedia && window.matchMedia('(max-width: 760px)').matches)) return;
    var body = fig.parentNode, d = box.getBoundingClientRect().top - body.getBoundingClientRect().top; // from the grid's top, where the phone starts (never its sticky place)
    if (d > 0.5) fig.style.marginTop = Math.round(d) + 'px';
  }
  if (window.ResizeObserver) new ResizeObserver(function () { alignPhone(); }).observe($('fx-list')); // shown, a notice above it, the window narrowed
  var REPEAT_TIP = {
    'new_ferment.deliveries': 'A box can hold beans from several deliveries. These questions repeat for each one.',
    'roast.inputs': 'A roast can use beans from several ferments. These questions repeat for each one.',
    'pack.groups': 'One entry can record several packages. These questions repeat for each one.',
    'batch_start.inputs': 'A batch can use several packages. These questions repeat for each one.',
  };

  /**
   * Why a question cannot be switched off (QA plan: only an ID or link, the filing date, a weight, count or price that feeds
   * stock or money, or something the form branches on). A MENU line may say it in its own words (why); otherwise from the type.
   * 1.36.0: shown short, as the tip beside "Required".
   */
  function lockWhy(form, f, path) {
    var m = CH.MENU[form.id] || {}, own = m.why && m.why[path];
    if (own) return shortWhy(own);
    return lockKind(f) || 'The form changes with this answer.';
  }
  function shortWhy(t) {
    t = String(t).replace(/\s*\([^)]*\)/g, '').replace(/, and .*$/, '.').replace(/^stock: it /, 'stock: ').replace(/^it /, '');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  /** The reason from the question's type, or '' (then schema.js MENU why says it: tests/fields.test.js checks every one has one). */
  function lockKind(f) {
    if (f.readonly) return 'Filled in by the app.';
    if (f.type === 'ferment' || f.type === 'ref' || /(^|_)id$/.test(f.key) || f.pattern) return 'Links the stages.';
    if (f.type === 'date' || f.type === 'time') return 'Files the entry by date.';
    if (f.type === 'number' || f.type === 'buckets') return 'Stock, yield and money are worked out from it.';
    return '';
  }
  /**
   * The answers a question offers: {node: "N answers ›" for a list, or its fixed answers (read only, with a lock); tip: its (i)}.
   * Fixed answers (ANSWERS-AUDIT class c): the reason comes from lists.js (CH_LISTS.fixedWhy), so the words live in one place,
   * and the answers open read only in the side panel (CH_LISTS.openFixed) where lists.js has it.
   */
  function answersOf(form, f, path) {
    if (f.list) return choicesButton(f.list, f.label, f);
    if (f.options && f.options.length && f.type !== 'yesno') {
      var L = window.CH_LISTS, labels = f.optionLabels ? f.options.map(function (o, i) { return f.optionLabels[i] || f.optionLabels[o] || o; }) : f.options;
      var why = L && L.fixedWhy ? L.fixedWhy(form.id, f.key) : 'Fixed. The app works with these exact answers.';
      var kids = [el('span', { className: 'fx-fixed-lock', 'aria-hidden': 'true', html: window.CH_ICON ? CH_ICON('lock', 12) : '' }), el('span', { className: 'sr-only', text: 'Fixed answers: ' }), el('span', { text: labels.join(' · ') })];
      var node = L && L.openFixed ? el('button', { type: 'button', className: 'btn btn-ghost btn-sm fx-fixed-answers', 'aria-haspopup': 'dialog', onclick: function () { openFixedPanel(form, f, labels, why, node); } }, kids)
        : el('span', { className: 'fx-fixed-answers' }, kids);
      return { node: node, tip: tip('Fixed answers of ' + f.label, why, true) };
    }
    return { node: null, tip: null };
  }
  function openFixedPanel(form, f, labels, why, from) {
    if (!window.CH_ADMIN || !CH_ADMIN.ui) return;
    var host = el('div', { className: 'qa-panel' });
    if (from && from.focus) from.focus(); // the panel gives the keyboard back here
    CH_ADMIN.ui.panel({ title: f.label, body: host });
    CH_LISTS.openFixed({ answers: labels, used: 'Used on ' + form.title, why: why }, host);
  }
  function choicesButton(name, label, f) {
    var L = window.CH_LISTS, items = L ? L.lists()[name] : null, n = L && !L.pending() && items ? items.length : null, stuck = L ? L.stuck(name) : 0;
    var words = n === null ? 'Answers' : n === 0 ? 'No answers' : n + (n === 1 ? ' answer' : ' answers');
    var b = el('button', { type: 'button', className: 'btn btn-ghost btn-sm qa-choices-btn' + (n === 0 ? ' is-empty' : ''), 'data-list': name, 'aria-haspopup': 'dialog',
      'aria-label': label + ': ' + (n === null ? 'answers, not read yet' : words.toLowerCase()) + (stuck ? ', ' + stuck + ' not saved' : '') }, [
      document.createTextNode(words),
      stuck ? el('span', { className: 'lp-stuck', text: '!', title: stuck + (stuck === 1 ? ' change' : ' changes') + ' not saved' }) : null,
      el('span', { className: 'qa-chev', 'aria-hidden': 'true', html: window.CH_ICON ? CH_ICON('chevron-right', 16) : '›' }),
    ]);
    b.addEventListener('click', function () { openChoices(name, b); });
    return { node: b, tip: n === 0 && f && f.hideIfEmpty ? tip(label + ': no answers', 'Hidden in the field app until it has an answer.', true) : null };
  }
  /** "N answers" opens the list in the side panel (a full sheet on a phone): lists.js draws it and saves each change on its own. */
  function openChoices(name, from) {
    if (!window.CH_LISTS || !window.CH_ADMIN || !CH_ADMIN.ui) return;
    var host = el('div', { className: 'qa-panel' });
    if (from && from.focus) from.focus(); // the panel gives the keyboard back here
    S.openList = name;
    CH_ADMIN.ui.panel({ title: name, body: host, onClose: function () {
      S.openList = ''; CH_LISTS.close(); drawForm();
      var again = document.querySelector('.qa-choices-btn[data-list="' + name.replace(/["\\]/g, '') + '"]'); if (again) again.focus(); // the button was drawn again
    } });
    CH_LISTS.open(name, host); // once the panel is in the page (lists.js finds its parts by id)
    var add = document.getElementById('lp-add'); if (add) add.focus();
  }
  window.CH_QA = {
    listsChanged: function () { if (!S.saved || !$('view-forms') || $('view-forms').hidden) return; drawForm(); },
    problem: function (msg) { $('qa-problem').hidden = !msg; $('qa-problem-text').textContent = msg || ''; },
    open: openChoices,
    ready: function () { fromAddress(); },
  };

  /** A small picture of the phone's form with the questions it will ask. Read-only: looks only, no inputs, nothing saved. */
  function drawPreview(form) {
    var box = $('fx-preview');
    var shown = 0, offN = 0;
    function shape(f) {
      if (f.type === 'textarea') return el('span', { className: 'fx-in tall' });
      if (f.type === 'temps') return el('span', { className: 'fx-temps' }, [1, 2, 3, 4, 5].map(function () { return el('span', { className: 'fx-in sq' }); }));
      if (['choice', 'chips', 'yesno', 'ferment', 'ref'].indexOf(f.type) >= 0) {
        var opts = f.type === 'yesno' ? ['Yes', 'No'] : (f.options || []).slice(0, 3);
        return el('span', { className: 'fx-chips' }, (opts.length ? opts : ['', '', '']).map(function (o) { return el('span', { className: 'fx-chip', text: o }); }));
      }
      return el('span', { className: 'fx-in' + (f.unit ? ' has-unit' : '') }, f.unit ? [el('span', { className: 'fx-unit', text: f.unit })] : []);
    }
    function q(f) {
      if (f.type === 'photo' && !C.photos) return null; // P4-A: not on any phone while photos are switched off
      if (!askedHere(form, f)) { offN++; return null; }
      if (f.type === 'repeat') return el('div', { className: 'fx-group' }, [el('span', { className: 'fx-l', text: f.itemLabel + ' 1' })].concat(f.fields.map(q).filter(Boolean)));
      shown++;
      return el('div', { className: 'fx-pq' + (f.showIf ? ' sometimes' : '') }, [el('span', { className: 'fx-l', text: f.label + (f.required ? ' *' : '') }), shape(f)]);
    }
    var kids = form.fields.map(q).filter(Boolean);
    box.classList.toggle('is-off', !formOn(form));
    box.replaceChildren.apply(box, [el('div', { className: 'fx-ph' }, [el('b', { text: form.title }), el('span', { text: form.hint })])].concat(kids, [el('div', { className: 'fx-save', text: 'Save' })]));
    $('fx-phone-cap').textContent = (formOn(form) ? 'On the phone: ' : 'Preview (not on the phones): ') + shown + (shown === 1 ? ' question' : ' questions') + (offN ? ', ' + offN + ' switched off' : '');
  }

  /* ---------- saving ---------- */
  function changes() {
    var out = [];
    if (!S.saved || !S.draft) return out;
    AREAS.forEach(function (a) { var it = find('area', a); if (isOn(S.saved, it) !== isOn(S.draft, it)) out.push(areaName(a) + (isOn(S.draft, it) ? ' on' : ' off')); });
    CH.FORMS.forEach(function (f) {
      var fit = find('form', f.id);
      if (fit && isOn(S.saved, fit) !== isOn(S.draft, fit)) out.push(f.title + (isOn(S.draft, fit) ? ' on' : ' off'));
      var n = CH.switches(f).filter(function (s) { var it = find('field', s.key, f.id); return isOn(S.saved, it) !== isOn(S.draft, it); }).length;
      if (n) out.push(f.title + ': ' + n + (n === 1 ? ' question' : ' questions'));
    });
    return out;
  }
  function drawBar() {
    var c = changes();
    $('fx-bar').hidden = !c.length;
    $('fx-bar-text').textContent = c.length ? 'Unsaved: ' + c.join(' · ') + '.' : '';
    $('fx-save').disabled = S.busy || S.paused;
  }
  function say(text) { var e = $('fx-err'); e.textContent = text || ''; e.hidden = !text; }

  $('fx-form').addEventListener('change', function () { S.form = $('fx-form').value; drawForm(); $('fx-preview').scrollTop = 0; }); // another form starts at its top (a switch keeps the place)
  $('fx-undo').addEventListener('click', function () { S.draft = tidy(S.saved); S.areaErr = ''; say(''); redraw(); });
  $('fx-save').addEventListener('click', function () {
    if (S.busy || S.paused || !S.saved) return;
    var next = tidy(S.draft);
    if (!AREAS.some(areaOn)) { say('At least one work area must stay on.'); return; }
    say('');
    S.busy = true;
    var btn = $('fx-save'); btn.disabled = true; btn.textContent = 'Saving…';
    var sig = JSON.stringify(next) + '|' + S.saved.v;
    P.post({ action: 'company_forms', entry_id: P.attempt('forms', sig), forms: next, from_v: S.saved.v, read_after: 'settings' }).then(function (r) { // 1.24.3: the page's fresh read comes in this answer (script 2.7.4)
      S.busy = false; btn.textContent = 'Save';
      if (!(r.ok === true && (r.status === 'saved' || r.status === 'duplicate'))) { if (!r.retry) P.done('forms'); throw new Error(r.error || 'That did not go through. Try again.'); } // 1.24.3 review: duplicate = saved on an earlier try whose answer was lost
      P.done('forms');
      if (r.company && C.setCompany) C.setCompany(r.company); // this computer's pages follow at once
      if (r.company && r.company.forms) { S.saved = tidy(r.company.forms); S.saved.v = String(r.company.forms.v || ''); S.draft = tidy(S.saved); }
      redraw();
      P.toast('Saved. Phones update at their next refresh.');
      if (r.read_after && P.took) P.took(r.read_after); else P.reload(); // an older script: read again as before
    }).catch(function (e) { S.busy = false; btn.textContent = 'Save'; drawBar(); say(String(e.message || e)); });
  });

  window.CH_SETTINGS_FORMS = { draw: draw };
  if (P.data && P.data()) draw(P.data());
})();
