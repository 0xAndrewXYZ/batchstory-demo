/*
 * The first page of a scanned PDF, as a picture (P4-B part 3, app 1.41.0). No library: a scanner (or a phone's scanning app)
 * stores each page of a PDF as one picture, so the page is that picture. This file finds the FIRST page (the page tree from the
 * catalog, object streams included), takes the largest picture drawn on it (an image XObject, or one inside a form XObject),
 * and gives it back:
 *   - JPEG (DCTDecode, also after FlateDecode): the bytes as they are;
 *   - a plain picture (FlateDecode; grey, RGB or ICC-based with 1 or 3 colours; 8 bits, or 1 bit grey; PNG predictors): the
 *     pixels, decompressed with the browser's own DecompressionStream('deflate').
 * Anything else is refused, never guessed: no picture on the first page (a PDF a program made), JBIG2, CCITT fax, JPEG 2000,
 * other colour spaces, a protected (encrypted) PDF, a damaged one, more than CAP bytes. Pure parsing (extract) is tested in
 * Node (tests/pdfpage.test.js); firstPage() draws the result on a canvas the right way up (/Rotate) and makes a JPEG for
 * scan.js, which then treats it as a photo. Every value from the file is data: nothing in it is run or shown as markup.
 * Why not pdf.js or sending the PDF to the reader: handbook/decisions.md (1.41.0).
 */
