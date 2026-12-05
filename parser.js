/* Merriam-Webster Collegiate & Learner's JSON response parser (ES5). */
var text = require('./text.js');
var arr = text.arr;
var strOrArr = text.strOrArr;
var uniq = text.uniq;
var clean = text.clean;
var formatExampleMd = text.formatExampleMd;
var head = text.head;
var audioUrl = text.audioUrl;
var norm = text.norm;

function labels(s, includeVrs) {
  if (!s || typeof s !== 'object') return [];
  var items = arr(s.lbs)
    .concat(arr(s.sls))
    .concat(strOrArr(s.sgram))
    .concat(strOrArr(s.gram));
  if (includeVrs) {
    items = items.concat(arr(s.vrs).map(function(v) {
      return v && typeof v === 'object' ? [v.vl, head(v.va)].filter(Boolean).join(' ') : '';
    }));
  }
  return uniq(items.filter(function(x) { return typeof x === 'string'; }).map(clean));
}

function extractPhraseVarLabels(s) {
  var out = [];
  var pvs = [];
  if (s.sphrasev) pvs = pvs.concat(Array.isArray(s.sphrasev) ? s.sphrasev : [s.sphrasev]);
  if (s.phrasev) pvs = pvs.concat(Array.isArray(s.phrasev) ? s.phrasev : [s.phrasev]);
  pvs.forEach(function(pv) {
    if (!pv || typeof pv !== 'object') return;
    arr(pv.phsls).forEach(function(sl) {
      if (typeof sl === 'string') {
        var c = clean(sl);
        if (c) out.push(c);
      }
    });
    arr(pv.phrs).forEach(function(ph) {
      if (ph && typeof ph === 'object' && ph.pva) {
        var pText = [clean(ph.phl || ''), head(ph.pva)].filter(Boolean).join(' ');
        if (pText) out.push(pText);
      }
    });
  });
  return uniq(out);
}

