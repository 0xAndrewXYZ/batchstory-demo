/*
 * App 1.35.0 (QA plan step 5): the answer choices live on "Questions and answers" (settings.html#track). This file draws ONE
 * list inside that page's side panel (window.CH_LISTS.open), with the same queue as before; lists.html only sends an old
 * bookmark there (lists.html#list=Farm → settings.html?list=Farm#track). The two-pane page below is history.
 *
 * Pick lists page (admin link only): the choices phones offer, read from the Sheet's Lists tab.
 * Add a name or take one off. The sync script checks each change, records it in Raw log first and refuses anything from an
 * ordinary setup link. This page only asks. (The current season moved to the Company page in the redesign, slice 6.)
 *
 * Two panes (design plan, slice 6): every list on the left, grouped by the area whose forms offer it (worked out from
 * schema.js, so a new question's list lands in the right group by itself); the chosen list on the right. On a phone it is one
 * pane at a time: the lists, then one list, with "All lists" (or the phone's Back) to return. The chosen list is kept in the
 * address (#list=Farm), so a list can be bookmarked or sent.
 *
 * 1.30.1: a name added or taken off shows at once ("Saving…" / "Taking off…") and the changes go to the Sheet one after
 * another (pump), so one made while another is on its way is never dropped; a refusal stays on its row with the reason. A
 * read that set off before a change was saved never puts the older list back (S.changed, fetchLists).
 * Review fixes: only lists actually read are kept over a read (never the empty placeholder); a "duplicate" answer reads the
 * lists again; each kept change says who made it, and only that person's are sent by themselves (others: Send / Dismiss);
 * the kept queue is shared job by job between tabs and forgotten on sign-out; a send gets 60 s; a change not saved is marked
 * in the list of lists and its row never disappears.
 */
