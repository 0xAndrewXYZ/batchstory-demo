/*
 * Trace (NEXT-UX item 1): follow any lot back to the farm and forward to the bar. Pure functions over the tabs the record pages
 * already read (action=data), no DOM; tested in Node (tests/trace-model.test.js). The card that draws it is docs/trace.js.
 *
 *   trace(tabs, kind, id, opts) → {kind, id, found, picked: [keys], nodes: [...], edges: [...], others: {nodeKey: [nodes]}, counts, count_line}
 *
 * kind is one of KINDS: delivery (Intakes), ferment, roast, package, pallet (Shipments), batch. The graph has five stages, always in
 * this order: delivery → ferment → roast → package → batch. A pallet is not a stage: it is where a package is, and picking one picks
 * all its packages (kept for local use: never on a pallet).
 *
 * Shares are by weight, worked out the same way as the batch story (model.js batchChain), so a farm's share of a batch here equals the
 * story's "Farms" figure:
 *   - delivery → ferment: the delivery's wet lbs over the ferment's deliveries added up;
 *   - ferment → roast: the roast's line (Roast inputs lbs over the roast's lines; an old roast row: all of it), CH_MODEL.roastInputs;
 *   - roast → package: all of it (a package holds only its roast's beans);
 *   - package → batch: lbs used over the batch's nibs used. A shells package is shown, tagged Shells, and left out of shares.
 * A node downstream of the picked lot gets `share`: the part of it that came from the picked lot. A node upstream gets `share`: the
 * part of the picked lot that it supplied. null when a weight is missing. Shares multiply down a path and add over paths.
 *
 * Rules: IDs are text everywhere ("2.1" never matches "2.10"); maps have no prototype; nothing here reads or returns a money column
 * (only the named columns below are read: never "Paid to", a price or an amount). Missing tabs read as empty, so a trace works from
 * whatever part of the data has loaded: a link to a row that is not in the records is a node with found: false.
 */