function composeSn(ctx, rawSn) {
  var raw = clean(rawSn);
  if (!ctx) return raw;
  if (!raw) return '';

  var numMatch = raw.match(/^(\d+[a-z]*)(?:\s+(.*))?$/i);
  if (numMatch) {
    ctx.num = numMatch[1];
    if (numMatch[2]) {
      var restLetter = numMatch[2].match(/^([a-z]+)(?:\s|\(|$)/i);
      ctx.letter = restLetter ? restLetter[1] : '';
    } else {
      ctx.letter = '';
    }
    return raw;
  }

  var letMatch = raw.match(/^([a-z]+)(?:\s*(\(\d+\)))?$/i);
  if (letMatch) {
    ctx.letter = letMatch[1];
    return ctx.num ? ctx.num + ' ' + raw : raw;
  }

  if (raw.charAt(0) === '(') {
    return [ctx.num, ctx.letter, raw].filter(Boolean).join(' ');
  }

  return raw;
}

function readSnote(blocks, noteTexts, plainExamples, mdExamples, extraLabels) {
  arr(blocks).forEach(function(item) {
    if (!Array.isArray(item)) return;
    if (typeof item[0] === 'string') {
      var k = item[0];
      var v = item[1];
      if (k === 't' || k === 'text') {
        var t = clean(v);
        if (t) noteTexts.push(t);
      } else if (k === 'vis') {
        arr(v).forEach(function(ex) {
          if (ex && ex.t) {
            var pe = clean(ex.t);
            if (pe) plainExamples.push(pe);
            var me = formatExampleMd(ex.t);
            if (me) mdExamples.push(me);
          }
        });
      } else if (k === 'wsgram' && typeof v === 'string') {
        var wg = clean(v);
        if (wg) extraLabels.push(wg);
      } else if (k === 'uns' || k === 'snote') {
        readSnote(v, noteTexts, plainExamples, mdExamples, extraLabels);
      }
    } else {
      readSnote(item, noteTexts, plainExamples, mdExamples, extraLabels);
    }
  });
}

function readDt(dt, mainTexts, noteTexts, plainExamples, mdExamples, extraLabels) {
  arr(dt).forEach(function(pair) {
    if (!Array.isArray(pair)) return;
    var kind = pair[0];
    var val = pair[1];
    if (kind === 'text') {
      var t = clean(val);
      if (t) mainTexts.push(t);
    } else if (kind === 'vis') {
      arr(val).forEach(function(v) {
        if (v && v.t) {
          var pe = clean(v.t);
          if (pe) plainExamples.push(pe);
          var me = formatExampleMd(v.t);
          if (me) mdExamples.push(me);
        }
      });
    } else if (kind === 'uns') {
      arr(val).forEach(function(block) {
        readDt(block, noteTexts, noteTexts, plainExamples, mdExamples, extraLabels);
      });
    } else if (kind === 'snote') {
      readSnote(val, noteTexts, plainExamples, mdExamples, extraLabels);
    } else if (kind === 'ca' && val && typeof val === 'object') {
      var cats = arr(val.cats).map(function(c) {
        return c && c.cat ? clean(c.cat) : '';
      }).filter(Boolean);
      if (cats.length) {
        var intro = clean(val.intro || 'called also');
        noteTexts.push((intro ? intro + ' ' : '') + cats.join(', '));
      }
    } else if (kind === 'wsgram' && typeof val === 'string') {
      var wg = clean(val);
      if (wg) extraLabels.push(wg);
    } else if (kind === 'ri') {
      arr(val).forEach(function(r) {
        if (r && r.riw) {
          var rt = clean(r.riw);
          if (rt) mainTexts.push(rt);
        }
      });
    }
  });
}

function readSenses(entry) {
  var out = [];

  function read(s, inherited, number, ctx) {
    if (!s || typeof s !== 'object') return { sn: number || '', labels: inherited };
    var sn = s.sn ? composeSn(ctx, s.sn) : (number || '');
    var mainTexts = [];
    var noteTexts = [];
    var plainExamples = [];
    var mdExamples = [];
    var extraLabels = [];
    readDt(s.dt, mainTexts, noteTexts, plainExamples, mdExamples, extraLabels);

    var pvTags = extractPhraseVarLabels(s);
    var tag = uniq(inherited.concat(pvTags, labels(s, true), extraLabels));
    var mainStr = mainTexts.filter(Boolean).join(' ');
    var noteStr = noteTexts.filter(Boolean).join('; ');
    var definition = mainStr && noteStr ? mainStr + ' — ' + noteStr : (mainStr || noteStr);

    if (definition) {
      out.push({
        number: sn,
        labels: tag,
        definition: definition,
        examples: uniq(plainExamples),
        mdExamples: uniq(mdExamples)
      });
    }

    if (s.sdsense) {
      var sdTags = tag.concat(s.sdsense.sd ? [clean(s.sdsense.sd)] : []);
      read(s.sdsense, sdTags, sn, null);
    }

    return { sn: sn, labels: tag };
  }

  function walk(v, inherited, seqCtx) {
    if (!Array.isArray(v)) return;
    if (typeof v[0] === 'string') {
      if (v[0] === 'sense') {
        read(v[1], inherited, '', seqCtx);
      } else if (v[0] === 'sen' && v[1] && typeof v[1] === 'object') {
        composeSn(seqCtx, v[1].sn);
      } else if (v[0] === 'bs' && v[1] && v[1].sense) {
        read(v[1].sense, inherited, '', seqCtx);
      } else if (v[0] === 'pseq') {
        walk(v[1], inherited, seqCtx);
      }
      return;
    }

    var localLabels = inherited.slice();
    var localCtx = seqCtx || { num: '', letter: '' };
    v.forEach(function(n) {
      if (Array.isArray(n) && typeof n[0] === 'string') {
        if (n[0] === 'sen' && n[1] && typeof n[1] === 'object') {
          composeSn(localCtx, n[1].sn);
          localLabels = uniq(localLabels.concat(labels(n[1], true)));
        } else if (n[0] === 'bs' && n[1] && n[1].sense) {
          var bsRes = read(n[1].sense, localLabels, '', localCtx);
          localLabels = bsRes.labels;
        } else if (n[0] === 'sense') {
          read(n[1], localLabels, '', localCtx);
        } else if (n[0] === 'pseq') {
          walk(n[1], localLabels, localCtx);
        }
      } else {
        walk(n, localLabels, localCtx);
      }
    });
  }

  arr(entry.def).forEach(function(d) {
    if (!d || typeof d !== 'object') return;
    var defLabels = uniq(labels(entry, false).concat(labels(d, false), d.vd ? [clean(d.vd)] : []));
    var defCtx = { num: '', letter: '' };
    arr(d.sseq).forEach(function(slice) {
      walk(slice, defLabels, defCtx);
    });
  });

  if (!out.length && arr(entry.cxs).length) {
    arr(entry.cxs).forEach(function(cx) {
      if (!cx || typeof cx !== 'object') return;
      var cxl = clean(cx.cxl || '');
      var targets = arr(cx.cxtis).concat(arr(cx.cxts)).map(function(t) {
        if (!t || typeof t !== 'object') return '';
        var name = clean(String(t.cxt || '').replace(/:\d+$/, ''));
        var prefix = clean(t.cxl || '');
        var extra = clean(t.cxn || '');
        return [prefix, name, extra].filter(Boolean).join(' ');
      }).filter(Boolean);
      var def = [cxl, targets.join(', ')].filter(Boolean).join(' ').trim();
      if (def) {
        out.push({
          number: '',
          labels: labels(entry, false),
          definition: def,
          examples: [],
          mdExamples: []
        });
      }
    });
  }

  if (!out.length) {
    arr(entry.shortdef).forEach(function(d) {
      var textVal = clean(d);
      if (textVal) {
        out.push({
          number: '',
          labels: labels(entry, false),
          definition: textVal,
          examples: [],
          mdExamples: []
        });
      }
    });
  }

  if (!out.length && entry.meta && entry.meta['app-shortdef']) {
    var appDef = entry.meta['app-shortdef'];
    var appLabels = labels(entry, false);
    arr(appDef.def).forEach(function(d) {
      var textVal = clean(d);
      if (textVal) {
        out.push({
          number: '',
          labels: appLabels,
          definition: textVal,
          examples: [],
          mdExamples: []
        });
      }
    });
  }

  return out;
}

function parsePrsList(prs, altprs) {
  return arr(prs).concat(arr(altprs)).map(function(p) {
    if (!p || typeof p !== 'object') return null;
    var ipa = clean(p.ipa || '');
    var sym = ipa || clean(p.mw || '');
    var label = [clean(p.l), clean(p.l2)].filter(Boolean).join(', ');
    var url = audioUrl(p.sound && p.sound.audio);
    if (!sym && !url) return null;
    var type = /\b(?:British|Brit|UK)\b/i.test(label) ? 'uk' : 'us';
    return { value: sym, label: label, type: type, url: url, isIpa: Boolean(ipa) };
  }).filter(Boolean);
}

function parseForms(e) {
  var forms = [];
  var seen = {};
  function addForm(label, w) {
    var cleanWord = head(w);
    if (!cleanWord) return;
    var cleanLabel = clean(label || '');
    var key = cleanLabel + '\u0000' + cleanWord;
    if (seen[key]) return;
    seen[key] = true;
    forms.push({ label: cleanLabel, word: cleanWord });
  }
  arr(e && e.ins).forEach(function(i) {
    if (i && typeof i === 'object') addForm(i.il, i.if || i.ifc);
  });
  arr(e && e.vrs).forEach(function(v) {
    if (v && typeof v === 'object') addForm(v.vl || 'variant', v.va);
  });
  return forms;
}

function buildEntry(e, matchedUro) {
  var appFl = e.meta && e.meta['app-shortdef'] && e.meta['app-shortdef'].fl;
  return {
    word: head(e.hwi && e.hwi.hw),
    hom: e.hom ? String(e.hom) : '',
    part: clean(e.fl) || clean(appFl) || (arr(e.cxs).length ? 'Cross-reference' : 'Definition'),
    pronunciations: parsePrsList(e.hwi && e.hwi.prs, e.hwi && e.hwi.altprs),
    forms: parseForms(e),
    senses: readSenses(e),
    matchedUro: matchedUro || null
  };
}

function buildDroEntry(dro, parentWord) {
  return {
    word: head(dro.drp),
    hom: '',
    part: clean(dro.fl) || 'phrase',
    parentWord: parentWord || '',
    pronunciations: parsePrsList(dro.prs, dro.altprs),
    forms: parseForms(dro),
    senses: readSenses(dro),
    matchedUro: null
  };
}

function parseEntries(data, queryWord) {
  var rawEntries = arr(data).filter(function(e) {
    return e && typeof e === 'object' && e.hwi;
  });

  if (!queryWord) {
    return rawEntries.map(function(e) { return buildEntry(e, null); }).filter(function(e) {
      return e.senses.length;
    });
  }

  var nq = norm(queryWord);
  var tier1 = [];
  var tier2 = [];
  var tier3 = [];
  var fallback = [];

  rawEntries.forEach(function(e) {
    var baseId = norm(String((e.meta && e.meta.id) || '').split(':')[0]);
    var hw = norm(e.hwi && e.hwi.hw);
    var parsedEntry = buildEntry(e, null);

    if (parsedEntry.senses.length) {
      fallback.push(parsedEntry);
    }

    if ((baseId === nq || hw === nq) && parsedEntry.senses.length) {
      tier1.push(parsedEntry);
      return;
    }

    var matchedDro = false;
    arr(e.dros).forEach(function(dro) {
      if (dro && typeof dro === 'object' && norm(dro.drp) === nq) {
        var droEntry = buildDroEntry(dro, parsedEntry.word);
        if (droEntry.senses.length) {
          tier2.push(droEntry);
          matchedDro = true;
        }
      }
    });
    if (matchedDro) return;

    var stems = arr(e.meta && e.meta.stems).map(norm);
    if (stems.indexOf(nq) !== -1 && parsedEntry.senses.length) {
      var matchedUro = null;
      arr(e.uros).forEach(function(u) {
        if (!matchedUro && u && typeof u === 'object' && norm(u.ure) === nq) {
          matchedUro = {
            word: head(u.ure),
            part: clean(u.fl),
            pronunciations: parsePrsList(u.prs, u.altprs)
          };
        }
      });
      if (matchedUro) parsedEntry.matchedUro = matchedUro;
      tier3.push(parsedEntry);
    }
  });

  var exact = tier1.concat(tier2);
  if (exact.length) return exact;
  if (tier3.length) return tier3.slice(0, 4);
  return fallback.slice(0, 3);
}

module.exports = {
  labels: labels,
  extractPhraseVarLabels: extractPhraseVarLabels,
  composeSn: composeSn,
  readSnote: readSnote,
  readDt: readDt,
  readSenses: readSenses,
  parsePrsList: parsePrsList,
  parseForms: parseForms,
  buildEntry: buildEntry,
  buildDroEntry: buildDroEntry,
  parseEntries: parseEntries
};