(function () {
  'use strict';
  // 1.35.0: the old address goes to Questions and answers, with the list it named
  if (document.getElementById('lists-moved')) {
    // 2.19.0 review L5: changes kept in this browser by a link that can no longer send them (the shared admin link): said, not lost silently
    var q0 = null, a0 = null;
    try { q0 = JSON.parse(localStorage.getItem('ch.lists.queue') || 'null'); a0 = JSON.parse(localStorage.getItem('ch.admin') || 'null'); } catch (e1) { q0 = null; }
    var n0 = q0 && Array.isArray(q0.jobs) ? q0.jobs.filter(function (j) { return j && j.entry_id; }).length : 0;
    if (n0 && !(a0 && a0.session)) {
      var moved = document.getElementById('lists-moved');
      var warn = document.createElement('p');
      warn.id = 'lists-unsent'; warn.className = 'notice warn'; warn.setAttribute('role', 'alert');
      warn.textContent = n0 + (n0 === 1 ? ' answer change' : ' answer changes') + ' made in this browser ' + (n0 === 1 ? 'was' : 'were') + ' not sent. Sign in and make ' + (n0 === 1 ? 'it' : 'them') + ' again.';
      moved.parentNode.insertBefore(warn, moved);
      return; // stays here, with the link to Questions and answers
    }
    var m0 = /^#list=(.+)$/.exec(location.hash || ''), want = '';
    try { want = m0 ? decodeURIComponent(m0[1]) : ''; } catch (e0) { want = ''; }
    location.replace('settings.html' + (want ? '?list=' + encodeURIComponent(want) : '') + '#track');
    return;
  }
  if (!document.getElementById('qa-lists')) return; // only on Questions and answers

  var P = window.CH_PAGE, load = P.load, save = P.save; // refactor 2.1: the shared page helpers (common.js)
  var settings = load('ch.admin', {}) || {};
  if (!settings.by) settings.by = (load('ch.settings', {}) || {}).person || '';

  var $ = function (id) { return document.getElementById(id); };
  var el = P.el; // refactor 2.1: CH_PAGE.el (common.js); this page's own set value as a property: the rename box does that itself now
  var icon = P.icon;
  var toastT;
  var TOAST = $('toast');
  /** 1.35.0: the message shows in the open side panel (a modal dialog covers the page), else on the page. */
  function toastEl() { if (!TOAST) return null; var d = document.querySelector('dialog.panel[open]'); var host = d || document.body; if (TOAST.parentNode !== host) host.appendChild(TOAST); return TOAST; }
  function toast(msg) { var t = toastEl(); t.replaceChildren(icon('circle-check', 18), document.createTextNode(msg)); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 4000); }
  var uuid = P.uuid;
  // Everything goes by POST to this site's server (config.js; the link's address only on a site not listed there),
  // so the key or sign-in never goes in a web address. An answer that cannot be read has Lists' own words.
  function address() { return CH_PAGE.address(settings.url); } // 1.43.1 (D7): the one rule, in common.js (also send())
  var R = P.requests(function () { return settings; }, 'The Sheet sent back something unexpected. Check the web app address in the admin link.');
  var readJson = R.readJson, ask = R.ask, get = R.get;

  // The lists people change most come first in their group; the rest follow in the Sheet's order.
  var FIRST = ['Farm', 'Station', 'Person', 'Box type', 'Ferment plan', 'Paid to', 'Drying location', 'Outside of beans', 'Inside of beans', 'Drying setup type', 'Roaster', 'Roast plan', 'Package type', 'Standard package lbs', 'Carrier', 'Flavour', 'Tasting sample', 'Target moisture'];
  var HELP = {
    'Farm': 'Farms beans come from.',
    'Station': 'Where the boxes are.',
    'Person': 'Names offered when a phone is first set up.',
    'Paid to': 'Who is paid for beans. Every phone sees these names (never the amounts).',
    'Box type': 'Kinds of fermenting box.',
    'Ferment plan': 'Turning schedules to compare, e.g. "Daily turns" or "Every other day". Optional on New ferment; hidden there while this list is empty.',
    'Roaster': 'Roasting machines, e.g. "Drum 1". Optional on the Roast form; hidden there while this list is empty.',
    'Roast plan': 'Roast profiles to compare, e.g. "Light" or "Dark". Optional on the Roast form; hidden there while this list is empty.',
    'Package type': 'What nibs are packed in. Starts with Vacuum bag and Box; the first one is filled in on the Pack form.',
    'Standard package lbs': 'The usual weight of one package, as a plain number of lbs, e.g. 5. Change it in Settings → Production defaults. It fills in the weight on the Pack form; each package can still be changed.',
    'Carrier': 'Who carries a shipment, e.g. "Courier". Optional on the Ship form.',
    'Flavour': 'Flavour words to tick on the Tasting note form (a phone can also type its own under Other).',
    'Tasting sample': 'What was tasted on the Tasting note form, e.g. Beans, Nibs, Liquor, Chocolate.',
    'Outside of beans': 'The steps the Drying check offers for the outside of the beans: Wet, Sticky, Dry. You may add a step. The answer marked "Counts as dry" stays (the dashboard counts the days until the outside is dry: under 2 is too fast, 4 or more too slow); you can rename it.',
    'Inside of beans': 'What the Drying check offers for the inside of a bean cut open: Wet, Slightly moist, Dry. You may add a step. The answer marked "Counts as dry" stays (the dashboard counts the days until the inside is dry); you can rename it.',
    'Roast check': 'The answers for Smell, Taste and Look on the Roast form. The answer marked "Counts as good" stays (any other answer is flagged on Roasting); you can rename it.',
    'Profile achieved': 'The answers for "Roast profile achieved?" on the Roast form. The answer marked "On target" stays (any other answer is flagged on Roasting, in its own words); you can rename it.',
    'Drying speed': 'How the drying is going, on the Drying check: Too fast, Good, Too slow. Nothing is worked out from these words (the dashboard\'s own speed flags come from the days counted).',
    'Drying setup type': 'What the beans dry in, e.g. Tent or Drawers. Asked on the Drying check only once "Setup" is switched on in Settings → What you track.',
    'Target moisture': 'The moisture the dried beans should reach, in percent. Two entries give the target band, e.g. 6 and 8 (the dashboard counts the days each ferment took to reach the higher one). One entry, e.g. 7, means 6 to 7.',
    'Sale item': 'What is sold locally, e.g. Nibs, Shells, Juice. Offered on Add a sale (Finances, Local sales: admins only); Other… types one in.',
    'Sale unit': 'The units local sales are counted in, e.g. lbs, bags, bottles, each. Offered on Add a sale (Finances, Local sales); Other… types one in.',
  };
  // Lists no form question names, but that belong to one area all the same (P1-C: the Drying check's two lists too, so they stay
  // under Fermentation whatever the forms say).
  var AREA_OF = { 'Target moisture': ['fermentation'], 'Outside of beans': ['fermentation'], 'Inside of beans': ['fermentation'], 'Drying speed': ['fermentation'], 'Drying setup type': ['fermentation'], 'Standard package lbs': ['roasting'], 'Label copies': ['roasting'], 'Person': ['fermentation', 'roasting', 'making'] };

  /** For each list: the areas and the forms (by title) whose questions offer it. From schema.js. */
  var USE = (function () {
    var out = {}, CH = window.CH;
    if (!CH || !CH.FORMS || !CH.eachField) return out;
    CH.FORMS.forEach(function (f) {
      var areas = [].concat(f.area || []).map(function (a) { return CH.areaKey ? CH.areaKey(a) || a : a; });
      CH.eachField(f, function (q) {
        if (!q.list) return;
        var u = out[q.list] || (out[q.list] = { areas: [], forms: [] });
        areas.forEach(function (a) { if (u.areas.indexOf(a) < 0) u.areas.push(a); });
        if (u.forms.indexOf(f.title) < 0) u.forms.push(f.title);
      });
    });
    return out;
  })();
  var AREAS = (window.CH && CH.AREAS) || ['fermentation', 'roasting', 'making'];
  function areasOf(name) { return (USE[name] && USE[name].areas.length ? USE[name].areas : AREA_OF[name]) || []; }
  function areaName(a) { var C = window.CH_CONFIG || {}; return (C.areas && C.areas[a]) || (window.CH && CH.AREA_TITLES && CH.AREA_TITLES[a]) || a; }
  function areaIsOn(a) { return !(window.CH && CH.areaOn) || CH.areaOn(a); }
  /** The group a list goes under: its one area, "Every area", "Several areas" or "Other lists". */
  function groupOf(name) {
    var a = areasOf(name);
    if (a.length === 1) return a[0];
    if (a.length >= AREAS.length) return 'every';
    return a.length ? 'several' : 'other';
  }
  function groupTitle(g) { return g === 'every' ? 'Every area' : g === 'several' ? 'Several areas' : g === 'other' ? 'Other lists' : areaName(g); }

  // 1.30.1: queue: the changes not saved yet, sent one after another (each with its own entry_id, kept for its retries);
  // tick / changed: a read that started before a change was saved never puts the older list back (see fetchLists).
  // real: the lists this page has actually read (or had back from a save): only those are kept over a read (M1).
  var S = { lists: {}, order: [], chosen: null, open: null, pushed: false, queue: [], sending: false, tick: 0, changed: {}, real: {}, seen: {}, reread: false, usage: {}, asking: {}, ren: null, archOpen: {} };

  function fetchLists() {
    if (!settings.url || !settings.key) return; // the page's own sign-in guard deals with it
    var A = window.CH_ADMIN, M = A && A.memo;
    var q = M && !S.loaded && M.get('lists', settings.key);
    if (q && q.data && q.data.lists) { show(q.data, q.data.at || q.at, true); Object.keys(S.lists).forEach(function (n) { S.real[n] = true; }); } // the last copy at once
    else if (!S.loaded) { // 2.7.1: no copy yet: the lists themselves are known from the forms (schema.js), so they show at once; only their names wait
      var known = {};
      Object.keys(USE).concat(Object.keys(AREA_OF)).forEach(function (n) { known[n] = []; });
      S.pending = true; show({ lists: known }, null, true);
    }
    var shownAt = q && q.data ? q.data.at || q.at : null, t0 = S.tick;
    get('lists').then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Could not read the Sheet.');
      // 1.30.1: a list changed here after this read set off (or with a change still waiting) keeps what this page knows: the
      // read is older than that change, so it must not put the old list back (the name would vanish until a reload)
      // M1: only a list this page actually read (never the empty placeholder shown before the first read)
      j.lists = j.lists || {};
      Object.keys(S.lists).forEach(function (n) {
        if (!S.real[n]) return;
        if ((S.changed[n] || 0) > t0) j.lists[n] = S.lists[n]; // a save answered after this read set off: the save's list is newer
        else if (queued(n)) { j.lists[n] = S.lists[n]; S.reread = true; } // a change still on its way: read again once the queue is quiet
      });
      Object.keys(j.lists).forEach(function (n) { S.real[n] = true; });
      if (M) M.put('lists', settings.key, j);
      S.pending = false; S.loaded = true;
      show(j, j.at || new Date().toISOString(), false);
      pump(); // a re-read asked for while the queue was busy
    }).catch(function (err) {
      void shownAt;
      problem('Could not load the lists (' + (err.message || err) + '). Check the internet connection and reload the page.');
    });
  }
  /** at: when what is shown was read; busy: a fresh read is still running (2.7.1: "Updated 5:48 PM · Updating…"). */
  function show(j, at, busy) {
    void at; void busy;
    $('lp-problem').hidden = true;
    S.lists = j.lists || {};
    var names = Object.keys(S.lists).filter(function (n) { return n !== 'Current season'; });
    S.order = FIRST.filter(function (n) { return names.indexOf(n) >= 0; }).concat(names.filter(function (n) { return FIRST.indexOf(n) < 0; }));
    drawSide();
    if (S.chosen) drawMain();
    if (S.chosen && S.focusAdd && !S.pending) { S.focusAdd = false; var b = $('lp-add'); if (b && document.activeElement && (document.activeElement === document.body || document.activeElement.closest('dialog.panel'))) b.focus(); } // opened before the read: the Add box gets the keyboard once it is usable
  }
  /** 1.35.0: a read that failed: said on the page (Questions and answers) and in an open panel. */
  function problem(msg) { $('lp-problem').hidden = false; $('lp-problem').textContent = msg; if (window.CH_QA && CH_QA.problem) CH_QA.problem(msg); }
  function paneErr(msg) { var e = $('lp-err'); e.textContent = msg || ''; e.hidden = !msg; }

  /* ---------- 1.35.0: one list, in Questions and answers' side panel ---------- */
  /** The host page (settings-forms.js) redraws its "Choices (n)" buttons and the red ! of a change not saved. */
  function drawSide() { if (window.CH_QA && CH_QA.listsChanged) CH_QA.listsChanged(); }
  function query() { return ''; }
  /** Moves the list's pane into host (the side panel's body) and draws list `name`. */
  function openList(name, host) {
    S.chosen = name; S.open = null; S.ren = null;
    $('lp-add').value = ''; paneErr('');
    var also = host.querySelector('.qa-also'); if (also) also.hidden = true; // 2.20.0: the panel's own "Used on …" line says it (settings-forms.js may still add this one)
    host.appendChild($('lp-main'));
    drawMain();
    S.focusAdd = !!S.pending;
    if (!S.loaded && !S.pending) fetchLists();
  }
  /** Puts the pane back in its hidden home when the panel closes. */
  function closeList() {
    S.chosen = null; S.open = null; S.ren = null;
    if (MAIN && $('qa-lists')) $('qa-lists').appendChild(MAIN); // the panel's dialog may already be gone from the page with it
    if (TOAST && TOAST.parentNode !== document.body) { TOAST.hidden = true; document.body.appendChild(TOAST); }
  }
  var MAIN = $('lp-main'); // kept: a closed panel takes the pane out of the page with it
  var started = false;
  /** The first read, when Questions and answers is shown (never on the Company view: one request per page open there). */
  // Questions and answers is a named sign-in's page
  function start() { if (started || !settings.session) return; started = true; fetchLists(); if (settings.url && settings.key) resumeQueue(); }

  /* ---------- the panel: one list (app 1.36.0, FORMS-POLISH § 3 and ANSWERS-AUDIT steps 2, 4 and 5) ---------- */
  /*
   * Header "Used on …"; "Answers · N" with each answer's count (a link to its entries), its badge and one ⋯ (Rename…, Move up,
   * Move down, Archive or Delete: never both); "In past entries only · N" (typed with Other…) with Add to list; a closed
   * "Archived · N" (taken off, still in past entries) with Restore. Archive and Delete are the same removal (list_remove);
   * Delete is offered only for an answer no entry uses. The parts the redesign needs are added to settings.html's #lp-main here.
   */
  var USED_ELSEWHERE = { 'Person': 'Used on paper forms and new phones', 'Target moisture': 'Used on Home and the ferment pages', 'Standard package lbs': 'Used on Pack', 'Sale item': 'Used in Local sales', 'Sale unit': 'Used in Local sales', 'Label copies': 'Used in Labels', 'Packages per pallet': 'Used on Ship' };
  function usedOn(name) { var u = USE[name]; return u && u.forms.length ? 'Used on ' + u.forms.join(' · ') : USED_ELSEWHERE[name] || ''; }
  var P = null;
  function parts() {
    if (P && P.main === $('lp-main')) return P;
    var main = $('lp-main');
    P = { main: main };
    P.used = el('p', { className: 'lp-used', id: 'lp-used' });
    main.insertBefore(P.used, main.firstChild.nextSibling);
    ['lp-help', 'lp-count', 'lp-add-hint'].forEach(function (id) { if ($(id)) { $(id).hidden = true; $(id).classList.add('lp-gone'); } }); // the long help moves to the (i); the count moves into the section label
    var by = main.querySelector('.lp-by');
    if (by) { main.insertBefore(by, P.used.nextSibling); var lab = by.querySelector('label'); if (lab) lab.textContent = 'Your name'; } // the shared admin link only: at the top, required
    P.addRow = main.querySelector('.lp-add');
    P.listH = el('h3', { className: 'lp-off-h', id: 'lp-list-h' });
    P.none = el('div', { className: 'lp-none', id: 'lp-none', hidden: true });
    main.insertBefore(P.listH, $('lp-names'));
    main.insertBefore(P.none, $('lp-names'));
    return P;
  }
  function drawMain() {
    var name = S.chosen, main = $('lp-main');
    main.hidden = !name;
    if (!name) { main.removeAttribute('data-list'); return; }
    var p = parts();
    main.setAttribute('data-list', name);
    $('lp-title').textContent = name;
    var help = HELP[name] || '';
    p.used.replaceChildren(document.createTextNode(usedOn(name)), help && window.CH_ADMIN && CH_ADMIN.infoTip ? CH_ADMIN.infoTip(name, help) : null);
    p.used.hidden = !usedOn(name) && !help;
    $('lp-add').disabled = !!S.pending; $('lp-add-btn').disabled = !!S.pending; // 2.7.1: nothing is added before the list itself is read
    $('lp-add').setAttribute('aria-label', 'Add to ' + name);
    $('lp-add').placeholder = 'Add an answer…';
    var by = main.querySelector('.lp-by');
    if (by) by.hidden = signedIn(); // FORMS-POLISH § 3: a signed-in admin's name is in the Change log already
    if (!S.usage[name]) fetchUsage(name);
    drawNames();
  }
  function listWords(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  void listWords;
  /*
   * 1.30.1: the changes not saved yet (S.queue). Each job: {action, list, value, entry_id, state, tries, error, again, who,
   * who_id, kind}. state: waiting (to send), sending, failed (refused or maybe lost: shown with the reason), held (made here by
   * someone else, or under another name: never sent by itself; Send / Dismiss). who / who_id: the person who made it (the
   * name, and the signed-in person's id; never a key). kind (2.20.0): 'archive' or 'delete' for a list_remove (the words only).
   */
  function jobsOf(name) { return S.queue.filter(function (x) { return x.list === name; }); }
  /** On its way: a read must not put the older list back over these. Failed and held ones do not count. */
  function active(x) { return x.state === 'waiting' || x.state === 'sending'; }
  function queued(name) { return jobsOf(name).some(active); }
  function me() { return { id: settings.session && settings.id ? String(settings.id) : '', name: String(settings.by || '').trim() }; }
  /** Was this job made by the person using this page now? A signed-in person by their id; the shared admin link by the typed name. */
  function isMine(x) { var m = me(); return x.who_id ? x.who_id === m.id : !m.id && !!x.who && x.who === m.name; }
  function again(x) { x.state = 'waiting'; x.error = ''; x.tries = 0; keepQueue(); paneErr(''); drawSide(); drawNames(); pump(); }
  function removeVerb(x) { return x.kind === 'delete' ? 'Delete' : 'Archive'; }
  /** A change's row: the name, what is happening to it, and what can be done (Try again / Send / Dismiss). */
  function jobRow(x) {
    var adding = x.action === 'list_add', moving = x.action === 'list_move', failed = x.state === 'failed', held = x.state === 'held';
    var verb = adding ? 'Add' : moving ? 'Move ' + x.dir : removeVerb(x);
    var words = held ? ' · ' + verb + ', made by ' + (x.who || 'someone else') + ', not sent'
      : failed ? (adding ? ' · Not added: ' : moving ? ' · Not moved: ' : x.kind === 'delete' ? ' · Not deleted: ' : ' · Not archived: ') + x.error
      : adding ? ' · Saving…' : moving ? ' · Moving ' + x.dir + '…' : x.kind === 'delete' ? ' · Deleting…' : ' · Archiving…';
    var cls = 'lp-row lp-job' + (failed ? ' is-failed' : held ? ' is-held' : ' is-pending') + (!adding && !moving && !failed && !held ? ' is-going' : '');
    return el('li', { className: cls, 'data-job': x.entry_id }, [
      el('span', { className: 'nm' }, [x.value, el('span', { className: 'lp-state', text: words })]),
      failed || held ? el('span', { className: 'lp-job-acts' }, [
        held ? el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'Send', 'aria-label': 'Send ' + x.value + ' as ' + (me().name || 'you'), onclick: function () {
          if (!me().name) { paneErr('Type your name under "Your name" first, so the change history says who made the change.'); $('by').focus(); return; }
          var m = me(); x.who = m.name; x.who_id = m.id; again(x);
        } }) : null,
        failed && x.again ? el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'Try again', 'aria-label': 'Try ' + x.value + ' again', onclick: function () { again(x); } }) : null,
        el('button', { type: 'button', className: 'btn btn-ghost btn-sm', text: 'Dismiss', 'aria-label': 'Dismiss ' + x.value, onclick: function () { drop(x); paneErr(''); drawSide(); drawNames(); $('lp-add').focus(); } }),
      ]) : null,
    ]);
  }
  function drawNames() {
    var name = S.chosen;
    if (!name) return;
    var p = parts(), items = S.lists[name] || [], jobs = jobsOf(name);
    var ul = $('lp-names');
    p.listH.textContent = S.pending ? 'Answers' : 'Answers · ' + items.length; p.listH.hidden = false;
    if (S.pending) { p.none.hidden = true; ul.hidden = false; ul.replaceChildren(el('li', { className: 'lp-empty muted pending', text: '…' })); drawOff(name); return; } // 2.7.1: not read yet
    // a removal sits on its name's row; a removal whose name is no longer listed, and every add, go below (never hidden)
    var onRow = {}, extra = [];
    jobs.forEach(function (x) { if ((x.action === 'list_remove' || x.action === 'list_move') && items.indexOf(x.value) >= 0 && !onRow[x.value]) onRow[x.value] = x; else extra.push(x); });
    var empty = !items.length && !extra.length;
    p.none.hidden = !empty; ul.hidden = empty; p.listH.hidden = empty;
    if (empty) {
      p.none.replaceChildren(window.CH_ADMIN && CH_ADMIN.ui && CH_ADMIN.ui.empty ? CH_ADMIN.ui.empty('No answers yet', 'Hidden in the field app until it has an answer.') : el('p', { className: 'lp-empty', text: 'No answers yet' }));
      ul.replaceChildren(); drawOff(name); return;
    }
    ul.replaceChildren.apply(ul, items.map(function (v) {
      if (onRow[v]) return jobRow(onRow[v]); // 1.30.1: being archived: shown so at once, until the Sheet says so (or says why not)
      var open = S.open && S.open.list === name && S.open.value === v ? S.open : null;
      var renaming = S.ren && S.ren.list === name && S.ren.value === v && !S.ren.off, meaning = meaningOf(name, v);
      return el('li', { className: 'lp-row' + (open ? ' open' : '') + (renaming ? ' renaming' : ''), 'data-v': v }, [
        el('span', { className: 'lp-nm' }, [el('span', { className: 'nm', text: v }), meaning ? meaningBadge(meaning) : null]),
        useWords(name, v) || el('span', { className: 'lp-use' }),
        el('span', { className: 'lp-acts' }, [moreButton(name, v, items, meaning)]),
        renaming ? renameBox(name, v) : null,
        open ? confirmBox(name, v, open.kind) : null,
      ]);
    }).concat(extra.map(jobRow)));
    drawOff(name);
  }
  /** Archive (an answer with entries) or Delete (none): confirmed in the row. */
  function confirmBox(name, v, kind) {
    var del = kind === 'delete';
    return el('div', { className: 'confirm' + (del ? ' bad' : '') }, [
      el('span', { className: 'confirm-title', text: (del ? 'Delete "' : 'Archive "') + v + '"?' }),
      el('span', { className: 'confirm-note', text: del ? 'No entry uses it. Phones stop offering it.' : 'Phones stop offering it. Past entries keep it.' }),
      el('div', { className: 'confirm-actions' }, [
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'Cancel', onclick: function () { S.open = null; drawNames(); var b = moreBtn(v); if (b) b.focus(); } }),
        el('button', { type: 'button', className: 'btn btn-sm ' + (del ? 'btn-danger' : 'btn-primary'), id: 'lp-confirm-go', text: del ? 'Delete' : 'Archive', onclick: function () { if (change({ action: 'list_remove', list: name, value: v, kind: del ? 'delete' : 'archive' })) { var h = $('lp-list-h'); if (h) { h.tabIndex = -1; h.focus(); } } } }),
      ]),
    ]);
  }
  /* ---------- 2.18.0 (QA plan steps 3 and 4): usage, move up and down, rename everywhere ---------- */
  /** read list_usage: per answer, how many entries use it; answers in use that are not on the list. Never blocks the page. */
  function fetchUsage(name) {
    if (!name || S.asking[name] || !settings.url || !settings.key || S.pending) return;
    S.asking[name] = true;
    get('list_usage', { list: name }).then(function (j) {
      S.asking[name] = false;
      if (!j || j.ok !== true) return;
      S.usage[name] = j;
      if (S.chosen === name) drawNames();
    }).catch(function () { S.asking[name] = false; });
  }
  /** {n, sheet_only} for an answer on the list (null: not counted for this list). */
  function usageRec(name, v) {
    var u = S.usage[name];
    if (!u || !u.counted) return null;
    return (u.usage || []).filter(function (r) { return r.value === v; })[0] || { value: v, n: 0, sheet_only: 0 };
  }
  function usageOf(name, v) { var x = usageRec(name, v); return x ? x.n : null; }
  void usageOf;
  function entriesWord(n) { return n + (n === 1 ? ' entry' : ' entries'); }
  /**
   * 2.20.0 (answers audit step 2): the Entries page with exactly the entries that use this answer:
   * entries.html?value=<answer>&in=<Tab>|<Header>[|m]&list=<List> (in repeats; m: a column holding several answers).
   */
  function entriesHref(name, v) {
    var u = S.usage[name], q = ['value=' + encodeURIComponent(v)];
    ((u && u.cols) || []).forEach(function (c) { q.push('in=' + encodeURIComponent(c[0] + '|' + c[1] + (c[2] ? '|m' : ''))); });
    q.push('list=' + encodeURIComponent(name));
    return 'entries.html?' + q.join('&');
  }
  /** "3 entries ›" (a link to them), "3 entries · 1 typed in the Sheet", "Not used yet". x: {n, sheet_only}. */
  function useWords(name, v, x) {
    x = x || usageRec(name, v);
    if (!x || x.n === null || x.n === undefined) return null;
    var typed = x.sheet_only || 0, kids = [];
    if (x.n) kids.push(el('a', { className: 'lp-link', href: entriesHref(name, v), 'aria-label': entriesWord(x.n) + ' use ' + v + ': open them on the Entries page', text: entriesWord(x.n) + ' ›' }));
    if (typed) kids.push(el('span', { text: (x.n ? ' · ' : '') + typed + ' typed in the Sheet' }));
    if (!kids.length) kids.push(el('span', { text: 'Not used yet' }));
    return el('span', { className: 'lp-use' }, kids);
  }
  /** Was this answer ever used (entries or rows typed in the Sheet)? null while not counted. */
  function everUsed(name, v) { var x = usageRec(name, v); return x ? !!(x.n || x.sheet_only) : null; }
  /**
   * 2.20.0 (answers audit step 5): answers in past entries that are not on the list, in two sections: "In past entries only"
   * (typed with Other…, never on the list: Add to list) and a closed "Archived · N" (taken off the list: Restore). Restore and
   * Add to list are the queued list_add. Each can be renamed in past entries (⋯ → Rename…, off_list).
   */
  function drawOff(name) {
    var box = $('lp-off'), u = S.usage[name], off = u && u.counted ? (u.off_list || []) : [];
    var past = off.filter(function (x) { return !x.archived; }), arch = off.filter(function (x) { return x.archived; });
    box.hidden = !off.length;
    if (!off.length) { box.replaceChildren(); return; }
    var adding = function (v) { return jobsOf(name).some(function (x) { return x.action === 'list_add' && x.value === v && x.state !== 'failed'; }); };
    var row = function (x, label) {
      var renaming = S.ren && S.ren.list === name && S.ren.value === x.value && S.ren.off;
      return el('li', { className: 'lp-row lp-off-row' + (renaming ? ' renaming' : ''), 'data-v': x.value }, [
        el('span', { className: 'lp-nm' }, [el('span', { className: 'nm', text: x.value })]),
        useWords(name, x.value, x) || el('span', { className: 'lp-use' }),
        el('span', { className: 'lp-acts' }, [
          el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: label, disabled: adding(x.value), 'aria-label': label + ': ' + x.value, onclick: function () { change({ action: 'list_add', list: name, value: x.value }); } }),
          offMore(name, x.value),
        ]),
        renaming ? renameBox(name, x.value) : null,
      ]);
    };
    var parts2 = [];
    if (past.length) parts2.push(el('section', { className: 'lp-past', id: 'lp-past' }, [
      el('h3', { className: 'lp-off-h' }, ['In past entries only · ' + past.length, window.CH_ADMIN && CH_ADMIN.infoTip ? CH_ADMIN.infoTip('In past entries only', 'Typed with Other… on a phone.') : null]),
      el('ul', { className: 'lp-names' }, past.map(function (x) { return row(x, 'Add to list'); })),
    ]));
    if (arch.length) {
      var d = el('details', { className: 'lp-arch', id: 'lp-arch' }, [
        el('summary', { className: 'lp-off-h' }, ['Archived · ' + arch.length]),
        el('ul', { className: 'lp-names' }, arch.map(function (x) { return row(x, 'Restore'); })),
      ]);
      if (S.archOpen[name] || (S.ren && S.ren.off && arch.some(function (x) { return x.value === S.ren.value; }))) d.open = true;
      d.addEventListener('toggle', function () { S.archOpen[name] = d.open; });
      parts2.push(d);
    }
    box.replaceChildren.apply(box, parts2);
  }
  /** The ⋯ of an answer not on the list: Rename… (in past entries only), for a named sign-in. */
  function offMore(name, v) {
    var u = S.usage[name];
    if (!(u && u.rename && signedIn())) return null;
    var b = el('button', { type: 'button', className: 'btn btn-ghost btn-icon btn-sm lp-more', 'aria-label': 'More for ' + v, title: 'More' }, [icon('ellipsis', 16)]);
    if (window.CH_ADMIN && CH_ADMIN.ui && CH_ADMIN.ui.menu) CH_ADMIN.ui.menu(b, [{ label: 'Rename…', onSelect: function () { openRename(name, v, true); } }]);
    return b;
  }
  function signedIn() { return !!settings.session; } // a named sign-in (the server checks it too)
  /**
   * 2.20.0 (answers audit step 4): the meaning an answer carries ('' for none). The server's list_usage says it once read
   * (meanings: [{key, value}]); before that, config.js (company.meanings, kept offline). Version 1 never moves a meaning to another
   * answer: the answer that carries it can be renamed (the meaning goes with it) but not archived or deleted.
   */
  function meaningOf(name, v) {
    var u = S.usage[name], C = window.CH_CONFIG || {};
    if (u && Array.isArray(u.meanings)) { var m = u.meanings.filter(function (x) { return x.value === v; })[0]; return m ? m.key : ''; }
    return C.meaningOf ? C.meaningOf(name, v) : '';
  }
  /** "Counts as dry": a quiet badge whose tip says why the answer stays (a tap or hover shows it; it changes nothing). */
  function meaningBadge(key) {
    var C = window.CH_CONFIG || {}, d = (C.MEANINGS || {})[key];
    if (!d) return null;
    var tip = 'The dashboard relies on this answer. You can rename it.', id = 'mean-' + key;
    return el('span', { className: 'infotip lp-mean-box' }, [
      el('button', { type: 'button', className: 'info-btn badge plain lp-mean', 'aria-describedby': id, 'aria-expanded': 'false', text: d.badge }),
      el('span', { className: 'info-tip', id: id, role: 'tooltip', text: tip }),
    ]);
  }
  /** The row's ⋯ menu: Rename…, Move up, Move down, and Archive (used) or Delete (never used); never for the answer with a meaning. */
  function moreButton(name, v, items, meaning) {
    var b = el('button', { type: 'button', className: 'btn btn-ghost btn-icon btn-sm lp-more', 'aria-label': 'More for ' + v, title: 'More' }, [icon('ellipsis', 16)]);
    if (window.CH_ADMIN && CH_ADMIN.ui && CH_ADMIN.ui.menu) CH_ADMIN.ui.menu(b, function () {
      var i = items.indexOf(v), u = S.usage[name], used = everUsed(name, v);
      var off = function (kind) { return function () { S.open = { list: name, value: v, kind: kind }; S.ren = null; paneErr(''); drawNames(); var go = $('lp-confirm-go'); if (go) go.focus(); }; };
      return [
        u && u.rename && signedIn() ? { label: 'Rename…', onSelect: function () { openRename(name, v, false); } } : null,
        i > 0 ? { label: 'Move up', onSelect: function () { change({ action: 'list_move', list: name, value: v, dir: 'up' }); } } : null,
        i >= 0 && i < items.length - 1 ? { label: 'Move down', onSelect: function () { change({ action: 'list_move', list: name, value: v, dir: 'down' }); } } : null,
        meaning ? null : used === false ? { label: 'Delete', danger: true, onSelect: off('delete') } : { label: 'Archive', onSelect: off('archive') },
      ];
    });
    return b;
  }
  function openRename(name, v, offList) {
    S.open = null;
    S.ren = { list: name, value: v, off: !!offList, stage: 'ask', text: v, entry_id: uuid(), plan: null, token: '', err: '', merge: false, into: '', exported: '' };
    drawNames();
    var box = document.getElementById('rn-new');
    if (box) { box.focus(); box.select(); }
  }
  function closeRename(focusRow) {
    var r = S.ren; S.ren = null; drawNames();
    if (focusRow && r) { var b = moreBtn(r.value); if (b) b.focus(); }
  }
  /** The ⋯ button of an answer's row (on the list, or in the sections below it). */
  function moreBtn(v) { return Array.prototype.filter.call(document.querySelectorAll('#lp-main .lp-more'), function (x) { return x.getAttribute('aria-label') === 'More for ' + v; })[0]; }
  function payWords(p) {
    var a = p.advances || 0, n = (p.payments || 0) - a, w = [];
    if (n) w.push(n + (n === 1 ? ' payment' : ' payments'));
    if (a) w.push(a + (a === 1 ? ' advance' : ' advances'));
    return w.join(' and ');
  }
  /** FORMS-POLISH § 3: "Updates 3 past entries." (and payments), then the server's further sentences (meaning, payee merge). */
  function planWords(r, name) {
    var p = r.plan, n = p.entries || 0, pw = payWords(p);
    var first = r.merge ? '"' + r.into + '" is already on the ' + (r.off ? name + ' list' : 'list') + '. Merge ' + entriesWord(n) + ' into it?'
      : n || pw ? 'Updates ' + (n ? n + (n === 1 ? ' past entry' : ' past entries') : '') + (n && pw ? ' and ' : '') + pw + '.' : 'No past entry uses it.';
    return [first].concat(Array.isArray(p.more) ? p.more : []).join(' ');
  }
  /** The rename, inside the row: Rename "X" → New name → Check (a dry run) → "Updates N past entries." → Rename in N entries. */
  function renameBox(name, v) {
    var r = S.ren, n = r.plan ? r.plan.entries : 0;
    var input = el('input', { type: 'text', id: 'rn-new', maxlength: '80', autocomplete: 'off', disabled: r.stage !== 'ask' && r.stage !== 'plan' });
    if (r.text !== undefined && r.text !== null) input.value = r.text; // as a property (no value attribute), as this page always set it
    input.addEventListener('input', function () { r.text = input.value; if (r.sent) { r.entry_id = uuid(); r.sent = false; } /* review L3: a new name is a new change */ if (r.stage === 'plan') { r.stage = 'ask'; r.plan = null; r.token = ''; r.merge = false; r.err = ''; drawNames(); var b = document.getElementById('rn-new'); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } } });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); if (r.stage === 'ask') check(); } if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeRename(true); } });
    var busy = r.stage === 'checking' || r.stage === 'sending';
    var parts3 = [
      el('span', { className: 'confirm-title', text: 'Rename "' + v + '"' }),
      r.off ? el('span', { className: 'confirm-note', text: 'It is not on the list: only past entries change.' }) : null,
      el('label', { className: 'rn-lab', 'for': 'rn-new', text: 'New name' }), input,
    ];
    if (r.plan) {
      parts3.push(el('p', { className: 'rn-words', id: 'rn-words', text: planWords(r, name) }));
      if (r.merge) parts3.push(el('p', { className: 'confirm-note', text: 'A merge cannot be undone automatically.' }));
      else if (r.plan.payee_merge) parts3.push(el('p', { className: 'confirm-note', id: 'rn-no-undo', text: 'Undo is not automatic when two payees are merged.' })); // 2.19.0 review L2
      if (r.exported) parts3.push(el('p', { className: 'rn-warn', id: 'rn-exported', text: r.exported }));
      var nc = r.plan.not_changed || [];
      if (nc.length) parts3.push(el('div', { className: 'rn-nc' }, [
        el('p', { className: 'confirm-note', text: nc.length + (nc.length === 1 ? ' entry holds' : ' entries hold') + ' "' + v + '" with an answer that is not on the list, so ' + (nc.length === 1 ? 'it is' : 'they are') + ' not changed. Fix ' + (nc.length === 1 ? 'it' : 'them') + ' on the Entries page:' }),
        el('ul', {}, nc.slice(0, 20).map(function (x) { return el('li', {}, [el('a', { href: 'entries.html?show=all&q=' + encodeURIComponent(x.key), text: x.tab + ' ' + x.key }), document.createTextNode(': ' + x.value)]); })),
      ]));
    }
    if (r.err) parts3.push(el('p', { className: 'err', id: 'rn-err', role: 'alert', text: r.err }));
    var go = r.stage === 'plan'
      ? el('button', { type: 'button', className: 'btn btn-primary btn-sm', id: 'rn-go', text: r.merge ? 'Merge' : n ? 'Rename in ' + entriesWord(n) : 'Rename', onclick: send })
      : el('button', { type: 'button', className: 'btn btn-primary btn-sm', id: 'rn-check', text: busy ? 'Checking…' : 'Check', disabled: busy, onclick: check });
    if (r.stage === 'sending') { go.disabled = true; go.textContent = r.merge ? 'Merging…' : 'Renaming…'; }
    parts3.push(el('div', { className: 'confirm-actions' }, [el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'Cancel', disabled: r.stage === 'sending', onclick: function () { closeRename(true); } }), go]));
    return el('div', { className: 'confirm rename', id: 'rn-box' }, parts3);

    function body(extra) { var b = { key: settings.key, by: settings.by || 'Admin', action: 'list_rename', entry_id: r.entry_id, list: name, from: v, value: r.text, merge: r.merge || undefined, off_list: r.off || undefined }; Object.keys(extra || {}).forEach(function (k) { b[k] = extra[k]; }); return b; }
    function check() {
      var t = String(r.text || '').replace(/\s+/g, ' ').trim();
      if (!t) { r.err = 'Type the new name first.'; drawNames(); return; }
      if (t === v) { r.err = 'That is the same as now.'; drawNames(); return; }
      r.err = ''; r.stage = 'checking'; r.merge = false; drawNames();
      ask(body({ dry_run: true })).then(function (j) { answerPlan(j, false); }, function () { r.stage = 'ask'; r.err = 'No connection. Nothing was changed. Try again.'; drawNames(); });
    }
    function answerPlan(j, merging) {
      if (S.ren !== r) return;
      if (j && j.needs_merge && !merging) { r.merge = true; r.into = j.into; ask(body({ dry_run: true, merge: true })).then(function (k) { answerPlan(k, true); }, function () { r.stage = 'ask'; r.err = 'No connection. Nothing was changed. Try again.'; drawNames(); }); return; }
      if (!j || j.ok !== true || j.status !== 'plan') { r.stage = 'ask'; r.merge = false; r.err = (j && j.error) || 'That did not go through. Nothing was changed.'; drawNames(); return; }
      r.plan = j.plan; r.token = j.token; r.exported = j.exported_words ? j.exported_words : ''; r.keys = j.exported_keys || []; r.stage = 'plan';
      drawNames();
      var w = document.getElementById('rn-go'); if (w) w.focus();
    }
    function send() {
      r.stage = 'sending'; r.err = ''; r.sent = true; drawNames();
      ask(body({ token: r.token, confirm_exported: r.exported ? true : undefined, exported_seen: r.exported ? r.keys : undefined })).then(function (j) {
        if (S.ren !== r) return;
        if (j && (j.status === 'saved' || j.status === 'duplicate')) {
          if (Array.isArray(j.items)) { S.lists[name] = j.items; S.real[name] = true; S.changed[name] = ++S.tick; }
          S.usage[name] = null; S.ren = null;
          if (window.CH_ADMIN && CH_ADMIN.memo) CH_ADMIN.memo.put('lists', settings.key, { ok: true, lists: S.lists });
          drawSide(); drawMain();
          if (j.status === 'duplicate') { toast('Already done.'); fetchLists(); return; }
          toastUndo(r.merge ? 'Merged ' + entriesWord(j.entries || 0) : j.entries ? 'Renamed in ' + entriesWord(j.entries) : 'Renamed', r.merge || (r.plan && r.plan.payee_merge) ? null : function () { undoRename(r.entry_id, name); });
          return;
        }
        if (j && j.needs_confirm) { r.stage = 'plan'; r.exported = j.error; r.keys = j.exported_keys || []; r.err = ''; drawNames(); return; } // review L2: exported meanwhile: said, then confirmed with the next press
        r.stage = j && j.stale ? 'ask' : 'plan';
        if (j && j.stale) { r.plan = null; r.token = ''; }
        r.err = (j && j.error) || 'That did not go through.';
        drawNames();
      }, function () { if (S.ren !== r) return; r.stage = 'plan'; r.err = 'May not have been saved. Press the button again (it is only done once).'; drawNames(); });
    }
  }
  /** Undo sends list_rename_undo: only cells that still hold the new name go back. */
  function undoRename(of, name) {
    ask({ key: settings.key, by: settings.by || 'Admin', action: 'list_rename_undo', entry_id: uuid(), of: of }).then(function (j) {
      if (j && j.status === 'saved') { if (Array.isArray(j.items)) { S.lists[name] = j.items; S.real[name] = true; S.changed[name] = ++S.tick; } S.usage[name] = null; drawSide(); drawMain(); toast(j.message || 'Undone.'); }
      else if (j && j.needs_confirm) paneErr(j.error + ' To undo it anyway, press Undo on the rename\'s row in the Change log.');
      else paneErr((j && j.error) || 'Undo did not go through.');
    }, function () { paneErr('No connection: the rename was not undone. Press Undo on its row in the Change log (Settings).'); });
  }
  /** A toast with Undo (12 s): "Renamed in N entries", 'Archived "X".' (Undo puts it back on the list). 2.22.0: the shared CH_ADMIN.ui.toastUndo. */
  function toastUndo(text, undo) {
    clearTimeout(toastT); // this page's own toast timer must not close it early
    CH_ADMIN.ui.toastUndo(text, undo, { id: 'rn-undo' });
  }
  // Esc closes a rename or a confirm in the row first (1.35.0: preventDefault keeps the side panel open); the next Esc closes the panel
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && S.ren && !document.querySelector('.menu')) { ev.preventDefault(); closeRename(true); return; } if (ev.key === 'Escape' && S.open) { ev.preventDefault(); var v = S.open.value; S.open = null; drawNames(); var b = moreBtn(v); if (b) b.focus(); } });

  /*
   * 2.20.0 (answers audit; FORMS-POLISH § 3 "Fixed answers"): a question whose answers the app works with exactly (class c in
   * ANSWERS-AUDIT.md) opens read only: no Add row, the header "Fixed answers", a lock with the reason on each row.
   * CH_LISTS.openFixed({answers: [...], used: 'Used on Ferment check', why}, host). FIXED: the plain reason per form.question.
   */
  var FIXED = {
    'new_ferment.juice_unit': 'Fixed. Totals are kept for each unit.',
    'ferment_check.stage': 'Fixed. The form changes with this answer.',
    'drying_check.exterior': 'Fixed. 100% counts as dry.',
    'pack.contents': 'Fixed. Stock counts nibs and shells separately.',
    'pack.for': 'Fixed. Decides whether a package can be shipped.',
    'pack.packages.for': 'Fixed. Decides whether a package can be shipped.',
    'tasting_note.kind': 'Fixed. Decides which ID the note links to.',
    // app 1.39.0 (NEXT-UX item 5): the four intensities
    'tasting_note.cocoa': 'Fixed. The same three steps on every note, so lots can be compared.',
    'tasting_note.acidity': 'Fixed. The same three steps on every note, so lots can be compared.',
    'tasting_note.bitterness': 'Fixed. The same three steps on every note, so lots can be compared.',
    'tasting_note.astringency': 'Fixed. The same three steps on every note, so lots can be compared.',
  };
  function fixedWhy(form, key) { return FIXED[form + '.' + key] || 'Fixed. The app works with these exact answers.'; }
  function openFixed(o, host) {
    o = o || {};
    var why = o.why || 'Fixed. The app works with these exact answers.';
    var lock = function (a) {
      var id = 'fx-why-' + Math.random().toString(36).slice(2);
      return el('span', { className: 'infotip lp-lock' }, [
        el('button', { type: 'button', className: 'info-btn', 'aria-label': 'Why "' + a + '" is fixed', 'aria-describedby': id, 'aria-expanded': 'false' }, [icon('lock', 16)]),
        el('span', { className: 'info-tip', id: id, role: 'tooltip', text: why }),
      ]);
    };
    var box = el('section', { className: 'lp-main lp-fixed', 'aria-label': 'Fixed answers' }, [
      o.used ? el('p', { className: 'lp-used', text: o.used }) : null,
      el('h3', { className: 'lp-off-h', text: 'Fixed answers' }),
      el('ul', { className: 'lp-names' }, (o.answers || []).map(function (a) { return el('li', { className: 'lp-row lp-fixed-row' }, [el('span', { className: 'lp-nm' }, [el('span', { className: 'nm', text: a })]), el('span', { className: 'lp-use' }), el('span', { className: 'lp-acts' }, [lock(a)])]); })),
    ]);
    host.appendChild(box);
    return box;
  }

  function tidy(v) { return String(v).replace(/\s+/g, ' ').trim().toLowerCase(); }
  function add() {
    var v = $('lp-add').value.replace(/\s+/g, ' ').trim();
    if (!S.chosen) return;
    if (!v) { $('lp-add').focus(); return; }
    var name = S.chosen;
    // the same name twice: said at once (the Sheet would refuse it too)
    var on = (S.lists[name] || []).filter(function (x) { return tidy(x) === tidy(v); })[0];
    var going = jobsOf(name).filter(function (x) { return x.action === 'list_add' && x.state !== 'failed' && tidy(x.value) === tidy(v); })[0];
    if (on && !jobsOf(name).some(function (x) { return x.action === 'list_remove' && x.value === on && x.state !== 'failed'; })) { paneErr('"' + on + '" is already on the ' + name + ' list.'); $('lp-add').focus(); return; }
    if (going) { paneErr('"' + going.value + '" is being added already.'); $('lp-add').focus(); return; }
    if (change({ action: 'list_add', list: name, value: v })) { $('lp-add').value = ''; $('lp-add').focus(); }
  }
  $('lp-add').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
  $('lp-add-btn').addEventListener('click', add);

  /**
   * 1.30.1: queues one change (true) and shows it at once in the pending style; pump() sends the queue one change after
   * another, so a change made while another is on its way waits its turn and is never dropped. Each keeps its own entry_id
   * for its retries (the Sheet does it once). On "saved" the list becomes what the Sheet now holds; a refusal is shown on its
   * row and under the Add box, in the Sheet's own words; "busy" is tried again by itself, a few times.
   */
  function change(body) {
    var m = me();
    if (!m.name) { paneErr('Type your name under "Your name" first, so the change history says who made the change.'); $('by').focus(); return false; }
    paneErr('');
    var x = { action: body.action, list: body.list, value: body.value, dir: body.dir, kind: body.kind, entry_id: uuid(), state: 'waiting', tries: 0, error: '', again: false, who: m.name, who_id: m.id };
    S.seen[x.entry_id] = true;
    S.queue.push(x);
    keepQueue();
    S.open = null;
    drawNames();
    pump();
    return true;
  }
  function drop(x) { var i = S.queue.indexOf(x); if (i >= 0) S.queue.splice(i, 1); keepQueue(); }
  /**
   * The queue is kept in this browser until each change is answered, so a reload or a closed tab never loses one: the page
   * sends it again on opening with the same entry_id (done once: an answered one comes back "duplicate"). Only for the same
   * Sheet; names and ids only, never the key. Several tabs share it job by job (L4): each tab rewrites only the jobs it
   * knows (S.seen) and keeps the others'. Forgotten on every sign-out (signin.js forget, CH_CONFIG.dropCopies).
   */
  var QKEY = 'ch.lists.queue';
  function stored() { var q = load(QKEY, null); return q && Array.isArray(q.jobs) && q.url === (settings.url || '') ? q.jobs.filter(function (j) { return j && j.entry_id; }) : []; }
  function keepQueue() {
    var others = stored().filter(function (j) { return !S.seen[j.entry_id]; });
    var mine = S.queue.filter(function (x) { return x.state !== 'failed' || x.again; }).map(function (x) { // a refusal is shown, not kept: only what may still go through
      return { action: x.action, list: x.list, value: x.value, dir: x.dir || undefined, kind: x.kind || undefined, entry_id: x.entry_id, failed: x.state === 'failed', error: x.error, again: x.again, who: x.who || '', who_id: x.who_id || '' };
    });
    var all = others.concat(mine);
    if (all.length) save(QKEY, { url: settings.url || '', jobs: all }); else try { localStorage.removeItem(QKEY); } catch (e) { /* ignore */ }
  }
  /** On opening: the changes kept in this browser. Only this person's are sent by themselves; anyone else's wait (held). */
  function resumeQueue() {
    stored().forEach(function (j) {
      if ((j.action !== 'list_add' && j.action !== 'list_remove' && !(j.action === 'list_move' && (j.dir === 'up' || j.dir === 'down'))) || typeof j.list !== 'string' || typeof j.value !== 'string' || S.seen[j.entry_id]) return;
      var x = { action: j.action, list: j.list, value: j.value, dir: j.dir, kind: j.kind === 'delete' ? 'delete' : j.action === 'list_remove' ? 'archive' : undefined, entry_id: String(j.entry_id), state: 'waiting', tries: 0, error: j.error || '', again: !!j.again, who: typeof j.who === 'string' ? j.who : '', who_id: typeof j.who_id === 'string' ? j.who_id : '' };
      x.state = !isMine(x) ? 'held' : j.failed ? 'failed' : 'waiting';
      S.seen[x.entry_id] = true;
      S.queue.push(x);
    });
    drawSide(); drawNames();
    pump();
  }
  var LOST_ = 'May not have been saved. Press Try again (it is only done once).';
  function failed(x, words, again) {
    x.state = 'failed'; x.error = words; x.again = !!again;
    keepQueue();
    paneErr('"' + x.value + '" was not ' + (x.action === 'list_add' ? 'added' : x.action === 'list_move' ? 'moved' : x.kind === 'delete' ? 'deleted' : 'archived') + ': ' + words);
    drawSide(); if (x.list === S.chosen) drawNames();
  }
  var SEND_MS = 60000; // no answer in a minute: it may or may not have been saved (sent again with the same entry_id, it is done once)
  function send(x) {
    var ctl = window.AbortController ? new AbortController() : null;
    var body = { key: settings.key, by: x.who || settings.by || 'Admin', action: x.action, list: x.list, value: x.value, entry_id: x.entry_id };
    if (x.action === 'list_move') body.dir = x.dir; // 2.18.0
    var req = fetch(address(), { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined }).then(readJson);
    return new Promise(function (ok, no) {
      var t = setTimeout(function () { if (ctl) ctl.abort(); no(new Error('timeout')); }, SEND_MS);
      req.then(function (j) { clearTimeout(t); ok(j); }, function (e) { clearTimeout(t); no(e); });
    });
  }
  /** One answer for job x (never confused with a drawing error: those are not "not added"). */
  function answered(x, j) {
    if (j.status === 'saved' || j.status === 'duplicate') {
      drop(x);
      if (Array.isArray(j.items)) { S.lists[x.list] = j.items; S.real[x.list] = true; S.changed[x.list] = ++S.tick; }
      if (x.action !== 'list_move') S.usage[x.list] = null; // 2.18.0: counted again
      else S.reread = true; // a duplicate (done on an earlier try, perhaps in another tab) says nothing of the list now: read it again once the queue is quiet
      if (S.loaded && window.CH_ADMIN && CH_ADMIN.memo) CH_ADMIN.memo.put('lists', settings.key, { ok: true, lists: S.lists }); // never a copy of the lists not read yet
      if (x.action === 'list_remove' && j.status === 'saved') { // 2.20.0 (FORMS-POLISH § 3): 'Archived "Old farm".' with Undo (it goes back on the list)
        toastUndo((x.kind === 'delete' ? 'Deleted "' : 'Archived "') + x.value + '".', function () { change({ action: 'list_add', list: x.list, value: x.value }); });
        return true;
      }
      toast(j.status === 'duplicate' ? 'Already done: ' + (x.action === 'list_add' ? 'added "' : x.action === 'list_move' ? 'moved "' : x.kind === 'delete' ? 'deleted "' : 'archived "') + x.value + (x.action === 'list_add' ? '" to ' : x.action === 'list_move' ? '" in ' : '" from ') + x.list + '.' : j.message || 'Saved.');
      return true;
    }
    if (j.retry && x.tries < 3) { x.tries++; x.state = 'waiting'; return false; } // the Sheet was busy: nothing was changed; the same change again in a moment
    failed(x, j.error || 'That did not go through.', !!j.retry);
    return true;
  }
  function pump() {
    if (S.sending) return;
    var x = S.queue.filter(function (j) { return j.state === 'waiting'; })[0];
    if (!x) { if (S.reread && !S.queue.some(active)) { S.reread = false; fetchLists(); } return; }
    S.sending = true; x.state = 'sending';
    send(x).then(function (j) {
      S.sending = false;
      var now = answered(x, j);
      try { drawSide(); if (x.list === S.chosen) drawMain(); } catch (e) { if (window.console) console.error(e); } // a drawing problem is not a refusal
      if (now) pump(); else setTimeout(pump, 1500 * x.tries);
    }, function () {
      S.sending = false;
      if (S.leaving) return; // the page is closing or reloading: the send was cut off, not refused. It stays kept as not failed, so the next opening sends it again (same entry_id, done once)
      failed(x, LOST_, true);
      pump();
    });
  }

  // the pane's own message line, under the Add box (where the eye is when a change is refused)
  $('lp-names').parentNode.insertBefore(el('p', { className: 'err', id: 'lp-err', role: 'alert', hidden: true }), $('lp-names'));
  $('by').value = settings.by || '';
  $('by').addEventListener('input', function () { settings.by = $('by').value.trim(); save('ch.admin', settings); });
  window.addEventListener('beforeunload', function () { S.leaving = true; setTimeout(function () { S.leaving = false; }, 5000); }); // a reload cancels sends before pagehide in some browsers; still here 5 s later = not leaving after all
  window.addEventListener('pagehide', function () { S.leaving = true; });
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) { S.leaving = false; S.queue.forEach(function (j) { if (j.state === 'sending' && !S.sending) j.state = 'waiting'; }); pump(); } }); // back from the browser's page cache: a send cut off on the way out goes again
  if ($('refresh')) $('refresh').addEventListener('click', function () { if (started) fetchLists(); });
  /** Questions and answers (settings-forms.js) asks through this. */
  window.CH_LISTS = {
    start: start, open: openList, close: closeList,
    lists: function () { return S.lists; },
    pending: function () { return !!S.pending; },
    /** How many changes to this list are not saved (refused or held): shown as a red ! beside its Choices button. */
    stuck: function (name) { return jobsOf(name).filter(function (x) { return x.state === 'failed' || x.state === 'held'; }).length; },
    help: function (name) { return HELP[name] || ''; },
    forms: function (name) { return (USE[name] && USE[name].forms) || []; },
    /** 2.20.0: "Used on New ferment · Add beans" (or "Used in Local sales"): the panel's header line. */
    usedOn: usedOn,
    /** 2.20.0 (FORMS-POLISH § 3): a question with fixed answers, read only, in a side panel's body; fixedWhy(form, key): its plain reason. */
    openFixed: openFixed, fixedWhy: fixedWhy,
  };
  if ($('view-forms') && !$('view-forms').hidden) start(); // the page opened on Questions and answers
  if (window.CH_QA && CH_QA.ready) CH_QA.ready(); // an old bookmark's list opens now
})();
