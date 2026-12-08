/*
 * The Trace card (NEXT-UX item 1): one card, first on every record page, the same for all six kinds. Styles: docs/trace.css.
 * Data: docs/trace-model.js (CH_TRACE_MODEL.trace), which needs docs/model.js. Load order: model.js, trace-model.js, trace.js.
 *
 *   CH_TRACE.card(tabs, kind, id, opts) → a <section class="card trace-card"> to put on the page (nothing is fetched or sent).
 *     kind: 'delivery' | 'ferment' | 'roast' | 'package' | 'pallet' | 'batch', or (app 1.42.0) 'farm' (its deliveries, the farm page);
 *     id: the lot's ID, as text (a farm: its name, exactly as written). opts.season: a farm's season ('all' or none: every season).
 *     opts (all optional):
 *       href(kind, id) → the record page of a lot (default CH_TRACE.href: batch.html?d= f= r= p= s= c=)
 *       areaOn(area) → is this area of the work on ('fermentation' | 'roasting' | 'making'; default CH_CONFIG.areaOn). An area that is off
 *                      leaves its columns out of the diagram and the lines skip them; the lot's own column always shows.
 *       today: 'YYYY-MM-DD' (default: this device's date), layout: 'diagram' | 'list' (default: the last one chosen on this device),
 *       trace: a trace() result already worked out, id (the card's element id, default 'trace').
 *
 * Three ways of showing one trace, all from the same nodes:
 *   - Diagram (wide card): five fixed columns, Deliveries → Batches. Each node sits in a row of fixed height, so the elbow lines
 *     are drawn in one small SVG per gap between columns from row numbers alone: nothing is measured, nothing is redrawn on resize,
 *     and the diagram prints exactly as it shows.
 *   - List (wide card): the recall view, two tables, Came from and Went into. Always in the page for screen readers (.sr-only while
 *     Diagram is chosen, its links out of the Tab order).
 *   - Rows (card under 720 px): the same nodes as two indented lists; no toggle.
 * Print prints this card only: A4 landscape, the diagram when chosen and no column has more than 8 nodes, else the list.
 * Shows no money: the model reads no money column.
 */
