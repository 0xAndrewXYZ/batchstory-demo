/*
 * Batchstory usual ranges (NEXT-UX item 2, chunk C): the product's default "usual range" for each reading, and pure helpers
 * that judge a reading against a range and work out a company's own recent range. No DOM, no d3, no network; tested in Node
 * (tests/ranges.test.js). Loaded by pages as a plain script (window.CH_RANGES) and by Node with require().
 *
 * Rules (spec § 2.2):
 *   - A range only ever marks a reading Low or High. It never blocks or changes an entry. The outer "allowed range" that refuses a
 *     typing slip (a roast at 1,600 °C) stays in schema.js; ALLOWED below only repeats it, so Settings can check a range an admin types.
 *   - DEFAULTS equal the limits built into the code today, so nothing changes for the existing company on day one. Each one cites
 *     where today's limit lives. Two readings have no limit today; their defaults are starting guesses, marked ASSUMPTION
 *     (handbook/assumptions.md, "Usual ranges").
 *   - usual() and envelope() are for display only ("Your last 20: 46 to 51", the shaded usual curve). A range changes only when an
 *     admin saves it in Settings; past records never move it by themselves (deterministic).
 *
 * A range is [low, high]: two numbers, or null on a side with no limit ([null, 120] = "up to 120"). Both ends count as in range,
 * as today's warnings do (schema.js warns on n < warnMin or n > warnMax).
 */