(function (root) {
  'use strict';
  var M = root.CH_MODEL || (typeof module !== 'undefined' && typeof require === 'function' ? require('./model.js') : null);

  var KINDS = ['delivery', 'ferment', 'roast', 'package', 'pallet', 'batch'];
  var STAGES = ['delivery', 'ferment', 'roast', 'package', 'batch']; // the diagram's five columns
  var AREA = { delivery: 'fermentation', ferment: 'fermentation', roast: 'roasting', package: 'roasting', batch: 'making', farm: 'fermentation', pallet: 'roasting' }; // app 1.42.0: a farm and a pallet too (a pallet goes with packing and shipping)
  var WORD = { delivery: 'Delivery', ferment: 'Ferment', roast: 'Roast', package: 'Package', pallet: 'Pallet', batch: 'Batch', farm: 'Farm' };
  var PLURAL = { delivery: 'deliveries', ferment: 'ferments', roast: 'roasts', package: 'packages', pallet: 'pallets', batch: 'batches', farm: 'farms' };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function str(v) { return v === null || v === undefined ? '' : String(v); }
  function num(v) { return v === '' || v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v); }
  function map() { return Object.create(null); }
  function r1(n) { return n == null ? null : Math.round(n * 10) / 10; }
  function yes(v) { return str(v).trim().toLowerCase() === 'yes'; }
  function isShells(c) { return /^shells?$/i.test(str(c).trim()); }
  function natCmp(a, b) { return str(a).localeCompare(str(b), undefined, { numeric: true }); }
  function short(iso) { var m = /^\d{4}-(\d{2})-(\d{2})/.exec(str(iso)); return m && MON[Number(m[1]) - 1] ? MON[Number(m[1]) - 1] + ' ' + Number(m[2]) : ''; }
  function lbsText(n) { return n == null ? '' : r1(n).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' lbs'; }
  function plural(n, kind) { return n + ' ' + (n === 1 ? kind : PLURAL[kind]); }
  function keyOf(kind, id) { return kind + '|' + id; }
  // an OLD roast number names its ferment (3.4-R2 → 3.4); R3.1 names none. app 1.39.0: model.js's own functions, so the two never differ
  function roastOfPackage(pid) { return M.roastOfPackage(pid); }
  function pct(share) { return share == null ? null : r1(share * 100); }
  function seasonOfFerment(f) { return /^\d+\.\d+$/.test(str(f)) ? str(f).split('.')[0] : ''; } // as the Season view: a ferment's season is its ID before the dot
  /** "≈ 39%", or "100%" (all of it, no ≈); '' when unknown. */
  function shareText(share) {
    if (share == null) return '';
    var p = pct(share);
    if (Math.abs(share - 1) < 1e-9) return '100%';
    return '≈ ' + (p < 0.1 && share > 0 ? '< 0.1' : String(p)) + '%';
  }

  /**
   * The whole graph from the tabs, read once: {nodes: {key: node}, ins: {key: [{from, w, lbs}]}, outs: {key: [{to, w, lbs}]}, pallets: {id: pallet}}.
   * w is the part of the TO node's contents that came from the FROM node (null: not known).
   */
  function graph(tabs, opts) {
    tabs = tabs || {}; opts = opts || {};
    var nodes = map(), ins = map(), outs = map(), seenEdge = map();
    function node(kind, id, found) {
      var k = keyOf(kind, id), n = nodes[k];
      if (!n) n = nodes[k] = { key: k, kind: kind, id: id, found: !!found, date: '', lbs: null, unit: '', detail: '', where: '', tags: [], flags: [], note: '', lines: [] };
      else if (found) n.found = true;
      return n;
    }
    function edge(from, to, w, lbs) {
      var k = from.key + '>' + to.key, e = seenEdge[k];
      if (e) { e.w = e.w == null || w == null ? null : e.w + w; e.lbs = e.lbs == null && lbs == null ? null : (e.lbs || 0) + (lbs || 0); return; }
      e = seenEdge[k] = { from: from.key, to: to.key, w: w, lbs: lbs };
      (outs[from.key] = outs[from.key] || []).push(e);
      (ins[to.key] = ins[to.key] || []).push(e);
    }

    // Ferments
    var fStage = map();
    (M && M.ferments ? M.ferments(tabs) : []).forEach(function (f) { fStage[f.id] = f; });
    (tabs['Ferments'] || []).forEach(function (r) {
      var id = str(r['Ferment ID']); if (!id) return;
      var n = node('ferment', id, true), f = fStage[id] || {};
      n.date = str(r['Load date']).slice(0, 10); n.lbs = f.wet != null ? f.wet : num(r['Wet lbs']); n.unit = 'wet';
      n.where = f.stage === 'bagged' ? 'Bagged' : f.stage === 'drying' ? 'Drying' : f.stage === 'fermenting' ? 'Fermenting' : 'Not loaded';
    });

    // Deliveries → ferments (wet lbs over the ferment's deliveries added up)
    var wetOf = map(), farmsOf = map();
    (tabs['Intakes'] || []).forEach(function (r) {
      var f = str(r['Ferment ID']); if (!f) return;
      wetOf[f] = (wetOf[f] || 0) + (num(r['Wet lbs']) || 0);
      var farm = str(r['Farm']); if (farm) { farmsOf[f] = farmsOf[f] || []; if (farmsOf[f].indexOf(farm) < 0) farmsOf[f].push(farm); }
    });
    (tabs['Intakes'] || []).forEach(function (r, i) {
      var id = str(r['Intake ID']), f = str(r['Ferment ID']), wet = num(r['Wet lbs']);
      var n = node('delivery', id || '#' + (i + 1), true);
      if (!id) n.no_id = true;
      n.date = str(r['Date added']).slice(0, 10); n.lbs = wet; n.unit = 'wet'; n.farm = str(r['Farm']); n.detail = n.farm; n.ferment = f; // app 1.42.0: its ferment (a farm's season)
      if (f) {
        var fn = node('ferment', f, false);
        n.where = 'Ferment ' + f + (fn.where ? ' · ' + fn.where : '');
        edge(n, fn, wetOf[f] > 0 ? (wet || 0) / wetOf[f] : null, wet);
      } else n.note = 'No ferment recorded';
    });
    Object.keys(nodes).forEach(function (k) { var n = nodes[k]; if (n.kind === 'ferment') n.detail = (farmsOf[n.id] || []).join(', '); });

    // Roasts, and ferments → roasts (CH_MODEL.roastInputs: input rows win; an old row is all one ferment's)
    var roastList = M && M.roasts ? M.roasts(tabs) : [], roastById = map();
    roastList.forEach(function (r) {
      roastById[r.id] = r;
      var n = node('roast', r.id, true);
      n.date = r.date; n.lbs = r.beans_in; n.unit = 'in'; n.detail = r.ferments.join(', ');
      n.where = r.closed ? 'Packed' : r.packages.length ? 'Partly packed' : r.winnowed ? 'Winnowed' : 'Roasted';
    });
    var rin = M && M.roastInputs ? M.roastInputs(tabs) : map();
    function roastFrom(rid) { // ferments → roast rid, once per roast
      if (roastFrom.done[rid]) return; roastFrom.done[rid] = 1;
      // each ferment's share of the roast as the story works it out (model.js sharesOf: the roast's lines, else an old number's ferment, all of it)
      var rn = node('roast', rid, !!roastById[rid]), ls = rin[rid] || [], sh = M.sharesOf(rin, rid), fs0 = Object.keys(sh);
      fs0.forEach(function (f) {
        var lbs = null;
        ls.forEach(function (x) { if (x.ferment === f && x.lbs != null) lbs = (lbs || 0) + x.lbs; });
        edge(node('ferment', f, false), rn, sh[f], lbs);
      });
      if (!fs0.length && rn.found) rn.note = 'No ferment recorded';
      var fs = (ins[rn.key] || []).map(function (e) { return nodes[e.from].id; });
      if (fs.length > 1 && rn.tags.indexOf('mixed') < 0) rn.tags.push('mixed');
      if (!rn.detail) rn.detail = fs.join(', ');
    }
    roastFrom.done = map();
    Object.keys(rin).forEach(roastFrom);
    roastList.forEach(function (r) { roastFrom(r.id); });

    // Pallets (Shipments) and packages, roast → package (all of it)
    var palletById = map(), today = opts.today;
    (M && M.pallets ? M.pallets(tabs, today) : []).forEach(function (p) { palletById[p.id] = p; });
    var packs = M && M.packages ? M.packages(tabs) : [], packById = map();
    function placeOf(p) {
      if (p['for'] === 'Local use') return { short: 'Local use', where: p.local_emptied ? 'Local use · used up' : p.local_used ? 'Local use · partly used' : 'Local use' };
      if (p.arrived) {
        if (p.emptied) return { short: 'Used', where: 'Used in ' + p.batches.join(', ') };
        if (p.batches.length) return { short: 'Partly used', where: 'Partly used' };
        return { short: 'Arrived ' + short(p.arrival.date), where: 'Arrived ' + short(p.arrival.date) };
      }
      if (p.shipment) {
        var s = palletById[p.shipment], at = s && (s.state === 'on the water' || s.state === 'arriving' || s.state === 'arrived') ? 'at sea' : s && s.to_port ? 'to port ' + short(s.to_port) : '';
        return { short: 'Pallet ' + p.shipment, where: 'Pallet ' + p.shipment + (at ? ' · ' + at : '') };
      }
      if (p.batches.length) return { short: p.emptied ? 'Used' : 'Partly used', where: p.emptied ? 'Used in ' + p.batches.join(', ') : 'Partly used' };
      return { short: 'Packed', where: 'Packed' };
    }
    packs.forEach(function (p) {
      packById[p.id] = p;
      var n = node('package', p.id, true), place = placeOf(p);
      n.date = p.pack_date; n.lbs = p.lbs; n.unit = ''; n.detail = p.contents; n.place = place.short; n.where = place.where;
      n.pallet = p['for'] === 'Local use' ? '' : p.shipment; n.shells = isShells(p.contents);
      if (n.shells) n.tags.push('Shells');
      var rid = p.roast || roastOfPackage(p.id);
      if (rid) { roastFrom(rid); edge(node('roast', rid, false), n, 1, p.lbs); } else n.note = 'No roast recorded';
    });

    // Batches, packages → batches (lbs used over the batch's nibs; shells left out, as the story)
    var bInfo = map(), scores = map();
    (M && M.batches ? M.batches(tabs) : []).forEach(function (b) { bInfo[b.id] = b; });
    try { (M && M.batchScores ? M.batchScores(tabs) : []).forEach(function (s) { scores[s.id] = s; }); } catch (e) { /* tasting notes that cannot be read: no flags */ }
    (tabs['Batches'] || []).forEach(function (r) {
      var id = str(r['Batch ID']); if (!id) return;
      var n = node('batch', id, true), b = bInfo[id] || {}, s = scores[id];
      n.date = str(r['Start date']).slice(0, 10); n.detail = b.recipe || b.destination || '';
      n.lbs = b.finished && b.output_lbs != null ? b.output_lbs : b.in_lbs != null ? b.in_lbs : null; n.unit = b.finished && b.output_lbs != null ? 'made' : 'in';
      n.where = b.finished ? 'Finished' + (b.output_units != null ? ' · ' + b.output_units.toLocaleString('en-US') + ' pieces' : '') : 'In progress';
      if (s) { if (s.off) n.flags.push({ tone: 'bad', text: 'Off', full: 'Something off' }); if (s.off_before) n.flags.push({ tone: 'warn', text: 'Off before', full: 'Off before making' }); if (s.arrival_problems) n.flags.push({ tone: 'warn', text: 'Arrival', full: 'Arrival not OK' }); }
    });
    var used = map(); // batch → {package → used lbs}, rounded as batchChain rounds
    (tabs['Batch inputs'] || []).forEach(function (x) {
      var bid = str(x['Batch ID']), pid = str(x['Package ID']);
      if (!bid || !pid) return;
      var u = used[bid] = used[bid] || map(); u[pid] = r1((u[pid] || 0) + (num(x['Lbs used']) || 0));
      if (!nodes[keyOf('batch', bid)]) node('batch', bid, false);
    });
    Object.keys(used).forEach(function (bid) {
      var bn = node('batch', bid, false), u = used[bid], nib = 0, list = Object.keys(u);
      var shellsOf = function (pid) { var p = packById[pid]; return !!p && isShells(p.contents); };
      list.forEach(function (pid) { if (!shellsOf(pid)) nib += u[pid]; });
      list.forEach(function (pid) {
        var pn = nodes[keyOf('package', pid)];
        if (!pn) { // a package not in the records: its roast from its number, as the story does
          pn = node('package', pid, false);
          var rid = roastOfPackage(pid);
          if (rid) { roastFrom(rid); edge(node('roast', rid, false), pn, 1, null); }
        }
        edge(pn, bn, shellsOf(pid) ? 0 : nib > 0 ? u[pid] / nib : null, u[pid]);
      });
      if (bn.lbs == null && nib) { bn.lbs = r1(nib); bn.unit = 'in'; }
    });

    // the lines each node shows under its ID (the diagram) and its words when not in the records
    Object.keys(nodes).forEach(function (k) {
      var n = nodes[k], wt = n.lbs != null ? lbsText(n.lbs) + (n.unit ? ' ' + n.unit : '') : '';
      if (!n.found) { n.lines = ['Not in the records']; n.where = n.where || ''; return; }
      if (n.kind === 'delivery') n.lines = [n.farm || 'No farm recorded', [short(n.date), wt].filter(Boolean).join(' · ')];
      else if (n.kind === 'package') n.lines = [[wt, n.detail].filter(Boolean).join(' · '), n.place];
      else if (n.kind === 'batch') n.lines = [[short(n.date), n.detail].filter(Boolean).join(' · '), n.where];
      else n.lines = [[short(n.date), wt].filter(Boolean).join(' · ')];
      if (n.note) n.lines.push(n.note);
      n.lines = n.lines.filter(Boolean);
    });
    return { nodes: nodes, ins: ins, outs: outs, pallets: palletById };
  }

  /**
   * The trace of one lot. opts: {today: 'YYYY-MM-DD' (a pallet's "at sea"), graph (from graph(), to reuse across calls)}.
   * Returns:
   *   kind, id, found (the picked lot is in the records), title ("Delivery I031"), picked: [node keys] (a pallet: its packages),
   *   nodes: [{key, kind, id, side ('picked' | 'up' | 'down'), found, date, lbs, unit, detail, where, lines [], tags [], flags [{tone, text, full}],
   *           note, share (0-1 or null), pct, share_text ('≈ 39%', '100%', ''), stage (0-4), onPath: true}] in stage order, then ID as text,
   *   edges: [{from, to, lbs}] between nodes on the path,
   *   others: {node key: [nodes]}: inputs of a node downstream that are not on the path (other deliveries into the ferment, other
   *           ferments into a mixed roast, other packages into a batch), each with share: its part of that node,
   *   counts: {farm, delivery, ferment, roast, package, batch} (not counting the picked lot itself; a pallet's packages do count),
   *   count_line: "1 ferment · 2 roasts · 6 packages · 3 batches", pallet (a pallet picked: {id, to_port, left_port, state, n, lbs}).
   */
  function trace(tabs, kind, id, opts) {
    opts = opts || {}; kind = str(kind).toLowerCase(); id = kind === 'farm' ? str(id) : str(id).trim(); // a farm's name exactly as written
    if (KINDS.indexOf(kind) < 0 && kind !== 'farm') throw new Error('Unknown kind: ' + kind);
    var g = opts.graph || graph(tabs, opts), ins = g.ins, outs = g.outs, nodes = map();
    for (var gk in g.nodes) nodes[gk] = g.nodes[gk]; // a lot not in the records is added here only, so a shared graph stays as read
    var picked = [], pallet = null, found;
    if (kind === 'pallet') {
      pallet = g.pallets[id] || null; found = !!pallet;
      Object.keys(nodes).forEach(function (k) { var n = nodes[k]; if (n.kind === 'package' && n.found && n.pallet === id) picked.push(k); });
      picked.sort(function (a, b) { return natCmp(nodes[a].id, nodes[b].id); });
    } else if (kind === 'farm') { // app 1.42.0: a farm is its deliveries (of one season with opts.season), as a pallet is its packages
      var season = opts.season && opts.season !== 'all' ? str(opts.season) : '';
      found = false;
      Object.keys(nodes).forEach(function (k) {
        var n = nodes[k];
        if (n.kind !== 'delivery' || !n.found || n.farm !== id) return;
        found = true;
        if (!season || seasonOfFerment(n.ferment) === season) picked.push(k);
      });
      picked.sort(function (a, b) { return natCmp(nodes[a].id, nodes[b].id); });
    } else {
      var pk = keyOf(kind, id);
      found = !!(nodes[pk] && nodes[pk].found);
      if (!nodes[pk]) nodes[pk] = { key: pk, kind: kind, id: id, found: false, date: '', lbs: null, unit: '', detail: '', where: '', tags: [], flags: [], note: '', lines: ['Not in the records'] };
      picked.push(pk);
    }
    var isPicked = map(); picked.forEach(function (k) { isPicked[k] = 1; });

    // walk both ways (the stages only ever go forward, so this cannot loop; the seen map keeps it so whatever the data says)
    function walk(start, next, endOf) {
      var seen = map(), todo = start.slice();
      while (todo.length) {
        var k = todo.shift();
        (next[k] || []).forEach(function (e) { var o = e[endOf]; if (!seen[o] && !isPicked[o]) { seen[o] = 1; todo.push(o); } });
      }
      return seen;
    }
    var up = walk(picked, ins, 'from'), down = walk(picked, outs, 'to');
    Object.keys(up).forEach(function (k) { if (down[k]) delete up[k]; }); // cannot happen with five stages in order: a node is one side only
    var stage = function (k) { return STAGES.indexOf(nodes[k].kind); };
    var byStage = function (a, b) { return stage(a) - stage(b) || natCmp(nodes[a].id, nodes[b].id); };

    // downstream: the part of each node that came from the picked lot (column by column, left to right)
    var share = map(), base = map();
    if (kind === 'pallet') { // the pallet's packages make up the lot, each by its lbs (shells left out)
      var tot = 0; picked.forEach(function (k) { if (!nodes[k].shells) tot += nodes[k].lbs || 0; });
      picked.forEach(function (k) { base[k] = nodes[k].shells ? null : tot > 0 && nodes[k].lbs != null ? nodes[k].lbs / tot : null; });
    } else picked.forEach(function (k) { base[k] = 1; });
    picked.forEach(function (k) { share[k] = 1; });
    Object.keys(down).sort(byStage).forEach(function (k) {
      var s = 0, unknown = false, any = false;
      (ins[k] || []).forEach(function (e) {
        if (!(isPicked[e.from] || down[e.from])) return;
        if (nodes[e.from].shells) return; // shells carry no share
        any = true;
        if (e.w == null || share[e.from] == null) unknown = true; else s += e.w * share[e.from];
      });
      share[k] = unknown || !any || nodes[k].shells ? null : s;
    });
    // upstream: the part of the picked lot each node supplied (right to left)
    var frac = map();
    picked.forEach(function (k) { frac[k] = base[k]; });
    Object.keys(up).sort(byStage).reverse().forEach(function (k) {
      var s = 0, unknown = false, any = false;
      (outs[k] || []).forEach(function (e) {
        if (!(isPicked[e.to] || up[e.to])) return;
        if (nodes[e.to].shells) return;
        any = true;
        if (e.w == null || frac[e.to] == null) unknown = true; else s += e.w * frac[e.to];
      });
      frac[k] = unknown || !any ? null : s;
    });

    var onPath = function (k) { return isPicked[k] || up[k] || down[k]; };
    var out = function (k, side, sh) {
      var n = nodes[k], o = {};
      for (var p in n) o[p] = Array.isArray(n[p]) ? n[p].slice() : n[p];
      o.side = side; o.stage = STAGES.indexOf(n.kind); o.onPath = true;
      o.share = sh == null ? null : sh; o.pct = pct(o.share); o.share_text = side === 'picked' ? '' : shareText(o.share);
      if (n.shells) { o.share = null; o.pct = null; o.share_text = ''; }
      return o;
    };
    var many = kind === 'pallet' || kind === 'farm'; // the lot is several records: each is a link, and each counts
    var list = picked.map(function (k) { return out(k, 'picked', kind === 'pallet' ? base[k] : null); })
      .concat(Object.keys(up).map(function (k) { return out(k, 'up', frac[k]); }), Object.keys(down).map(function (k) { return out(k, 'down', share[k]); }));
    list.sort(function (a, b) { return a.stage - b.stage || natCmp(a.id, b.id); });

    var edges = [], others = map();
    list.forEach(function (n) {
      (outs[n.key] || []).forEach(function (e) { if (onPath(e.to)) edges.push({ from: e.from, to: e.to, lbs: e.lbs == null ? null : r1(e.lbs) }); });
      if (n.side !== 'down') return;
      var off = (ins[n.key] || []).filter(function (e) { return !onPath(e.from); }).map(function (e) {
        var o = out(e.from, 'other', e.w); o.onPath = false; o.share_text = shareText(o.share); return o;
      }).sort(function (a, b) { return natCmp(a.id, b.id); });
      if (off.length) others[n.key] = off;
    });

    var counts = { farm: 0, delivery: 0, ferment: 0, roast: 0, package: 0, batch: 0 }, farms = map();
    list.forEach(function (n) {
      if (n.side === 'picked' && !many) return;
      counts[n.kind]++;
      if (n.kind === 'delivery' && n.side === 'up' && n.farm) farms[n.farm] = 1;
    });
    counts.farm = Object.keys(farms).length;
    var line = ['farm'].concat(STAGES).filter(function (k) { return counts[k]; }).map(function (k) { return plural(counts[k], k); }).join(' · ');
    var pn = many ? null : nodes[picked[0]];
    return {
      kind: kind, id: id, found: found, title: WORD[kind] + ' ' + id, word: WORD[kind], many: many,
      sub: pn && pn.found ? (pn.kind === 'delivery' ? [pn.farm, short(pn.date), pn.lbs != null ? lbsText(pn.lbs) + ' wet' : ''] : [short(pn.date), pn.detail]).filter(Boolean).join(' · ') : '',
      picked: picked, nodes: list, edges: edges, others: others, counts: counts, count_line: line,
      pallet: pallet ? { id: pallet.id, to_port: pallet.to_port, left_port: pallet.left_port, state: pallet.state, n: pallet.n, lbs: pallet.lbs } : null,
    };
  }

  /**
   * Which kinds have any records (the picker offers only these). {delivery: n, ferment: n, roast: n, package: n, pallet: n, batch: n}.
   */
  function kindCounts(tabs) {
    tabs = tabs || {};
    var n = function (tab, col) { var seen = map(), c = 0; (tabs[tab] || []).forEach(function (r) { var v = str(r[col]); if (v && !seen[v]) { seen[v] = 1; c++; } }); return c; };
    return { delivery: n('Intakes', 'Intake ID'), ferment: n('Ferments', 'Ferment ID'), roast: n('Roasts', 'Roast ID'), package: n('Packages', 'Package ID'), pallet: n('Shipments', 'Shipment ID'), batch: n('Batches', 'Batch ID') };
  }

  /**
   * The recall list: every lot the picked lot went into (or, with dir 'up', came from), in stage order then ID as text:
   * [{kind, word, id, date, detail, where, lbs, share, share_text, found}]. What the card's List shows and prints.
   */
  function recallList(t, dir) {
    var side = dir === 'up' ? 'up' : 'down';
    return t.nodes.filter(function (n) { return n.side === side || (side === 'down' && n.side === 'picked' && t.kind === 'pallet'); }).map(function (n) {
      return { key: n.key, kind: n.kind, word: WORD[n.kind], id: n.id, date: n.date, detail: n.found ? n.detail : 'Not in the records', where: n.where, lbs: n.lbs, share: n.share, share_text: n.share_text, found: n.found, flags: n.flags, tags: n.tags, side: n.side };
    });
  }

  /*
   * Trace's search (app 1.42.0, TRACE-2 3.2). searchIndex is built once per drawing from a graph (graph(), the same nodes the Trace
   * card draws), and find() filters it as the person types, so nothing is read from the tabs per keystroke.
   *   searchIndex(tabs, g, opts) → [{kind ('farm' | 'delivery' | 'ferment' | 'roast' | 'package' | 'pallet' | 'batch'), id, words: [the
   *     texts it is found by, in small letters: its ID; a delivery's farm and receipt number; a farm's name], exact: [the texts that
   *     match it exactly: the ID or the farm's name; a delivery's receipt number], line (the words under it), side (on the right),
   *     receipt}]. opts: {receipt: receipt.js (CH_RECEIPT), compare (the order of an entry's Intake IDs: the admin pages' compareId)}.
   *     A receipt number is receipt.js number(): the entry's first six characters, "-", the delivery's place among that entry's
   *     deliveries in Intake ID order (receipt-page.js receiptNo, the same rule).
   *   find(index, q, opts) → {q, total, exact: [entries that match exactly], groups: [{kind, word ('Farms'…), items}]}: groups in the
   *     order of the chain; in each, exact matches first, then those that start with what was typed, then the ID as text (2.1 before
   *     2.10). opts.kindOn(kind) leaves a kind out. Capitals do not matter; any part of a word matches; IDs are text.
   * No money column is read.
   */
  var GROUPS = ['farm', 'delivery', 'ferment', 'roast', 'package', 'pallet', 'batch'];
  var GROUP_WORD = { farm: 'Farms', delivery: 'Deliveries', ferment: 'Ferments', roast: 'Roasts', package: 'Packages', pallet: 'Pallets', batch: 'Batches' };
  function low(v) { return str(v).trim().toLowerCase(); }
  function searchIndex(tabs, g, opts) {
    tabs = tabs || {}; opts = opts || {};
    var R = opts.receipt || null, cmp = opts.compare || natCmp, receiptOf = map();
    if (R && R.number) {
      var byEntry = map();
      (tabs['Intakes'] || []).forEach(function (r) { var e = str(r['Source entry']).trim(), i = str(r['Intake ID']); if (e && i) (byEntry[e] = byEntry[e] || []).push(i); });
      Object.keys(byEntry).forEach(function (e) { byEntry[e].sort(cmp).forEach(function (i, k) { var no = R.number(e, k + 1); if (no && !receiptOf[i]) receiptOf[i] = no; }); });
    }
    var out = [], farms = map(), farmList = [];
    var nodes = g.nodes;
    Object.keys(nodes).forEach(function (k) {
      var n = nodes[k];
      if (!n.found || n.no_id || n.kind === 'pallet') return;
      var e = { kind: n.kind, id: n.id, words: [low(n.id)], exact: [low(n.id)], line: '', side: n.where || '', receipt: '' };
      var wt = n.lbs != null ? lbsText(n.lbs) + (n.unit ? ' ' + n.unit : '') : '';
      if (n.kind === 'delivery') {
        e.line = [short(n.date), n.farm, wt].filter(Boolean).join(' · ');
        e.side = n.ferment ? 'Ferment ' + n.ferment : '';
        if (n.farm) {
          e.words.push(low(n.farm));
          var fk = n.farm, fm = farms[fk];
          if (!fm) { fm = farms[fk] = { name: fk, deliveries: 0, ferments: map() }; farmList.push(fm); }
          fm.deliveries++; if (n.ferment) fm.ferments[n.ferment] = 1;
        }
        if (receiptOf[n.id]) { e.receipt = receiptOf[n.id]; e.words.push(low(e.receipt)); e.exact.push(low(e.receipt)); }
      } else if (n.kind === 'ferment') e.line = [short(n.date), n.detail, wt].filter(Boolean).join(' · ');
      else e.line = (n.lines || [])[0] || ''; // its first line (date, weight, what it is); where it is now goes on the right
      out.push(e);
    });
    Object.keys(g.pallets || {}).forEach(function (id) {
      var p = g.pallets[id];
      out.push({ kind: 'pallet', id: id, words: [low(id)], exact: [low(id)], line: [p.to_port ? 'To port ' + short(p.to_port) : '', plural(p.n || 0, 'package'), p.lbs ? lbsText(p.lbs) : ''].filter(Boolean).join(' · '), side: '', state: p.state, receipt: '' });
    });
    farmList.forEach(function (f) {
      var nf = Object.keys(f.ferments).length;
      out.push({ kind: 'farm', id: f.name, words: [low(f.name)], exact: [low(f.name)], line: plural(f.deliveries, 'delivery') + (nf ? ' · ' + plural(nf, 'ferment') : ''), side: '', receipt: '' });
    });
    return out;
  }
  function find(index, q, opts) {
    opts = opts || {}; q = low(q);
    var res = { q: q, total: 0, exact: [], groups: [] };
    if (!q) return res;
    var by = map();
    (index || []).forEach(function (e) {
      if (opts.kindOn && opts.kindOn(e.kind) === false) return;
      var rank = -1;
      e.words.forEach(function (w) { var at = w.indexOf(q); if (at < 0) return; var r = e.exact.indexOf(w) >= 0 && w === q ? 0 : at === 0 ? 1 : 2; if (rank < 0 || r < rank) rank = r; });
      if (rank < 0) return;
      (by[e.kind] = by[e.kind] || []).push({ e: e, rank: rank });
      if (rank === 0) res.exact.push(e);
    });
    GROUPS.forEach(function (k) {
      var l = by[k];
      if (!l) return;
      l.sort(function (a, b) { return a.rank - b.rank || natCmp(a.e.id, b.e.id); });
      res.groups.push({ kind: k, word: GROUP_WORD[k], items: l.map(function (x) { return x.e; }) });
      res.total += l.length;
    });
    return res;
  }

  var api = { trace: trace, graph: graph, recallList: recallList, kindCounts: kindCounts, searchIndex: searchIndex, find: find, GROUPS: GROUPS, GROUP_WORD: GROUP_WORD, shareText: shareText, KINDS: KINDS, STAGES: STAGES, AREA: AREA, WORD: WORD, PLURAL: PLURAL };
  root.CH_TRACE_MODEL = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
