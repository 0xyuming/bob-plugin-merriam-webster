/* Text normalization, token cleaning, and Markdown helpers (ES5). */
var SUP_MAP = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾'
};
var SUB_MAP = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎'
};

function arr(v) {
  return Array.isArray(v) ? v : [];
}

function strOrArr(v) {
  if (typeof v === 'string') return [v];
  return Array.isArray(v) ? v : [];
}

function uniq(v) {
  return v.filter(function(x, i) {
    return x && v.indexOf(x) === i;
  });
}

function mapScript(str, table) {
  var s = String(str || '').trim();
  if (!s) return '';
  var out = '';
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (!table[ch]) return s;
    out += table[ch];
  }
  return out;
}

function toSup(s) {
  return mapScript(s, SUP_MAP);
}

function toSub(s) {
  return mapScript(s, SUB_MAP);
}

function cleanTokens(v, keepItalic) {
  var s = String(v || '').replace(/[\uE000\uE001]/g, '');
  if (!s) return '';

  s = s.replace(/\s*\{bc\}\s*/g, ': ');

  s = s.replace(/\{sup\}([\s\S]*?)\{\/sup\}/g, function(_, inner) {
    return toSup(cleanTokens(inner, false));
  });
  s = s.replace(/\{(?:inf|sub)\}([\s\S]*?)\{\/(?:inf|sub)\}/g, function(_, inner) {
    return toSub(cleanTokens(inner, false));
  });
  s = s.replace(/\{gloss\}([\s\S]*?)\{\/gloss\}/g, function(_, inner) {
    var text = cleanTokens(inner, keepItalic);
    return text ? '[' + text + ']' : '';
  });
  s = s.replace(/\{dx_def\}([\s\S]*?)\{\/dx_def\}/g, function(_, inner) {
    var text = cleanTokens(inner, keepItalic);
    if (!text) return '';
    if (text.charAt(0) === '(' && text.charAt(text.length - 1) === ')') return ' ' + text;
    return ' (' + text + ')';
  });
  s = s.replace(/\{(?:dx|dx_ety)\}([\s\S]*?)\{\/(?:dx|dx_ety)\}/g, function(_, inner) {
    var text = cleanTokens(inner, keepItalic);
    return text ? ' — ' + text : '';
  });
  s = s.replace(/\{ma\}([\s\S]*?)\{\/ma\}/g, function(_, inner) {
    var text = cleanTokens(inner, keepItalic);
    if (!text) return '';
    return /^more\s+at\b/i.test(text) ? ' — ' + text : ' — more at ' + text;
  });

  s = s.replace(/\{(?:it|wi)\}([\s\S]*?)\{\/(?:it|wi)\}/g, function(_, inner) {
    var text = cleanTokens(inner, false);
    if (!keepItalic) return text;
    var m = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m || !m[2]) return text;
    return m[1] + '\uE000' + m[2] + '\uE001' + m[3];
  });

  s = s.replace(/\{([^{}]+)\}/g, function(_, token) {
    var p = token.split('|');
    var tag = p[0];
    if (tag === 'ldquo') return '“';
    if (tag === 'rdquo') return '”';
    if (tag === 'lsquo') return '‘';
    if (tag === 'rsquo') return '’';
    if (tag === 'mdash') return '—';
    if (tag === 'ndash') return '–';
    if (tag === 'nbsp' || tag === 'p_br') return ' ';
    if (tag === 'frac') return p.slice(1, 3).join('/');
    if (tag === 'sup') return toSup(p[1] || '');
    if (tag === 'sub' || tag === 'inf') return toSub(p[1] || '');
    if (tag === 'ds') return '';
    if (tag === 'sx' || tag === 'dxt') {
      var disp = (p[1] || p[2] || '').replace(/:\d+$/, '');
      return p[3] ? [disp, p[3]].filter(Boolean).join(' ') : disp;
    }
    if (tag === 'a_link' || tag === 'b_link' || tag === 'd_link' || tag === 'i_link' || tag === 'et_link' || tag === 'mat') {
      return (p[1] || p[2] || '').replace(/:\d+$/, '');
    }
    if (p.length > 1) return (p[1] || '').replace(/:\d+$/, '');
    return '';
  });

  if (keepItalic) {
    s = s.replace(/\uE001\uE000/g, '');
  }

  return s
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/^\s*:\s*/, '')
    .trim();
}

function clean(v) {
  return cleanTokens(v, false);
}

function md(v) {
  return String(v || '').replace(/[\\`*_{}\[\]<>#|~]/g, '\\$&');
}

function mdUrl(u) {
  return String(u || '').replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/ /g, '%20');
}

function formatExampleMd(v) {
  var cleaned = cleanTokens(v, true);
  if (!cleaned) return '';
  return md(cleaned).replace(/\uE000/g, '*').replace(/\uE001/g, '*');
}

function head(v) {
  return String(v || '').replace(/\*/g, '').trim();
}

function countChar(str, ch) {
  var n = 0;
  for (var i = 0; i < str.length; i++) {
    if (str.charAt(i) === ch) n++;
  }
  return n;
}

function word(v) {
  var s = String(v || '')
    .replace(/\u00AD/g, '')
    .replace(/[\u2011\u2012\u2212]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s"'([{«»‹›<—–:;,.!?•·“”]+/, '');

  while (s) {
    var next = s.replace(/[\s"'}\],;:!?«»‹›>—–•·“”]+$/, '');
    if (next.length && next.charAt(next.length - 1) === ')' && countChar(next, ')') > countChar(next, '(')) {
      next = next.slice(0, -1);
    }
    if (next === s) break;
    s = next;
  }

  if (/\.\.+$/.test(s)) {
    s = s.replace(/\.+$/, '');
  } else if (/\.$/.test(s)) {
    var keepDot = /(?:^|[\s.])(?:[A-Za-z]{1,2}\.){2,}$/.test(s) ||
      /^(?:etc|vs|cf|al|et al|viz|approx|ca|ed|eds|fig|no|nos|pp|vol|vols|mr|mrs|ms|dr|prof|jr|sr|st|inc|ltd|corp|dept|est|min|max|avg|eq|ref|sec|ch|chaps?)\.$/i.test(s) ||
      /\b[A-Za-z]\.$/.test(s);
    if (!keepDot) s = s.replace(/\.$/, '');
  }

  return s.replace(/\s+/g, ' ').trim();
}

function audioUrl(a) {
  if (!a || typeof a !== 'string') return '';
  if (!/^[a-zA-Z0-9_.-]+$/.test(a) || a.indexOf('..') !== -1) return '';
  var sub = a.indexOf('bix') === 0 ? 'bix' : a.indexOf('gg') === 0 ? 'gg' : /^[a-z]/i.test(a) ? a[0].toLowerCase() : 'number';
  return 'https://media.merriam-webster.com/audio/prons/en/us/mp3/' + sub + '/' + a + '.mp3';
}

function norm(s) {
  var out = String(s || '').replace(/\*/g, '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  if (typeof out.normalize === 'function') {
    out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return out;
}

module.exports = {
  arr: arr,
  strOrArr: strOrArr,
  uniq: uniq,
  toSup: toSup,
  toSub: toSub,
  cleanTokens: cleanTokens,
  clean: clean,
  md: md,
  mdUrl: mdUrl,
  formatExampleMd: formatExampleMd,
  head: head,
  word: word,
  audioUrl: audioUrl,
  norm: norm
};