(function (root) {
  'use strict';
  var TM = root.CH_TRACE_MODEL;
  var STAGES = ['delivery', 'ferment', 'roast', 'package', 'batch'];
  var COL = { delivery: 'Deliveries', ferment: 'Ferments', roast: 'Roasts', package: 'Packages', batch: 'Batches' };
  var Q = { delivery: 'd', ferment: 'f', roast: 'r', package: 'p', pallet: 's', batch: 'c' };
  var MAX = 8; // nodes shown in a diagram column before "+ N more"
  var ROW = 72, GAP = 8, LANE = 32; // px: a node's row, the gap between rows, the gap between columns (--s8). trace.css uses the same.
  var TIP = 'Beans are mixed in the box, so a share is the lot\'s weight as a part of the whole. It is an estimate.';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var SVGNS = 'http://www.w3.org/2000/svg';

  function str(v) { return v === null || v === undefined ? '' : String(v); }
  function short(iso) { var m = /^\d{4}-(\d{2})-(\d{2})/.exec(str(iso)); return m && MON[+m[1] - 1] ? MON[+m[1] - 1] + ' ' + (+m[2]) : ''; }
  function long(iso) { return short(iso) ? short(iso) + ', ' + str(iso).slice(0, 4) : ''; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function lbs(n) { return n == null ? '' : (Math.round(n * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 }); }
  var el = root.CH_PAGE.el; // refactor 2.1: CH_PAGE.el (common.js); this file's own kept an empty string child as an empty text node (still :empty)
  function svg(tag, attrs) { var n = document.createElementNS(SVGNS, tag); Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); }); return n; }
  function href(kind, id) { return 'batch.html?' + Q[kind] + '=' + encodeURIComponent(id); }
  function load(k, d) { try { var v = root.localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { root.localStorage.setItem(k, v); } catch (e) { /* private mode: not kept */ } }
  var tipN = 0;
  /** The (i) beside the foot line: CH_ADMIN.infoTip where the admin shell is loaded, else the same markup with its own tap handler. */
  function infoTip(about, text) {
    if (root.CH_ADMIN && root.CH_ADMIN.infoTip) return root.CH_ADMIN.infoTip(about, text);
    var id = 'trace-tip-' + (++tipN), box = el('span', { className: 'infotip' });
    var b = el('button', { type: 'button', className: 'info-btn', 'aria-label': 'About ' + about, 'aria-expanded': 'false', 'aria-describedby': id });
    var i = svg('svg', { 'class': 'icon', width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true' }); // Lucide "info", as icons.js
    i.appendChild(svg('circle', { cx: 12, cy: 12, r: 10 })); i.appendChild(svg('path', { d: 'M12 16v-4M12 8h.01' })); b.appendChild(i);
    var set = function (open) { box.classList.toggle('open', open); b.setAttribute('aria-expanded', open ? 'true' : 'false'); };
    b.addEventListener('click', function () { var was = box.classList.contains('open'); box.classList.toggle('shut', was); set(!was); });
    b.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { set(false); box.classList.add('shut'); } });
    box.addEventListener('focusout', function (ev) { if (!box.contains(ev.relatedTarget)) { box.classList.remove('shut'); set(false); } });
    box.addEventListener('mouseleave', function () { box.classList.remove('shut'); });
    box.appendChild(b); box.appendChild(el('span', { className: 'info-tip', id: id, role: 'tooltip', text: text }));
    return box;
  }
  function badge(tone, text, title) { return el('span', { className: 'badge ' + tone, text: text, title: title || null }); }
  function tagsOf(n) { return n.tags.map(function (t) { return badge('plain', t); }).concat(n.flags.map(function (f) { return badge(f.tone, f.text, f.full); })); }
  function others(list) {
    var k = list[0].kind, n = list.length;
    return '+ ' + n + ' other ' + (n === 1 ? k : TM.PLURAL[k]);
  }

  /**
   * Where each item goes in the diagram: {cols: [stage kinds shown], items: [{type: 'node' | 'other' | 'more', col, row, ...}], edges: [{c, r1, r2}], rows}.
   * c is the gap after column c. Rows are whole numbers; a node lines up with what it is joined to where the rows allow.
   * state: {open: {node key: true} (other inputs shown one by one), more: {col: true} (a long column shown in full)}.
   */
  function layout(t, areaOn, state) {
    state = state || { open: {}, more: {} };
    var pickedStage = t.kind === 'pallet' ? STAGES.indexOf('package') : t.kind === 'farm' ? STAGES.indexOf('delivery') : STAGES.indexOf(t.kind); // app 1.42.0: a farm is its deliveries
    var cols = STAGES.filter(function (k, i) { return i === pickedStage || !areaOn || areaOn(TM.AREA[k]) !== false; });
    var colOf = function (kind) { return cols.indexOf(kind); };
    var byKey = {}, ins = {}, outs = {};
    t.nodes.forEach(function (n) { byKey[n.key] = n; });
    t.edges.forEach(function (e) { (outs[e.from] = outs[e.from] || []).push(e.to); (ins[e.to] = ins[e.to] || []).push(e.from); });
    // edges between shown columns: through a hidden column, a node joins what is beyond it
    var shown = function (k) { return colOf(byKey[k].kind) >= 0; };
    var visOut = function (k, seen) {
      var res = [];
      (outs[k] || []).forEach(function (o) { if (seen[o]) return; seen[o] = 1; if (shown(o)) res.push(o); else res = res.concat(visOut(o, seen)); });
      return res;
    };
    var vOut = {}, vIn = {};
    t.nodes.forEach(function (n) { if (!shown(n.key)) return; vOut[n.key] = visOut(n.key, {}); vOut[n.key].forEach(function (o) { (vIn[o] = vIn[o] || []).push(n.key); }); });
    var at = {}, used = cols.map(function () { return {}; }), items = [], hiddenTo = {};
    var place = function (c, want) { var r = Math.max(0, want); while (used[c][r]) r++; used[c][r] = 1; return r; };
    var mean = function (a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : 0; };
    var fillCol = function (c, nodes, near) {
      var want = {};
      nodes.forEach(function (n) { var rs = near(n.key).filter(function (k) { return at[k] != null; }).map(function (k) { return at[k]; }); want[n.key] = rs.length ? Math.round(mean(rs)) : 0; });
      nodes.sort(function (a, b) { return want[a.key] - want[b.key] || (a.side === 'picked' ? -1 : 0) - (b.side === 'picked' ? -1 : 0) || a.stage - b.stage || a.id.localeCompare(b.id, undefined, { numeric: true }); });
      var cut = nodes.length > MAX && !state.more[cols[c]] ? MAX : nodes.length, moreRow = null;
      nodes.forEach(function (n, i) {
        if (i < cut) { at[n.key] = place(c, want[n.key]); items.push({ type: 'node', col: c, row: at[n.key], node: n }); return; }
        if (moreRow === null) { moreRow = place(c, 0); items.push({ type: 'more', col: c, row: moreRow, n: nodes.length - cut, kind: cols[c] }); }
        at[n.key] = moreRow; hiddenTo[n.key] = 1;
      });
    };
    var inCol = function (c) { return t.nodes.filter(function (n) { return colOf(n.kind) === c; }); };
    var pc = colOf(STAGES[pickedStage]);
    fillCol(pc, inCol(pc), function () { return []; });
    for (var c = pc + 1; c < cols.length; c++) fillCol(c, inCol(c), function (k) { return vIn[k] || []; });
    for (c = pc - 1; c >= 0; c--) fillCol(c, inCol(c), function (k) { return vOut[k] || []; });
    var edges = [];
    Object.keys(vOut).forEach(function (k) {
      vOut[k].forEach(function (o) { var a = colOf(byKey[k].kind), b = colOf(byKey[o].kind); if (b === a + 1) edges.push({ c: a, r1: at[k], r2: at[o] }); });
    });
    // other inputs of a node downstream: one dashed node in the column before it, opened one by one in place
    Object.keys(t.others).forEach(function (k) {
      var n = byKey[k], list = t.others[k], c = colOf(list[0].kind);
      if (!n || hiddenTo[k] || c < 0 || colOf(n.kind) !== c + 1) return;
      if (t.kind === 'farm' && c === pc) return; // a farm: the other farms' deliveries are not drawn beside its own (each ferment's share says how much was the farm's; on a phone the rows still name them)
      var r = place(c, at[k]);
      items.push({ type: 'other', col: c, row: r, of: k, list: list, open: !!state.open[k] });
      edges.push({ c: c, r1: r, r2: at[k] });
      if (state.open[k]) list.forEach(function (o) { var ro = place(c, r + 1); items.push({ type: 'node', col: c, row: ro, node: o, other: true, ofId: n.id }); edges.push({ c: c, r1: ro, r2: at[k] }); });
    });
    var rows = 1;
    items.forEach(function (it) { rows = Math.max(rows, it.row + 1); });
    var seen = {};
    edges = edges.filter(function (e) { var s = e.c + ':' + e.r1 + ':' + e.r2; if (seen[s]) return false; seen[s] = 1; return true; });
    return { cols: cols, items: items, edges: edges, rows: rows,
      fits: cols.every(function (k, i) { return items.filter(function (it) { return it.col === i && it.type === 'node' && !it.other; }).length <= MAX; }) && !items.some(function (it) { return it.type === 'more'; }) };
  }

  /** A node's share in whole percent (one decimal under 1%), so the ID keeps its room; the List and the label keep the decimal. */
  function nodeShare(n) {
    if (!n.share_text || n.share_text === '100%' || n.pct == null) return n.share_text;
    return '≈ ' + (n.pct < 1 ? n.share_text.replace('≈ ', '') : Math.round(n.pct) + '%');
  }
  function nodeEl(n, o, extra) {
    var link = n.found && !(extra.picked && !o.t.many) ? o.href(n.kind, n.id) : ''; // the lot itself is not a link; a pallet's packages and a farm's deliveries are
    var shareWords = n.share_text ? (n.side === 'up' ? n.share_text + ' of ' + o.t.id : n.side === 'other' ? n.share_text + ' of ' + extra.of : n.share_text + ' ' + o.t.id) : '';
    var cls = 'trace-node' + (extra.picked ? ' is-picked' : '') + (extra.other ? ' is-other' : '') + (!n.found ? ' is-missing' : '');
    // three rows: the ID and its share; the first line; the tags and flags, then the second line
    var lines = n.lines.slice(0, 2), tags = tagsOf(n);
    var kids = [el('span', { className: 'tn-top' }, [el('span', { className: 'tn-id', text: n.id || '–' }), n.share_text ? el('span', { className: 'tn-share', text: nodeShare(n) }) : null])]
      .concat(lines.map(function (l, i) { return el('span', { className: 'tn-line' + (i === 1 && tags.length ? ' tn-tagline' : '') }, (i === 1 ? tags : []).concat([el('span', { text: l })])); }));
    if (tags.length && lines.length < 2) kids.push(el('span', { className: 'tn-line tn-tagline' }, tags));
    var label = [TM.WORD[n.kind], n.id].concat(n.lines, n.flags.map(function (f) { return f.full; }), shareWords ? [shareWords] : []).join(', ');
    var box = link ? el('a', { className: cls, href: link, 'aria-label': label, title: label }, kids) : el('div', { className: cls, title: label }, kids);
    if (extra.picked && !link) box.setAttribute('aria-current', 'page');
    return box;
  }

  function diagram(t, o, state, redraw) {
    var L = layout(t, o.areaOn, state), n = L.cols.length;
    var tracks = []; for (var i = 0; i < n; i++) { if (i) tracks.push(LANE + 'px'); tracks.push('minmax(0, 1fr)'); }
    var grid = el('div', { className: 'trace', role: 'group', 'aria-label': 'Diagram' });
    grid.style.gridTemplateColumns = tracks.join(' ');
    grid.style.gridTemplateRows = 'auto repeat(' + L.rows + ', ' + ROW + 'px)';
    L.cols.forEach(function (k, c) {
      var h = el('p', { className: 'trace-col', text: COL[k] }); h.style.gridColumn = String(2 * c + 1); h.style.gridRow = '1'; grid.appendChild(h);
    });
    var H = L.rows * ROW + (L.rows - 1) * GAP, y = function (r) { return r * (ROW + GAP) + ROW / 2; };
    for (var g = 0; g < n - 1; g++) {
      var s = svg('svg', { 'class': 'trace-lines', width: LANE, height: H, viewBox: '0 0 ' + LANE + ' ' + H, 'aria-hidden': 'true', focusable: 'false' });
      L.edges.filter(function (e) { return e.c === g; }).forEach(function (e) {
        s.appendChild(svg('path', { d: 'M0 ' + y(e.r1) + 'H' + LANE / 2 + 'V' + y(e.r2) + 'H' + LANE }));
      });
      s.style.gridColumn = String(2 * g + 2); s.style.gridRow = '2 / span ' + L.rows;
      grid.appendChild(s);
    }
    var pickedKeys = {}; t.picked.forEach(function (k) { pickedKeys[k] = 1; });
    L.items.forEach(function (it) {
      var box;
      if (it.type === 'node') { box = nodeEl(it.node, o, { picked: !!pickedKeys[it.node.key], other: it.other, of: it.ofId }); box.setAttribute('data-col', L.cols[it.col]); }
      else if (it.type === 'other') {
        box = el('button', { type: 'button', className: 'trace-node is-other is-more', 'aria-expanded': it.open ? 'true' : 'false',
          onclick: function () { state.open[it.of] = !state.open[it.of]; redraw(it.of); } }, [el('span', { className: 'tn-more', text: others(it.list) + (it.open ? '\u00a0▴' : '\u00a0▾') })]);
        box.setAttribute('data-of', it.of);
      } else {
        box = el('button', { type: 'button', className: 'trace-node is-more', 'aria-expanded': 'false', onclick: function () { state.more[it.kind] = true; redraw('more:' + it.kind); } },
          [el('span', { className: 'tn-more', text: '+ ' + it.n + ' more\u00a0▾' })]);
        box.setAttribute('data-more', it.kind);
      }
      box.style.gridColumn = String(2 * it.col + 1); box.style.gridRow = String(it.row + 2);
      grid.appendChild(box);
    });
    grid.fits = L.fits;
    return grid;
  }

  function cellsOf(r, o) {
    var link = r.found && !(r.side === 'picked' && !o.t.many) ? el('a', { className: 'rowlink', href: o.href(r.kind, r.id), text: r.id }) : el('span', { text: r.id });
    return [
      el('td', { text: r.word }), el('td', { className: 'id' }, [link]), el('td', { text: short(r.date) }),
      el('td', { text: r.detail || '' }), el('td', { className: 'trace-where' }, [r.where || ''].concat(r.flags.map(function (f) { return badge(f.tone, f.full); }))),
      el('td', { className: 'n', text: lbs(r.lbs) }), el('td', { className: 'n', text: r.share_text || '' }),
    ];
  }
  function table(rows, o, caption) {
    return el('div', { className: 'tablebox' }, [el('div', { className: 'table-wrap' }, [el('table', { className: 'table trace-table' }, [
      el('caption', { className: 'sr-only', text: caption }),
      el('thead', {}, [el('tr', {}, ['Kind', 'ID', 'Date', 'Detail', 'Where now', 'Lbs', 'Share of ' + o.t.id].map(function (h, i) { return el('th', { className: i >= 5 ? 'n' : '', scope: 'col', text: h }); }))]),
      el('tbody', {}, rows.map(function (r) { return el('tr', {}, cellsOf(r, o)); })),
    ])])]);
  }
  function emptyUp(t) { return t.kind === 'delivery' ? 'Nothing before a delivery.' : 'Nothing recorded before it.'; }
  function list(t, o) {
    var up = TM.recallList(t, 'up'), down = TM.recallList(t, 'down');
    return el('div', { className: 'trace-list' }, (t.kind === 'farm' ? [] : [ // a farm: nothing comes before its deliveries
      el('h3', { className: 'trace-label', text: 'Came from' }), up.length ? table(up, o, 'Came from') : el('p', { className: 'trace-none', text: emptyUp(t) })]).concat([
      el('h3', { className: 'trace-label', text: 'Went into' }), down.length ? table(down, o, 'Went into') : el('p', { className: 'trace-none', text: 'Not used yet.' }),
    ]));
  }
  /** Under 720 px: the same nodes as two indented lists, nearest the lot first. */
  function rows(t, o) {
    var ps = t.kind === 'pallet' ? 3 : t.kind === 'farm' ? -1 : STAGES.indexOf(t.kind); // a farm sits before its deliveries
    var group = function (side) {
      var rs = TM.recallList(t, side);
      if (side === 'up') rs = rs.slice().sort(function (a, b) { return STAGES.indexOf(b.kind) - STAGES.indexOf(a.kind) || a.id.localeCompare(b.id, undefined, { numeric: true }); });
      if (!rs.length) return el('p', { className: 'trace-none', text: side === 'up' ? emptyUp(t) : 'Not used yet.' });
      return el('ul', { className: 'trace-rowlist' }, rs.map(function (r) {
        var depth = Math.max(0, Math.abs(STAGES.indexOf(r.kind) - ps) - 1), n = t.nodes.filter(function (x) { return x.key === r.key; })[0];
        var line = n && n.lines.length ? n.lines.join(' · ') : [short(r.date), r.lbs != null ? lbs(r.lbs) + ' lbs' : '', r.where].filter(Boolean).join(' · '); // the node's own lines, as the diagram (app 1.39.0)
        var body = [el('span', { className: 'tr-top' }, [el('span', { className: 'tr-name', text: r.word + ' ' + r.id }), el('span', { className: 'tr-share', text: r.share_text || '' })]),
          el('span', { className: 'tr-line' }, tagsOf(n).concat([r.found ? line : 'Not in the records']))];
        var main = r.found && !(r.side === 'picked' && !t.many) ? el('a', { className: 'tr-main', href: o.href(r.kind, r.id) }, body.concat([el('span', { className: 'tr-go', 'aria-hidden': 'true', text: '›' })])) : el('div', { className: 'tr-main' }, body);
        var off = t.kind === 'farm' && r.kind === 'ferment' ? null : t.others[r.key], li = el('li', { className: 'tr-row', 'data-depth': String(Math.min(depth, 3)) }, [main]); // trace2b: a farm leaves out the other farms' deliveries here too, as its diagram
        if (off) li.appendChild(el('details', { className: 'tr-others' }, [el('summary', { text: 'With ' + others(off).slice(2) + '\u00a0▾' }),
          el('ul', {}, off.map(function (x) { return el('li', {}, [x.found ? el('a', { href: o.href(x.kind, x.id), text: TM.WORD[x.kind] + ' ' + x.id }) : el('span', { text: TM.WORD[x.kind] + ' ' + x.id }), x.share_text ? ' · ' + x.share_text + ' of ' + r.id : '']); }))]));
        return li;
      }));
    };
    return el('div', { className: 'trace-rows' }, (t.kind === 'farm' ? [] : [el('h3', { className: 'trace-label', text: 'Came from' }), group('up')]).concat([el('h3', { className: 'trace-label', text: 'Went into' }), group('down')]));
  }

  function card(tabs, kind, id, opts) {
    opts = opts || {};
    var C = root.CH_CONFIG || {};
    var o = { href: opts.href || href, areaOn: opts.areaOn || (C.areaOn ? function (a) { return C.areaOn(a); } : null) };
    var t = o.t = opts.trace || TM.trace(tabs, kind, id, { today: opts.today || today(), season: opts.season });
    var state = { open: {}, more: {}, layout: opts.layout || load('ch.trace.layout', 'diagram') };
    if (state.layout !== 'list') state.layout = 'diagram';
    var box = el('section', { className: 'card trace-card', id: opts.id || 'trace', 'aria-labelledby': (opts.id || 'trace') + '-h', 'data-layout': state.layout });
    var lone = !t.edges.length && !Object.keys(t.others).length && t.picked.length <= 1;
    if (!t.found && lone) {
      var what = TM.WORD[t.kind].toLowerCase();
      box.appendChild(el('div', { className: 'card-head' }, [el('h2', { id: box.id + '-h', text: 'Trace' })]));
      box.appendChild(el('div', { className: 'empty' }, [el('p', { className: 'empty-title', text: 'This ' + what + ' is not in the records on this phone.' }), el('p', { className: 'empty-hint', text: 'Connect to the internet and open it again.' })]));
      return box;
    }
    var pick = function (k, word) {
      return el('button', { type: 'button', className: 'btn btn-secondary btn-sm', 'aria-pressed': state.layout === k ? 'true' : 'false', 'data-layout': k, text: word,
        onclick: function () { if (state.layout === k) return; state.layout = k; save('ch.trace.layout', k); show(); } });
    };
    var toggle = el('div', { className: 'trace-toggle', role: 'group', 'aria-label': 'Layout' }, [pick('diagram', 'Diagram'), pick('list', 'List')]);
    var printBtn = el('button', { type: 'button', className: 'btn btn-secondary btn-sm trace-print', text: 'Print', onclick: function () { printCard(); } });
    var brand = el('span', { 'data-brand': 'company', text: C.company || '' });
    var head = [
      el('p', { className: 'trace-printhead' }, [brand, ' · trace · printed ' + long(today())]),
      el('p', { className: 'trace-printtitle', text: t.title + (t.sub ? ' · ' + t.sub : '') }),
      el('div', { className: 'card-head' }, [el('h2', { id: box.id + '-h', text: 'Trace' }), printBtn]),
      el('div', { className: 'trace-bar' }, [toggle, el('p', { className: 'trace-count', text: t.count_line || '' })]),
    ];
    var slot = el('div', { className: 'trace-body' });
    var foot = el('p', { className: 'trace-foot' }, ['≈ Shares are worked out by weight.', infoTip('shares', TIP)]);
    var note = el('p', { className: 'trace-footnote', text: '≈ ' + TIP });
    head.forEach(function (n) { box.appendChild(n); });
    box.appendChild(slot); box.appendChild(foot); box.appendChild(note);
    var grid = null;
    function show(focus) {
      box.setAttribute('data-layout', state.layout);
      [].forEach.call(toggle.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-layout') === state.layout ? 'true' : 'false'); });
      grid = diagram(t, o, state, show);
      var tables = list(t, o);
      if (state.layout === 'diagram') { tables.classList.add('sr-only'); [].forEach.call(tables.querySelectorAll('a'), function (a) { a.setAttribute('tabindex', '-1'); }); }
      slot.replaceChildren(el('div', { className: 'trace-diagram' }, [grid]), tables, rows(t, o));
      if (typeof focus === 'string') { // keep the keyboard's place: the button pressed, or the first node it showed
        var again = focus.indexOf('more:') === 0 ? grid.querySelectorAll('.trace-node[data-col="' + focus.slice(5) + '"]')[MAX] : grid.querySelector('[data-of="' + focus.replace(/"/g, '') + '"]');
        if (again) again.focus();
      }
    }
    function printCard() {
      var fits = state.layout === 'diagram' && grid && grid.fits;
      // the marks only change what prints, never the screen; they go after printing, or at the next tap or key where a browser
      // returns from print() at once and never says it has finished (a later print from the browser's menu prints the whole page)
      var html = document.documentElement, done = function () {
        html.classList.remove('trace-printing'); box.classList.remove('is-printing', 'print-diagram', 'print-list');
        root.removeEventListener('afterprint', done); document.removeEventListener('pointerdown', done, true); document.removeEventListener('keydown', done, true);
      };
      box.classList.add('is-printing', fits ? 'print-diagram' : 'print-list'); html.classList.add('trace-printing');
      root.addEventListener('afterprint', done);
      if (root.print) root.print();
      setTimeout(function () { if (box.classList.contains('is-printing')) { document.addEventListener('pointerdown', done, true); document.addEventListener('keydown', done, true); } }, 1000);
    }
    box.printCard = printCard;
    show();
    if (C.applyBrand) try { C.applyBrand(box); } catch (e) { /* the plain name stays */ }
    return box;
  }

  root.CH_TRACE = { card: card, layout: layout, href: href, model: TM, TIP: TIP, MAX: MAX, infoTip: infoTip }; // infoTip: the farm page's (i) tips (app 1.42.0)
})(typeof window !== 'undefined' ? window : this);
