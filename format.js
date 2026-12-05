/* Result formatters for Rich Markdown, Native toDict, and suggestions (ES5). */
var text = require('./text.js');
var uniq = text.uniq;
var toSup = text.toSup;
var md = text.md;
var mdUrl = text.mdUrl;

function countPartPairs(entries) {
  var counts = {};
  entries.forEach(function(e) {
    var k = e.word + '\u0000' + e.part;
    counts[k] = (counts[k] || 0) + 1;
  });
  return counts;
}

function formatPartTitle(e, counts, primaryWord) {
  var prefix = e.word && e.word !== primaryWord ? e.word + ' · ' : '';
  var k = e.word + '\u0000' + e.part;
  var homSuffix = counts[k] > 1 && e.hom ? ' ' + toSup(e.hom) : '';
  return prefix + e.part + homSuffix;
}

function richResult(sections, q, cfg, notes) {
  var firstEntry = sections[0].entries[0];
  var primaryWord = firstEntry.word || q;
  var lines = ['## ' + md(primaryWord)];
  if (primaryWord.toLowerCase() !== q.toLowerCase()) {
    var lookupNote = firstEntry.matchedUro && firstEntry.matchedUro.part
      ? 'Lookup: ' + q + ' (' + firstEntry.matchedUro.part + ')'
      : 'Lookup: ' + q;
    lines.push('*' + md(lookupNote) + '*');
  }

  var multi = sections.length > 1;
  sections.forEach(function(sec, sIdx) {
    if (multi) {
      if (sIdx > 0) lines.push('---');
      lines.push('### ' + md(sec.source.shortName));
    }

    var pairCounts = countPartPairs(sec.entries);
    sec.entries.forEach(function(e, i) {
      if (i) lines.push('---');
      var title = formatPartTitle(e, pairCounts, primaryWord);
      lines.push('**' + md(title) + '**');

      if (e.pronunciations.length) {
        var prLine = e.pronunciations.slice(0, 2).map(function(p) {
          var segs = [];
          var textPart = (p.label ? '*' + md(p.label) + '* ' : '') + (p.value ? '/' + md(p.value) + '/' : '');
          if (textPart) segs.push(textPart);
          if (p.url) segs.push('[Audio ↗](' + mdUrl(p.url) + ')');
          return segs.join(' ');
        }).filter(Boolean).join(' · ');
        if (prLine) lines.push(prLine);
      }

      var shown = e.senses.slice(0, cfg.limit);
      var hasAnyNumber = shown.some(function(s) { return Boolean(s.number); });
      shown.forEach(function(s, j) {
        var numLabel = s.number ? md(s.number) : (hasAnyNumber ? '•' : String(j + 1));
        var senseLine = '**' + numLabel + '**  ' + (s.labels.length ? '*' + md(s.labels.join(', ')) + '* — ' : '') + md(s.definition);
        if (cfg.examples && s.mdExamples.length) {
          var exLines = s.mdExamples.slice(0, 2).map(function(x) { return '> ' + x; });
          lines.push(senseLine + '\n' + exLines.join('\n'));
        } else {
          lines.push(senseLine);
        }
      });

      if (e.senses.length > cfg.limit) {
        lines.push('*' + (e.senses.length - cfg.limit) + ' additional senses — use Extended or open full entry.*');
      }

      if (e.forms.length) {
        var formLine = e.forms.map(function(f) {
          return f.label ? '*' + md(f.label) + '* ' + md(f.word) : md(f.word);
        }).join(' · ');
        lines.push('**Word forms**  ' + formLine);
      }
    });
  });

  if (notes && notes.length) {
    notes.forEach(function(n) {
      lines.push('*' + md(n) + '*');
    });
  }

  return { from: 'en', to: 'en', content: { format: 'markdown', text: lines.join('\n\n') } };
}

function nativeResult(sections, q, cfg) {
  var primaryWord = sections[0].entries[0].word || q;
  var dict = { word: primaryWord, parts: [] };
  var phonetics = [];
  var seenPhon = {};
  var exchanges = [];
  var additions = [];
  var multi = sections.length > 1;

  function addPhonetic(p) {
    if (phonetics.length >= 2) return;
    var k = p.type + '|' + p.value + '|' + p.url;
    if (seenPhon[k]) return;
    seenPhon[k] = true;
    var ph = { type: p.type };
    if (p.value) ph.value = p.value;
    if (p.url) ph.tts = { type: 'url', value: p.url };
    if (ph.value || ph.tts) phonetics.push(ph);
  }

  var allPrs = [];
  sections.forEach(function(sec) {
    sec.entries.forEach(function(e) {
      e.pronunciations.forEach(function(p) {
        allPrs.push(p);
      });
    });
  });
  if (multi) {
    allPrs.forEach(function(p) { if (p.isIpa) addPhonetic(p); });
  }
  allPrs.forEach(function(p) { addPhonetic(p); });

  sections.forEach(function(sec) {
    var pairCounts = countPartPairs(sec.entries);
    sec.entries.forEach(function(e) {
      var basePart = formatPartTitle(e, pairCounts, primaryWord);
      var partTitle = multi ? sec.source.shortName + ' · ' + basePart : basePart;
      var senses = e.senses.slice(0, cfg.limit);
      dict.parts.push({
        part: partTitle,
        means: senses.map(function(s) {
          return (s.labels.length ? '[' + s.labels.join(', ') + '] ' : '') + s.definition;
        })
      });

      if (e.forms.length) {
        var groups = {};
        var order = [];
        e.forms.forEach(function(f) {
          var name = f.label || 'forms';
          if (!groups[name]) {
            groups[name] = [];
            order.push(name);
          }
          if (groups[name].indexOf(f.word) === -1) groups[name].push(f.word);
        });
        order.forEach(function(name) {
          var exName = multi || sec.entries.length > 1 ? partTitle + ' · ' + name : name;
          exchanges.push({ name: exName, words: groups[name] });
        });
      }

      if (cfg.examples) {
        var exList = [];
        senses.forEach(function(s) {
          s.examples.slice(0, 2).forEach(function(ex) {
            exList.push(s.number ? s.number + ': ' + ex : ex);
          });
        });
        exList = uniq(exList);
        if (exList.length) {
          additions.push({ name: partTitle + ' · Examples', value: exList.join('\n') });
        }
      }
    });
  });

  if (phonetics.length) dict.phonetics = phonetics;
  if (exchanges.length) dict.exchanges = exchanges;
  if (additions.length) dict.additions = additions;

  return {
    from: 'en',
    to: 'en',
    toDict: dict
  };
}

function suggestionsResult(q, suggestions, linkWebsite) {
  var body = '## ' + md(q) + '\n\nNo exact match. Did you mean:\n\n' +
    suggestions.map(function(s) {
      return '- [' + md(s) + '](' + mdUrl(linkWebsite + encodeURIComponent(s)) + ')';
    }).join('\n');
  return {
    from: 'en',
    to: 'en',
    content: { format: 'markdown', text: body }
  };
}

module.exports = {
  richResult: richResult,
  nativeResult: nativeResult,
  suggestionsResult: suggestionsResult
};
