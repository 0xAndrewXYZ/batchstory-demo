/*
 * Help page: one view at a time, drawn from help-content.js. Nothing is read from the Sheet.
 *   help.html                  the sections
 *   help.html#section/<id>     one section: its topics
 *   help.html#<article id>     one article (an old id is redirected through CH_HELP.aliases)
 *   help.html#search/<words>   search results
 * Every view sets the page title (h1), so there are three levels at most: the title, a sub-heading, a small label.
 */
(function () {
  'use strict';
  var H = window.CH_HELP, C = window.CH_CONFIG || {}, A = window.CH_ADMIN || {};
  if (!H) return;
  var $ = function (id) { return document.getElementById(id); };
  function mk(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function icon(name, size) { return A.icon ? A.icon(name, size || 16) : null; }
  function add(parent, kids) { kids.forEach(function (k) { if (k) parent.appendChild(k); }); return parent; }

  var col = $('help-col'), list = $('help-list'), q = $('help-q'), h1 = $('help-h1'), sub = $('help-sub'), crumb = $('help-crumb');
  var BASE_TITLE = document.title;
  var fieldGuide = H.find('field-guide');
  var contactTo = ''; // the company's Batchstory address, once read (never kept in these files)

  function section(id) { return H.sections.filter(function (s) { return s.id === id; })[0] || null; }
  function fieldArticle(id) { return H.field.filter(function (a) { return a.id === id; })[0] || null; }
  function words(text) { return String(text || '').toLowerCase().split(/\s+/).filter(Boolean); }

  /* ---------- the route ---------- */
  function route() {
    var h = String(location.hash || '').slice(1);
    try { h = decodeURIComponent(h); } catch (e) { /* a broken address: the sections */ }
    if (!h) return { view: 'home' };
    if (h.indexOf('section/') === 0) { var s = section(h.slice(8)); return s ? { view: 'section', section: s } : { view: 'home', missing: true }; }
    if (h.indexOf('search/') === 0) return words(h.slice(7)).length ? { view: 'search', q: h.slice(7) } : { view: 'home' };
    var a = H.find(h);
    if (a) {
      if (a.id !== h) { try { history.replaceState(null, '', '#' + a.id); } catch (e) { /* a file page */ } } // an old id: the address is put right
      return { view: 'article', article: a, section: section(a.section) };
    }
    var f = fieldArticle(h);
    if (f && fieldGuide) return { view: 'article', article: f, section: section(fieldGuide.section), parent: fieldGuide };
    return { view: 'home', missing: true };
  }

  /* ---------- pieces ---------- */
  /** A list of rows in one box: [{href, title, summary, meta}] */
  function rows(items, label) {
    var ul = mk('ul', 'help-rows'); if (label) ul.setAttribute('aria-label', label);
    items.forEach(function (it) {
      var a = mk('a', 'help-row'); a.href = it.href;
      var t = mk('span', 'help-row-t');
      t.appendChild(mk('span', 'help-row-title', it.title));
      if (it.summaryNode) t.appendChild(it.summaryNode); else if (it.summary) t.appendChild(mk('span', 'help-row-sum', it.summary));
      add(a, [t, it.meta ? mk('span', 'help-row-meta', it.meta) : mk('span', 'help-row-meta', ''), icon('chevron-right', 16)]);
      var li = mk('li'); li.appendChild(a); ul.appendChild(li);
    });
    return ul;
  }
  function crumbs(parts) { // [{text, href}] ; the last one is where the reader is
    crumb.replaceChildren();
    crumb.hidden = !parts.length;
    parts.forEach(function (p, i) {
      if (i) crumb.appendChild(icon('chevron-right', 14) || document.createTextNode('›'));
      if (p.href) { var a = mk('a', '', p.text); a.href = p.href; crumb.appendChild(a); } else { var s = mk('span', '', p.text); s.setAttribute('aria-current', 'page'); crumb.appendChild(s); }
    });
  }
  function head(title, summary) {
    h1.textContent = title;
    sub.textContent = summary || ''; sub.hidden = !summary;
    document.title = title === 'Help' ? BASE_TITLE : title + ' · ' + BASE_TITLE;
  }
  function topics(n) { return n === 1 ? '1 topic' : n + ' topics'; }

  /* ---------- the list beside the page: sections in small capitals, the open one with its topics ---------- */
  var navBuilt = false;
  function nav(r) {
    if (!navBuilt) {
      navBuilt = true;
      H.sections.forEach(function (s) {
        var box = mk('div', 'help-group'); box.setAttribute('data-section', s.id);
        var g = mk('a', 'help-g'); g.href = '#section/' + s.id; g.id = 'help-g-' + s.id;
        add(g, [mk('span', '', s.title), icon('chevron-right', 14)]);
        var ul = mk('ul'); ul.setAttribute('aria-labelledby', g.id);
        H.inSection(s.id).forEach(function (a) { var li = mk('li'), l = mk('a', '', a.title); l.href = '#' + a.id; li.appendChild(l); ul.appendChild(li); });
        add(box, [g, ul]); list.appendChild(box);
      });
    }
    var openId = r.section ? r.section.id : '', here = r.view === 'article' ? '#' + (r.parent || r.article).id : r.view === 'section' ? '#section/' + openId : '';
    Array.prototype.slice.call(list.querySelectorAll('.help-group')).forEach(function (box) {
      var open = box.getAttribute('data-section') === openId;
      box.classList.toggle('is-open', open);
      box.querySelector('.help-g').setAttribute('aria-expanded', open ? 'true' : 'false');
      box.querySelector('ul').hidden = !open;
    });
    Array.prototype.slice.call(list.querySelectorAll('a')).forEach(function (a) {
      if (here && a.getAttribute('href') === here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  /* ---------- the views ---------- */
  function home(r) {
    crumbs([]); head('Help', 'Guides and reference.');
    if (r.missing) { var n = mk('div', 'notice info'), b = mk('div', 'notice-body'); b.appendChild(mk('p', '', 'That topic is no longer available. Choose a section, or search.')); n.appendChild(b); col.appendChild(n); }
    col.appendChild(rows(H.sections.map(function (s) {
      return { href: '#section/' + s.id, title: s.title, summary: s.summary, meta: topics(H.inSection(s.id).length) };
    }), 'Sections'));
  }
  function sectionView(r) {
    var s = r.section;
    crumbs([{ text: 'Help', href: '#' }, { text: s.title }]); head(s.title, s.summary);
    col.appendChild(rows(H.inSection(s.id).map(function (a) { return { href: '#' + a.id, title: a.title, summary: a.summary }; }), s.title));
  }
  function articleView(r) {
    var a = r.article, s = r.section, parts = [{ text: 'Help', href: '#' }];
    if (s) parts.push({ text: s.title, href: '#section/' + s.id });
    if (r.parent) parts.push({ text: r.parent.title, href: '#' + r.parent.id });
    parts.push({ text: a.title });
    crumbs(parts); head(a.title, a.summary);
    var art = mk('article', 'help-art'); art.id = a.id;
    H.body(a, mk, { contact: C.contact, h: 'h2' }).forEach(function (n) { art.appendChild(n); });
    col.appendChild(art);
    if (a === fieldGuide) { // the topics the field app shows, for an admin to read
      col.appendChild(mk('h2', 'help-label', 'Topics in the field app'));
      col.appendChild(rows(H.field.map(function (f) { return { href: '#' + f.id, title: f.title, summary: f.summary }; }), 'Topics in the field app'));
    }
    var rel = (a.related || []).map(H.find).filter(Boolean);
    if (rel.length) {
      var box = mk('nav', 'help-related'); box.setAttribute('aria-labelledby', 'help-related-h');
      var lab = mk('h2', 'help-label', 'Related'); lab.id = 'help-related-h';
      var ul = mk('ul');
      rel.forEach(function (x) { var li = mk('li'), l = mk('a', '', x.title); l.href = '#' + x.id; li.appendChild(l); ul.appendChild(li); });
      add(box, [lab, ul]); col.appendChild(box);
    }
    if (s && !r.parent) { // back to the section, for a reader at the foot of the article
      var back = mk('a', 'btn btn-secondary btn-sm help-back'); back.href = '#section/' + s.id;
      add(back, [icon('chevron-left', 16), document.createTextNode(s.title)]);
      col.appendChild(back);
    }
    contact();
  }

  /** A short piece of the article around the first searched word, with every searched word marked. */
  function snippet(text, ws) {
    var low = text.toLowerCase(), at = -1;
    ws.forEach(function (w) { var i = low.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; });
    var from = Math.max(0, at - 50), to = Math.min(text.length, from + 150);
    if (from > 0) { var sp = text.indexOf(' ', from); if (sp > 0 && sp < at) from = sp + 1; }
    if (to < text.length) { var ep = text.lastIndexOf(' ', to); if (ep > at) to = ep; }
    var piece = (from > 0 ? '… ' : '') + text.slice(from, to) + (to < text.length ? ' …' : ''), out = mk('span', 'help-row-sum'), lowP = piece.toLowerCase(), pos = 0;
    while (pos < piece.length) {
      var next = -1, len = 0;
      ws.forEach(function (w) { var i = lowP.indexOf(w, pos); if (i >= 0 && (next < 0 || i < next)) { next = i; len = w.length; } });
      if (next < 0) { out.appendChild(document.createTextNode(piece.slice(pos))); break; }
      if (next > pos) out.appendChild(document.createTextNode(piece.slice(pos, next)));
      out.appendChild(mk('mark', '', piece.slice(next, next + len)));
      pos = next + len;
    }
    return out;
  }
  var index = null;
  function searchView(r) {
    var ws = words(r.q);
    if (!index) index = H.articles.map(function (a) { var s = section(a.section); return { a: a, s: s, title: a.title.toLowerCase(), sum: (a.summary || '').toLowerCase(), text: H.plain(a), low: H.plain(a).toLowerCase() }; });
    var hits = index.filter(function (x) { return ws.every(function (w) { return x.low.indexOf(w) >= 0; }); }).map(function (x) {
      var score = 0; ws.forEach(function (w) { score += x.title.indexOf(w) >= 0 ? 4 : x.sum.indexOf(w) >= 0 ? 2 : 1; });
      return { x: x, score: score };
    }).sort(function (p, n) { return n.score - p.score; });
    crumbs([{ text: 'Help', href: '#' }, { text: 'Search' }]);
    head('Search results', hits.length ? (hits.length === 1 ? '1 result' : hits.length + ' results') + ' for “' + r.q + '”' : '');
    if (!hits.length) {
      var e = A.ui && A.ui.empty ? A.ui.empty('No results for “' + r.q + '”', 'Try a different word, or choose a section.') : mk('p', 'note', 'No results.');
      e.id = 'help-none'; e.setAttribute('role', 'status'); col.appendChild(e);
      return;
    }
    col.appendChild(rows(hits.map(function (h) {
      var body = h.x.text.slice(h.x.a.title.length + 1);
      return { href: '#' + h.x.a.id, title: h.x.a.title, meta: h.x.s ? h.x.s.title : '', summaryNode: snippet(body, ws) };
    }), 'Search results'));
  }

  /** "Contact Batchstory": a button when the company has been given an address (the settings read, signed-in admins only). */
  function contact() {
    var p = $('help-contact');
    if (!p || !contactTo) return;
    var a = mk('a', 'btn btn-secondary btn-sm', 'Contact Batchstory'); a.id = 'help-contact-link'; a.href = 'mailto:' + contactTo;
    p.replaceChildren(a);
  }
  (function () {
    var cred = null;
    try { cred = JSON.parse(localStorage.getItem('ch.admin') || 'null'); } catch (e) { cred = null; }
    if (!cred || !cred.url || !cred.key || !cred.session || !C.read) return;
    C.read(cred.url, cred.key, 'settings').then(function (r) { return r.json(); }).then(function (j) {
      var to = String((j && j.ok && j.batchstory_contact) || '').trim();
      if (!/^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(to)) return; // only a plain address ever becomes a link
      contactTo = to; contact();
    }).catch(function () { /* the words stay */ });
  })();

  /* ---------- drawing ---------- */
  var first = true;
  function draw() {
    var r = route();
    col.replaceChildren();
    document.body.setAttribute('data-help-view', r.view);
    if (r.view === 'section') sectionView(r); else if (r.view === 'article') articleView(r); else if (r.view === 'search') searchView(r); else home(r);
    nav(r);
    if (r.view !== 'search') q.value = ''; // also after Back from a search while the box has focus: no old words in it
    if (r.view === 'search' && document.activeElement !== q) q.value = r.q;
    if (!first) { // a new view starts at its top, and a keyboard or screen-reader user lands on its title
      window.scrollTo(0, 0);
      if (document.activeElement !== q) h1.focus({ preventScroll: true });
    }
    first = false;
  }
  window.addEventListener('hashchange', draw);

  // Search: results replace the page while there are words; typing does not fill the Back list, opening a result does.
  var before = null; // where the reader was before searching
  q.addEventListener('input', function () {
    var v = q.value.replace(/\s+/g, ' ').replace(/^ /, '');
    var searching = String(location.hash).indexOf('#search/') === 0;
    if (v.trim()) {
      if (!searching) { before = location.hash; try { history.pushState(null, '', '#search/' + encodeURIComponent(v.trim())); } catch (e) { location.hash = 'search/' + encodeURIComponent(v.trim()); return; } }
      else { try { history.replaceState(null, '', '#search/' + encodeURIComponent(v.trim())); } catch (e) { /* a file page */ } }
    } else if (searching) {
      try { history.replaceState(null, '', before || location.pathname + location.search); } catch (e) { /* a file page */ }
    }
    draw();
  });
  q.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && q.value) { q.value = ''; q.dispatchEvent(new Event('input')); } });

  // the sidebar's Help row is this page
  var mark = function () { var l = $('help-link'); if (l) l.setAttribute('aria-current', 'page'); };
  mark(); setTimeout(mark, 0); window.addEventListener('load', mark);
  draw();
})();