(function (root) {
  'use strict';

  /** The keys, in the order of the Settings card (spec § 2.4). The same keys as the Settings JSON "usual_ranges" (spec § 2.8). */
  var KEYS = ['brix', 'peak_centre', 'ferment_days', 'tent_temp', 'tent_humidity', 'roast_max_temp', 'roast_minutes', 'micron', 'conche_temp', 'conche_hours'];

  /**
   * The product defaults. Sources (today's code):
   *   brix            8 to 25 °Bx     schema.js New ferment "Brix" warnMin 8, warnMax 25
   *   peak_centre     45 to 50 °C     ASSUMPTION (spec § 2.3, Jake to confirm): no limit today. The only temperature check today is
   *                                   schema.js TEMP_RANGE (15 to 65 °C), a "looks unusual" check on each single probe reading; it
   *                                   is not a peak range and is not replaced here.
   *   ferment_days    5 to 7 days     ASSUMPTION (spec § 2.3, Jake to confirm): no limit today (model.js MAX_DAYS 120 only drops
   *                                   impossible durations).
   *   tent_temp       15 to 55 °C     schema.js Drying check "Temperature in tent" warnMin 15, warnMax 55
   *   tent_humidity   20 to 99 %      schema.js Drying check "Humidity in tent" warnMin 20, warnMax 99
   *   roast_max_temp  100 to 160 °C   schema.js LIMITS.maxTemp warnMin 100, warnMax 160
   *   roast_minutes   8 to 60 min     schema.js LIMITS.roastMinutes warnMin 8, warnMax 60 (beans loaded to beans finished)
   *   micron          12 to 35        schema.js MLIMITS.micron warnMin 12, warnMax 35 (today on Target fineness only; Fineness
   *                                   reached has no warning today)
   *   conche_temp     104 to 176 °F   schema.js MLIMITS.concheTemp warnMin 104, warnMax 176 (in the making unit, °F today).
   *                                   For a company on °C, defaults('°C') gives the same limits converted: 40 to 80 °C.
   *   conche_hours    up to 120 h     schema.js MLIMITS.concheHours warnMax 120 (no lower limit)
   * Final moisture is not a key: it follows the company's Target moisture (moistureRange below), spec § 2.3.
   * The drying flags (model.js DRY_OUTSIDE: outside dry in under 2 days = fast, 4 or more = slow) are not a usual range in the
   * spec and stay in model.js.
   */
  var DEFAULTS = {
    brix: [8, 25],
    peak_centre: [45, 50],
    ferment_days: [5, 7],
    tent_temp: [15, 55],
    tent_humidity: [20, 99],
    roast_max_temp: [100, 160],
    roast_minutes: [8, 60],
    micron: [12, 35],
    conche_temp: [104, 176],
    conche_hours: [null, 120]
  };
  // conche_temp's default and allowed range when the company's making unit is °C: today's °F limits, converted exactly.
  var CELSIUS = { conche_temp: { usual: [40, 80], allowed: [20, 100] } };

  /**
   * The product's allowed range per key: the outer limit that schema.js refuses ("Outside the allowed range."), repeated so
   * Settings and the server can refuse a usual range outside it. Not adjustable.
   *   brix 0 to 40 (schema.js Brix min/max) · peak_centre 15 to 65 (schema.js TEMP_RANGE; probe readings have no hard limit, so
   *   the "looks unusual" probe limit bounds the range) · ferment_days 0 to 120 (model.js MAX_DAYS / saneDays) · tent_temp 0 to 70 ·
   *   tent_humidity 0 to 100 (schema.js Drying check min/max) · roast_max_temp 60 to 250 (LIMITS.maxTemp) · roast_minutes 0 to 1440
   *   (start and finish are times of one day) · micron 5 to 100 (MLIMITS.micron) · conche_temp 68 to 212 °F (MLIMITS.concheTemp) ·
   *   conche_hours 0 to 200 (MLIMITS.concheHours).
   */
  var ALLOWED = {
    brix: [0, 40],
    peak_centre: [15, 65],
    ferment_days: [0, 120],
    tent_temp: [0, 70],
    tent_humidity: [0, 100],
    roast_max_temp: [60, 250],
    roast_minutes: [0, 1440],
    micron: [5, 100],
    conche_temp: [68, 212],
    conche_hours: [0, 200]
  };

  /**
   * What each key is, for the Settings card and the wording: label, unit (conche_temp: the making unit, filled by unitOf), group
   * (the card's heading: 'ferment' = Fermenting and drying, 'roast' = Roasting, 'making' = Making), and the questions it reads
   * ([form id, question key] in schema.js) so a page can hide the row when every one of them is switched off.
   * guess: true = a starting guess, not a limit from today's code.
   */
  var INFO = {
    brix: { label: 'Brix', unit: '°Bx', group: 'ferment', questions: [['new_ferment', 'brix']] },
    peak_centre: { label: 'Peak centre temperature', unit: '°C', group: 'ferment', questions: [['ferment_check', 'centre']], guess: true },
    ferment_days: { label: 'Days fermenting', unit: 'days', group: 'ferment', questions: [['ferment_check', 'stage']], guess: true },
    tent_temp: { label: 'Tent temperature', unit: '°C', group: 'ferment', questions: [['drying_check', 'tent_temp']] },
    tent_humidity: { label: 'Tent humidity', unit: '%', group: 'ferment', questions: [['drying_check', 'tent_humidity']] },
    roast_max_temp: { label: 'Max temperature', unit: '°C', group: 'roast', questions: [['roast', 'max_temp']] },
    roast_minutes: { label: 'Roast time', unit: 'minutes', group: 'roast', questions: [['roast', 'finish_time']] },
    micron: { label: 'Fineness', unit: 'microns', group: 'making', questions: [['batch_start', 'target_micron'], ['batch_finish', 'final_micron']] },
    conche_temp: { label: 'Conching temperature', unit: null, group: 'making', questions: [['batch_finish', 'conche_temp']] },
    conche_hours: { label: 'Conching time', unit: 'hours', group: 'making', questions: [['batch_finish', 'conche_hours']] }
  };

  /** Final moisture (Finish drying) follows Target moisture. With nothing set: 6 to 7, as Code.gs targetBandOf_ and model.js targetBand. */
  var TARGET_MOISTURE = 7, BAND_LOW = 6; // Code.gs CFG.TARGET_MOISTURE_DEFAULT 7; model.js TARGET_MOISTURE 7 and BAND_LOW 6

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  /** A number, or null: '' / null / undefined / text that is not a number / Infinity are null. "7,5" reads as 7.5. */
  function num(v) {
    if (v === null || v === undefined || typeof v === 'boolean') return null;
    if (typeof v === 'string') { v = v.trim().replace(/^'/, '').replace(',', '.'); if (v === '') return null; }
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  // config.js (loaded first on pages; read from the file in Node tests): the company's making unit, used when none is given.
  // The unit is never written here as code (tests/config.test.js): it is set once in config.js.
  function conf() { return root.CH_CONFIG || (typeof module !== 'undefined' && typeof require === 'function' ? require('./config.js') : {}); }
  function unitArg(u) { return u || ((conf() || {}).units || {}).makingTemp || ''; }
  function celsius(unit) { return /C\s*$/i.test(String(unitArg(unit))); }
  function copy(r) { return r ? [r[0], r[1]] : null; }

  /** The defaults for a company, as a fresh object ({key: [low, high]}). tempUnit: its making unit (config.js's when not given). */
  function defaults(tempUnit) {
    var out = {};
    KEYS.forEach(function (k) { out[k] = copy(DEFAULTS[k]); });
    if (celsius(tempUnit)) out.conche_temp = copy(CELSIUS.conche_temp.usual);
    return out;
  }
  /** The allowed range for a key (copy), or null for an unknown key. */
  function allowed(key, tempUnit) {
    if (!has(ALLOWED, key)) return null;
    return copy(key === 'conche_temp' && celsius(tempUnit) ? CELSIUS.conche_temp.allowed : ALLOWED[key]);
  }
  /** The unit a key's numbers are in (conche_temp: the making unit given, else config.js's). */
  function unitOf(key, tempUnit) {
    if (!has(INFO, key)) return '';
    return INFO[key].unit !== null ? INFO[key].unit : unitArg(tempUnit);
  }

  /**
   * Final moisture's range from the Target moisture setting (the read data's target_moisture_low / target_moisture), the same
   * way Code.gs targetBandOf_ and model.js targetBand read it: high = a number above 0 and at most 30, else 7; low = a number
   * above 0 and below high, else 6 when 6 is below high, else null (no lower limit).
   */
  function moistureRange(low, high) {
    var h = num(high); if (h === null || h <= 0 || h > 30) h = TARGET_MOISTURE;
    var l = num(low);
    if (l === null || l <= 0 || l >= h) l = low === undefined && BAND_LOW < h ? BAND_LOW : null;
    return [l, h];
  }

  /**
   * Check one range an admin typed (Settings) or a stored entry. low, high: numbers, text from the boxes, or empty/null (no
   * limit on that side). Returns { range: [low, high] } or { error: '…' } with the spec's words (§ 2.4).
   */
  function check(key, low, high, tempUnit) {
    if (!has(ALLOWED, key)) return { error: 'Unknown reading.' };
    var blank = function (v) { return v === null || v === undefined || String(v).trim() === ''; };
    var l = blank(low) ? null : num(low), h = blank(high) ? null : num(high);
    if ((!blank(low) && l === null) || (!blank(high) && h === null)) return { error: 'Enter a number.' };
    var a = allowed(key, tempUnit);
    if ((l !== null && (l < a[0] || l > a[1])) || (h !== null && (h < a[0] || h > a[1]))) return { error: 'Must be within ' + a[0] + ' to ' + a[1] + ' ' + unitOf(key, tempUnit) + '.' };
    if (l !== null && h !== null && l >= h) return { error: 'The low end must be below the high end.' };
    return { range: [l, h] };
  }

  /**
   * A company's saved ranges, cleaned: an object or its JSON text in; out, only known keys whose value is a valid pair (check()).
   * Anything else is left out, so the default applies to it. Never throws.
   */
  function clean(saved, tempUnit) {
    var o = saved;
    if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { o = null; } }
    var out = {};
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    KEYS.forEach(function (k) {
      if (!has(o, k) || !Array.isArray(o[k]) || o[k].length !== 2) return;
      if (o[k].some(function (v) { return v !== null && typeof v !== 'number'; })) return; // stored values are numbers or null only
      var c = check(k, o[k][0], o[k][1], tempUnit);
      if (c.range) out[k] = c.range;
    });
    return out;
  }

  /** The range in force for a key: the company's saved one (after clean) or the default. null for an unknown key. */
  function rangeFor(key, saved, tempUnit) {
    if (!has(DEFAULTS, key)) return null;
    var c = clean(saved, tempUnit);
    return has(c, key) ? c[key] : defaults(tempUnit)[key];
  }

  /**
   * Judge one reading: 'low', 'ok', 'high' or 'unknown'. Never blocks anything.
   *   range: the [low, high] to use (from CH_CONFIG.range(key), or moistureRange(...) for final moisture). Left out: the key's
   *   default ('final_moisture': moistureRange()). 'unknown': no number, or no range (unknown key and no range given, or a range
   *   with no limit on either side). Both ends count as in range.
   */
  function judge(key, value, range) {
    var r = range;
    if (!Array.isArray(r)) r = key === 'final_moisture' ? moistureRange() : has(DEFAULTS, key) ? DEFAULTS[key] : null;
    var n = num(value);
    if (n === null || !r) return 'unknown';
    var l = num(r[0]), h = num(r[1]);
    if (l === null && h === null) return 'unknown';
    if (l !== null && n < l) return 'low';
    if (h !== null && n > h) return 'high';
    return 'ok';
  }

  function round1(x) { return Math.round(x * 10) / 10; }
  /** The p-th percentile (0 to 1) of sorted numbers, linear between neighbours (as a spreadsheet's PERCENTILE). */
  function pct(sorted, p) {
    if (sorted.length === 1) return sorted[0];
    var i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  function inside(n, a) { return !a || ((num(a[0]) === null || n >= a[0]) && (num(a[1]) === null || n <= a[1])); }

  /**
   * A company's recent range, for display beside the box ("46 to 51 · last 20") and for "Fill from past batches" (spec § 2.4).
   * values: the readings in record order, oldest first (numbers or text; empty ones are skipped). opts:
   *   last (20): how many of the newest readings count · min (8): fewer readings than this gives null ·
   *   key: leave out readings outside that key's allowed range (a reading that cannot be right) · tempUnit (for conche_temp).
   * Returns { low, high, n }: the 10th and 90th percentile, rounded to one decimal, and how many readings were used. low can
   * equal high when the readings are all alike (check() would refuse that pair, so a page filling the boxes must re-check).
   */
  function usual(values, opts) {
    opts = opts || {};
    var last = opts.last === undefined ? 20 : opts.last, min = opts.min === undefined ? 8 : opts.min;
    var a = opts.key ? allowed(opts.key, opts.tempUnit) : null;
    var list = (values || []).map(num).filter(function (n) { return n !== null && inside(n, a); });
    if (last > 0 && list.length > last) list = list.slice(list.length - last);
    if (!list.length || list.length < min) return null;
    var s = list.slice().sort(function (x, y) { return x - y; });
    return { low: round1(pct(s, 0.1)), high: round1(pct(s, 0.9)), n: s.length };
  }

  /**
   * The usual curve by day (spec § 2.3: the middle 80 % of past finished ferments, by day), for the shaded area behind the
   * temperature and moisture charts.
   * curves: one array of points per ferment, oldest ferment first; a point is { day, value } (or the field named opts.field,
   *   e.g. 'moisture' or 'centre', or opts.get(point)). Several points on one day count as that ferment's average for the day,
   *   so each ferment counts once per day. Points with no whole day of 0 or more, or no number, are skipped.
   * opts: field ('value') · get · last (20): the newest curves that count · min (8): a day with fewer ferments is left out ·
   *   allowed: [min, max] to leave out readings that cannot be right (e.g. [0, 100] for moisture).
   * Returns [{ day, low, high, n }] in day order: the 10th and 90th percentile (one decimal) and how many ferments.
   */
  function envelope(curves, opts) {
    opts = opts || {};
    var last = opts.last === undefined ? 20 : opts.last, min = opts.min === undefined ? 8 : opts.min, field = opts.field || 'value';
    var get = typeof opts.get === 'function' ? opts.get : function (p) { return p ? p[field] : null; };
    var list = (curves || []).filter(Array.isArray);
    if (last > 0 && list.length > last) list = list.slice(list.length - last);
    var byDay = Object.create(null);
    list.forEach(function (curve) {
      var mine = Object.create(null);
      curve.forEach(function (p) {
        var d = num(p && p.day), v = num(get(p));
        if (d === null || d < 0 || d !== Math.floor(d) || v === null || !inside(v, opts.allowed)) return;
        (mine[d] = mine[d] || []).push(v);
      });
      Object.keys(mine).forEach(function (d) {
        var a = mine[d];
        (byDay[d] = byDay[d] || []).push(a.reduce(function (s, x) { return s + x; }, 0) / a.length);
      });
    });
    return Object.keys(byDay).map(Number).sort(function (x, y) { return x - y; }).filter(function (d) { return byDay[d].length >= Math.max(min, 1); }).map(function (d) {
      var s = byDay[d].slice().sort(function (x, y) { return x - y; });
      return { day: d, low: round1(pct(s, 0.1)), high: round1(pct(s, 0.9)), n: s.length };
    });
  }

  /** A range as words: '8 to 25 °Bx', 'up to 120 hours', 'at least 10 lbs', or '' with no limit. */
  function text(range, unit) {
    var l = range ? num(range[0]) : null, h = range ? num(range[1]) : null, u = unit ? ' ' + unit : '';
    if (l !== null && h !== null) return l + ' to ' + h + u;
    if (h !== null) return 'up to ' + h + u;
    if (l !== null) return 'at least ' + l + u;
    return '';
  }
  /**
   * The one wording for a reading outside its range (spec § 2.5): 'High. Usual 8 to 25 °Bx.', 'High. Usually up to 120 hours.',
   * 'Low. Usually at least 10 lbs.'. '' for 'ok' or 'unknown'. With label: 'Brix: high. Usual 8 to 25 °Bx.' (the Save notice).
   */
  function words(verdict, range, unit, label) {
    if (verdict !== 'low' && verdict !== 'high') return '';
    var t = text(range, unit);
    var head = label ? label + ': ' + verdict : verdict === 'low' ? 'Low' : 'High';
    if (!t) return head + '.';
    return head + '. ' + (/^(up to|at least) /.test(t) ? 'Usually ' + t : 'Usual ' + t) + '.';
  }

  var api = {
    KEYS: KEYS, DEFAULTS: DEFAULTS, ALLOWED: ALLOWED, INFO: INFO,
    defaults: defaults, allowed: allowed, unitOf: unitOf, moistureRange: moistureRange,
    check: check, clean: clean, rangeFor: rangeFor,
    judge: judge, usual: usual, envelope: envelope, text: text, words: words
  };
  // Freeze the shared tables so no page can change a default by accident (defaults() hands out fresh copies).
  [DEFAULTS, ALLOWED, INFO].forEach(function (t) { Object.keys(t).forEach(function (k) { Object.freeze(t[k]); }); Object.freeze(t); });
  Object.freeze(KEYS);
  root.CH_RANGES = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