(function (root) {
  'use strict';
  var CAP = 20 * 1024 * 1024, MAX_OBJECTS = 200000, MAX_PIXELS = 60e6;
  var MAX_DEPTH = 24; // arrays and dictionaries inside each other (real files: under 10)
  var DAMAGED = 4096; // CI fix: what a damaged object costs the budget besides its own reading (a real file has few; a crafted one, thousands)
  var OBJSTM_MAX = 10 * 1024 * 1024, OBJSTM_TOTAL = 20 * 1024 * 1024, JPEG_MAX = 32 * 1024 * 1024, STRING_MAX = 65536, TIMEOUT_MS = 10000;
  function fail(code) { var e = new Error(code); e.code = code; return e; }
  /*
   * Review M1 (1.41.0): a work budget, so a crafted file can never keep the page busy for long. Every character the reader of
   * values looks at and every value it reads is counted; past about 4 times the file's size (and 2 million) the PDF is refused ('broken').
   * Set by extract for its own run (in its own Worker in the browser, one at a time).
   */
  var BUDGET = { left: Infinity };
  var LAST = null; // the last run's budget (tests: what was spent stays within it, whatever the machine's speed)
  function spend(n) { if ((BUDGET.left -= n) < 0) throw SPENT; }
  // One error object each, made once: a crafted file can make the value reader fail hundreds of thousands of times, and a new
  // Error (with its stack) each time was most of that time (final check: deep arrays repeated, now well under 2 s)
  var BAD = fail('broken'), SPENT = fail('budget'); // 'budget' is never swallowed as "one damaged object"; extract answers 'broken'

  /* ---------- bytes ---------- */
  function latin1(u8) {
    var out = '', step = 8192;
    for (var i = 0; i < u8.length; i += step) out += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + step)));
    return out;
  }
  /**
   * Review M2: Flate, read piece by piece and stopped past `limit` bytes (a decompression bomb is refused as 'too_big' with
   * only about `limit` bytes ever held), never all at once.
   */
  function inflate(u8, limit) {
    if (typeof DecompressionStream !== 'function') return Promise.reject(fail('unsupported'));
    var ds = new DecompressionStream('deflate');
    var w = ds.writable.getWriter();
    w.write(u8).catch(function () {}); w.close().catch(function () {});
    var reader = ds.readable.getReader(), parts = [], total = 0;
    function next() {
      return reader.read().then(function (r) {
        if (r.done) {
          var out = new Uint8Array(total), at = 0;
          parts.forEach(function (x) { out.set(x, at); at += x.length; });
          return out;
        }
        total += r.value.length;
        if (total > limit) { reader.cancel().catch(function () {}); parts = null; throw fail('too_big'); }
        parts.push(r.value);
        return next();
      });
    }
    return next().catch(function (e) { throw e && e.code ? e : fail('broken'); });
  }

  /* ---------- a small reader of PDF values ---------- */
  var WS = /[\x00\t\n\f\r ]/, DELIM = /[()<>\[\]{}\/%]/;
  // CI fix: white space and comments between values, and a single word or name, end within STRING_MAX characters, so one
  // charge never goes past the budget by more than that (a name in a real PDF is under 128 characters)
  function skip(s, p) {
    var p0 = p, end = Math.min(s.length, p + STRING_MAX);
    for (;;) {
      while (p < end && WS.test(s[p])) p++;
      if (p >= end && end < s.length) { spend(p - p0 + 1); throw BAD; }
      if (s[p] !== '%') { spend(p - p0 + 1); return p; }
      while (p < end && s[p] !== '\n' && s[p] !== '\r') p++;
    }
  }
  function word(s, p) {
    var q = p, end = Math.min(s.length, p + STRING_MAX);
    while (q < end && !WS.test(s[q]) && !DELIM.test(s[q])) q++;
    spend(q - p + 1);
    if (q >= end && end < s.length) throw BAD;
    return s.slice(p, q);
  }
  /** {v, p}: one value at p (a dict is an object with no prototype; a name {name}; a reference {ref}; a string {str}). */
  function value(s, p, depth) {
    // CI fix: nesting at most MAX_DEPTH (real PDFs stay within a handful of levels), and a value nested d deep costs 1 + d,
    // so text that nests deep over and over spends the budget fast instead of taking seconds
    if ((depth || 0) > MAX_DEPTH) throw BAD;
    spend(1 + (depth || 0));
    p = skip(s, p);
    var c = s[p];
    if (c === '<' && s[p + 1] === '<') {
      var d = Object.create(null);
      p += 2;
      for (;;) {
        p = skip(s, p);
        if (s[p] === '>' && s[p + 1] === '>') return { v: d, p: p + 2 };
        if (s[p] !== '/') throw BAD;
        var k = word(s, p + 1);
        var x = value(s, p + 1 + k.length, (depth || 0) + 1);
        d[k] = x.v; p = x.p;
      }
    }
    if (c === '[') {
      var a = [];
      p++;
      for (;;) {
        p = skip(s, p);
        if (s[p] === ']') return { v: a, p: p + 1 };
        if (p >= s.length) throw BAD;
        var y = value(s, p, (depth || 0) + 1);
        a.push(y.v); p = y.p;
      }
    }
    if (c === '/') { var n = word(s, p + 1); return { v: { name: n }, p: p + 1 + n.length }; }
    if (c === '(') { // review M1: a string ends within STRING_MAX characters, or the object is damaged
      var lvl = 0, q = p, end = Math.min(s.length, p + STRING_MAX);
      for (; q < end; q++) {
        if (s[q] === '\\') { q++; continue; }
        if (s[q] === '(') lvl++;
        else if (s[q] === ')' && --lvl === 0) break;
      }
      spend(q - p + 1);
      if (q >= end) throw BAD;
      return { v: { str: s.slice(p + 1, q) }, p: q + 1 };
    }
    if (c === '<') { // re-review L-a: looked for only STRING_MAX ahead, and that much is spent when it is not there
      var lim = Math.min(s.length, p + STRING_MAX), e = s.slice(p, lim).indexOf('>');
      spend(e < 0 ? lim - p + 1 : e + 1);
      if (e < 0) throw BAD;
      return { v: { str: s.slice(p + 1, p + e) }, p: p + e + 1 };
    }
    var w1 = word(s, p);
    if (!w1) throw BAD;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w1)) {
      // a reference "12 0 R"?
      var m = /^[\x00\t\n\f\r ]+(\d+)[\x00\t\n\f\r ]+R(?![^\x00\t\n\f\r ()<>\[\]{}\/%])/.exec(s.slice(p + w1.length, p + w1.length + 24));
      if (/^\d+$/.test(w1) && m) return { v: { ref: Number(w1) }, p: p + w1.length + m[0].length };
      return { v: Number(w1), p: p + w1.length };
    }
    return { v: w1 === 'true' ? true : w1 === 'false' ? false : null, p: p + w1.length };
  }

  /* ---------- objects ---------- */
  /** Every object in the file: {num: {v, data?: Uint8Array (stream bytes, still encoded)}}, a later one winning. */
  function objects(u8, s) {
    // review M1: at most 10 digits, never starting inside a longer run of digits (a long run cannot make the search backtrack)
    var objs = Object.create(null), re = /(?<!\d)(\d{1,10})[\x00\t\n\f\r ]+(\d{1,10})[\x00\t\n\f\r ]+obj\b/g, m, cursor = 0, count = 0, pending = [];
    while ((m = re.exec(s))) {
      if (m.index < cursor) continue;
      if (++count > MAX_OBJECTS) throw fail('broken');
      var x;
      try { x = value(s, m.index + m[0].length); } catch (e) { if (e && e.code === 'budget') throw e; spend(DAMAGED); continue; } // a damaged object: skipped (another may still give the page), at a price (CI fix)
      var o = { v: x.v }, p = skip(s, x.p);
      if (s.slice(p, p + 6) === 'stream') {
        p += 6;
        if (s[p] === '\r') p++;
        if (s[p] === '\n') p++;
        pending.push({ o: o, start: p });
        var end = s.indexOf('endstream', p);
        if (end < 0) throw fail('broken');
        o.start = p; o.stop = end;
        cursor = end + 9;
        re.lastIndex = cursor;
      } else re.lastIndex = Math.max(re.lastIndex, x.p); // review M1: never read the same text again as another object
      objs[m[1]] = o;
    }
    // stream lengths: /Length when it fits (direct or one reference), else up to "endstream" less the line end before it
    pending.forEach(function (it) {
      var o = it.o, L = o.v && o.v.Length;
      if (L && typeof L === 'object' && L.ref !== undefined) { var r = objs[L.ref]; L = r && typeof r.v === 'number' ? r.v : null; }
      var stop = o.stop;
      if (typeof L === 'number' && L >= 0 && it.start + L <= o.stop) stop = it.start + L;
      else { if (s[stop - 1] === '\n') stop--; if (s[stop - 1] === '\r') stop--; }
      o.data = u8.subarray(it.start, stop);
    });
    return objs;
  }
  function names(f) { return (Array.isArray(f) ? f : f ? [f] : []).map(function (x) { return x && x.name; }); }
  /**
   * A stream's bytes with its filters undone, up to (not including) a picture filter: {bytes, rest: [picture filter names]}.
   * Review M2: one Flate layer at most (no scanner makes more), decompressed to at most `limit` bytes.
   */
  function decode(o, keepFrom, limit) {
    var fs = names(o.v.Filter), i = 0, p = Promise.resolve(o.data), flates = 0;
    var run = function () {
      if (i >= fs.length || keepFrom.indexOf(fs[i]) >= 0) return p.then(function (b) { return { bytes: b, rest: fs.slice(i) }; });
      var f = fs[i++];
      if ((f === 'FlateDecode' || f === 'Fl') && ++flates === 1) { p = p.then(function (b) { return inflate(b, limit); }); return run(); }
      return Promise.reject(fail('unsupported'));
    };
    return run();
  }
  /** Objects kept in object streams (PDF 1.5 and later), added where the file has no plain object of that number. */
  function unpack(objs, s) {
    var jobs = Object.keys(objs).filter(function (k) { var v = objs[k].v; return v && v.Type && v.Type.name === 'ObjStm' && objs[k].data; });
    var left = OBJSTM_TOTAL; // re-review L-a: all the object streams of one file together decompress to at most 20 MB
    return jobs.reduce(function (p, k) {
      return p.then(function () {
        var o = objs[k];
        if (left <= 0) throw fail('too_big');
        return decode(o, [], Math.min(OBJSTM_MAX, left)).then(function (d) {
          left -= d.bytes.length;
          BUDGET.left += 4 * d.bytes.length; // final check: decompressed bytes get their own allowance (as the file's own bytes do), so a real PDF with many object streams reads; OBJSTM_TOTAL (20 MB a file) bounds this work
          var t = latin1(d.bytes), n = Number(o.v.N) || 0, first = Number(o.v.First) || 0, head = t.slice(0, first).trim().split(/\s+/).map(Number);
          for (var i = 0; i < n && i * 2 + 1 < head.length; i++) {
            var num = head[i * 2], at = first + head[i * 2 + 1];
            if (objs[num]) continue;
            try { objs[num] = { v: value(t, at).v }; } catch (e) { if (e && e.code === 'budget') throw e; spend(DAMAGED); /* one damaged object, at a price */ }
          }
        }).catch(function (e) { if (e && (e.code === 'too_big' || e.code === 'budget')) throw e; /* a damaged object stream is skipped; a bomb or a spent budget refuses the PDF */ });
      });
    }, Promise.resolve());
  }
  function get(objs, x) { var seen = 0; while (x && typeof x === 'object' && x.ref !== undefined && seen++ < 8) { var o = objs[x.ref]; x = o ? o.v : null; } return x; }
  function streamOf(objs, x) { return x && typeof x === 'object' && x.ref !== undefined ? objs[x.ref] || null : null; }

  /** The catalog: the trailer's (or the cross-reference stream's) /Root, else any /Type /Catalog. */
  function catalog(objs, s) {
    var t = s.lastIndexOf('trailer'), root = null;
    if (t >= 0) { try { var tr = value(s, t + 7).v; if (tr && tr.Encrypt) throw fail('protected'); root = get(objs, tr.Root); } catch (e) { if (e.code === 'protected') throw e; } }
    Object.keys(objs).forEach(function (k) {
      var v = objs[k].v;
      if (v && v.Type && v.Type.name === 'XRef') { if (v.Encrypt) throw fail('protected'); if (!root) root = get(objs, v.Root); }
    });
    if (/\/Encrypt[\x00\t\n\f\r ]/.test(s.slice(Math.max(0, s.length - 4096)))) throw fail('protected');
    if (!root) Object.keys(objs).some(function (k) { var v = objs[k].v; if (v && v.Type && v.Type.name === 'Catalog') { root = v; return true; } return false; });
    return root;
  }
  /** The first page, with what it inherits: {page, resources, rotate, count}. */
  function firstPageOf(objs, cat) {
    var node = get(objs, cat && cat.Pages), count = node && typeof node.Count === 'number' ? node.Count : 0, res = null, rot = 0;
    for (var depth = 0; node && depth < 32; depth++) {
      if (node.Resources) res = get(objs, node.Resources);
      if (typeof node.Rotate === 'number') rot = node.Rotate;
      var type = node.Type && node.Type.name;
      if (type === 'Page' || (!node.Kids && type !== 'Pages')) return { page: node, resources: res, rotate: ((rot % 360) + 360) % 360, count: count || 1 };
      var kids = get(objs, node.Kids);
      if (!Array.isArray(kids) || !kids.length) return null;
      node = get(objs, kids[0]);
    }
    return null;
  }
  /** Every image XObject the page draws (one form XObject deep): [{o, w, h}]. */
  function images(objs, resources) {
    var out = [];
    (function walk(r, depth) {
      var xo = get(objs, r && r.XObject);
      if (!xo || typeof xo !== 'object') return;
      Object.keys(xo).forEach(function (k) {
        var o = streamOf(objs, xo[k]), v = o && o.v;
        if (!v || !v.Subtype) return;
        if (v.Subtype.name === 'Image' && o.data) out.push({ o: o, w: Number(v.Width) || 0, h: Number(v.Height) || 0 });
        else if (v.Subtype.name === 'Form' && depth < 1) walk(get(objs, v.Resources), depth + 1);
      });
    })(resources, 0);
    return out;
  }
  /** Colours per pixel of an image's colour space (1 grey, 3 RGB), or 0 when not one this file draws. */
  function comps(objs, cs) {
    cs = get(objs, cs);
    if (cs && cs.name) return cs.name === 'DeviceGray' || cs.name === 'G' || cs.name === 'CalGray' ? 1 : cs.name === 'DeviceRGB' || cs.name === 'RGB' || cs.name === 'CalRGB' ? 3 : 0;
    if (Array.isArray(cs) && cs[0] && cs[0].name === 'ICCBased') { var icc = streamOf(objs, cs[1]); var n = icc && icc.v && Number(icc.v.N); return n === 1 || n === 3 ? n : 0; }
    if (Array.isArray(cs) && cs[0] && (cs[0].name === 'CalRGB' || cs[0].name === 'CalGray')) return cs[0].name === 'CalRGB' ? 3 : 1;
    return 0;
  }
  /** PNG predictors (Predictor 10 to 15): each row starts with its filter type. */
  function unpredict(b, width, colours, bpc, parms) {
    var pred = parms && Number(parms.Predictor) || 1;
    if (pred === 1) return b;
    if (pred < 10) throw fail('unsupported'); // TIFF predictor 2: not from scanners we know
    var cols = Number(parms.Columns) || width, cpp = Number(parms.Colors) || colours, bits = Number(parms.BitsPerComponent) || bpc;
    var bpp = Math.max(1, Math.ceil(cpp * bits / 8)), row = Math.ceil(cols * cpp * bits / 8), rows = Math.floor(b.length / (row + 1));
    var out = new Uint8Array(rows * row), prev = new Uint8Array(row);
    for (var y = 0; y < rows; y++) {
      var t = b[y * (row + 1)], src = y * (row + 1) + 1, cur = out.subarray(y * row, (y + 1) * row);
      for (var x = 0; x < row; x++) {
        var raw = b[src + x], left = x >= bpp ? cur[x - bpp] : 0, up = prev[x], ul = x >= bpp ? prev[x - bpp] : 0, v;
        if (t === 0) v = raw;
        else if (t === 1) v = raw + left;
        else if (t === 2) v = raw + up;
        else if (t === 3) v = raw + ((left + up) >> 1);
        else if (t === 4) { var pp = left + up - ul, pa = Math.abs(pp - left), pb = Math.abs(pp - up), pc = Math.abs(pp - ul); v = raw + (pa <= pb && pa <= pc ? left : pb <= pc ? up : ul); }
        else throw fail('broken');
        cur[x] = v & 255;
      }
      prev = cur;
    }
    return out;
  }

  /**
   * The first page's picture: Promise of {pages, rotate, width, height, jpeg: Uint8Array} or {…, rgba: Uint8ClampedArray}.
   * Rejects with an Error whose code is 'too_big', 'not_pdf', 'protected', 'no_image', 'unsupported' or 'broken'.
   */
  function extract(input) {
    return Promise.resolve().then(function () {
      var u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
      if (u8.length > CAP) throw fail('too_big');
      BUDGET = { left: 4 * u8.length + 2e6 }; LAST = { budget: BUDGET.left, budgetRef: BUDGET };
      var s = latin1(u8);
      if (s.slice(0, 1024).indexOf('%PDF-') < 0) throw fail('not_pdf');
      var objs = objects(u8, s);
      return unpack(objs, s).then(function () {
        var pg = firstPageOf(objs, catalog(objs, s));
        if (!pg) throw fail('broken');
        var list = images(objs, pg.resources).filter(function (x) { return x.w > 0 && x.h > 0; }).sort(function (a, b) { return b.w * b.h - a.w * a.h; });
        if (!list.length) throw fail('no_image');
        var im = list[0], v = im.o.v;
        if (im.w * im.h > MAX_PIXELS) throw fail('too_big');
        var head = { pages: pg.count, rotate: pg.rotate, width: im.w, height: im.h };
        // review M2: a plain picture decompresses to exactly its rows (and a filter byte per row, PNG predictors); a JPEG inside Flate to a JPEG's size at most
        var n0 = comps(objs, v.ColorSpace) || 4, bpc0 = Math.min(16, Number(v.BitsPerComponent) || 8), limit = names(v.Filter).some(function (f) { return f === 'DCTDecode' || f === 'DCT'; }) ? JPEG_MAX : Math.ceil(im.w * n0 * bpc0 / 8) * im.h + im.h;
        return decode(im.o, ['DCTDecode', 'DCT', 'JBIG2Decode', 'CCITTFaxDecode', 'CCF', 'JPXDecode'], limit).then(function (d) {
          if (d.rest.length && (d.rest[0] === 'DCTDecode' || d.rest[0] === 'DCT')) {
            if (d.rest.length > 1) throw fail('unsupported');
            head.jpeg = d.bytes;
            return head;
          }
          if (d.rest.length) throw fail('unsupported');
          if (v.ImageMask) throw fail('unsupported'); // a stencil mask, not a picture of the page
          var n = comps(objs, v.ColorSpace), bpc = Number(v.BitsPerComponent) || 8;
          if (!n || !(bpc === 8 || (bpc === 1 && n === 1))) throw fail('unsupported');
          var px = unpredict(d.bytes, im.w, n, bpc, get(objs, Array.isArray(v.DecodeParms) ? v.DecodeParms[0] : v.DecodeParms));
          var row = Math.ceil(im.w * n * bpc / 8);
          if (px.length < row * im.h) throw fail('broken');
          var out = new Uint8ClampedArray(im.w * im.h * 4);
          for (var y = 0; y < im.h; y++) {
            for (var x = 0; x < im.w; x++) {
              var o = (y * im.w + x) * 4, r, g, b;
              if (bpc === 1) { r = g = b = (px[y * row + (x >> 3)] >> (7 - (x & 7)) & 1) ? 255 : 0; }
              else if (n === 1) { r = g = b = px[y * row + x]; }
              else { var i = y * row + x * 3; r = px[i]; g = px[i + 1]; b = px[i + 2]; }
              out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
            }
          }
          head.rgba = out;
          return head;
        });
      });
    }).catch(function (e) { throw e && e.code === 'budget' ? fail('broken') : e; }); // a spent work budget reads as a damaged PDF
  }

  /* ---------- in the browser: the page as a JPEG, the right way up ---------- */
  function canvasOf(src, w, h, rotate) {
    var turn = rotate === 90 || rotate === 270, c = document.createElement('canvas');
    c.width = turn ? h : w; c.height = turn ? w : h;
    var g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.translate(c.width / 2, c.height / 2); g.rotate(rotate * Math.PI / 180);
    g.drawImage(src, -w / 2, -h / 2, w, h);
    return c;
  }
  function toJpeg(c) { return new Promise(function (res, rej) { c.toBlob(function (b) { c.width = c.height = 0; if (b) res(b); else rej(fail('broken')); }, 'image/jpeg', 0.92); }); }
  /**
   * Review M1: extract runs in its own Worker (this same file; scan.html's CSP has worker-src 'self'), stopped after TIMEOUT_MS,
   * so no PDF can freeze the page. Without Worker support: here, with the work budget only.
   */
  var SRC = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : 'pdfpage.js';
  function inWorker(buf) {
    if (typeof Worker !== 'function') return extract(buf);
    return new Promise(function (res, rej) {
      var w;
      try { w = new Worker(SRC); } catch (e) { extract(buf).then(res, rej); return; }
      var done = function (fn, x) { clearTimeout(t); w.terminate(); fn(x); };
      var t = setTimeout(function () { done(rej, fail('timeout')); }, TIMEOUT_MS);
      w.onmessage = function (ev) { var d = ev.data || {}; if (d.ok) done(res, d.r); else done(rej, fail(d.code || 'broken')); };
      w.onerror = function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); done(rej, fail('broken')); };
      w.postMessage(buf, [buf]);
    });
  }
  /** A PDF File → Promise of {blob (image/jpeg), pages}. Rejects as extract does, or with 'timeout'. */
  function firstPage(file) {
    if (!file || (file.size || 0) > CAP) return Promise.reject(fail('too_big'));
    return file.arrayBuffer().then(inWorker).then(function (r) {
      if (r.jpeg && !r.rotate) return { blob: new Blob([r.jpeg], { type: 'image/jpeg' }), pages: r.pages };
      var made = r.jpeg ? createImageBitmap(new Blob([r.jpeg], { type: 'image/jpeg' })) : createImageBitmap(new ImageData(r.rgba, r.width, r.height));
      return made.then(function (bmp) {
        var c = canvasOf(bmp, bmp.width, bmp.height, r.rotate);
        if (bmp.close) bmp.close();
        return toJpeg(c);
      }, function () { throw fail('unsupported'); }).then(function (blob) { return { blob: blob, pages: r.pages }; });
    });
  }
  /** Is this file a PDF (its type, or its name when the browser gives no type)? */
  function isPdf(file) { return !!file && (file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(String(file.name || '')))); }

  /** The last extract's work: {budget (its allowance at the start, before object streams add theirs), left}. Tests only. */
  function lastRun() { return LAST ? { budget: LAST.budget, left: LAST.budgetRef.left } : null; }
  var api = { extract: extract, firstPage: firstPage, isPdf: isPdf, lastRun: lastRun, CAP: CAP, TIMEOUT_MS: TIMEOUT_MS, MAX_DEPTH: MAX_DEPTH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (typeof document === 'undefined' && typeof importScripts === 'function') { // the Worker: one PDF in, its first page's picture (or the refusal's code) out
    root.onmessage = function (ev) {
      extract(ev.data).then(function (r) {
        var keep = r.jpeg ? r.jpeg.buffer : r.rgba.buffer;
        root.postMessage({ ok: true, r: r }, [keep]);
      }, function (e) { root.postMessage({ ok: false, code: (e && e.code) || 'broken' }); });
    };
  } else root.CH_PDFPAGE = api;
})(typeof self !== 'undefined' ? self : this);
