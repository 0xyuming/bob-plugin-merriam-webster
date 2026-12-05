/* Merriam-Webster Dictionary 0.1.0 — Bob JavaScriptCore entry point (ES5). */
var config = require('./config.js');
var text = require('./text.js');
var parser = require('./parser.js');
var format = require('./format.js');
var client = require('./client.js');

function supportLanguages() {
  return config.supportLanguages();
}

function translate(query, completion) {
  var done = false;
  function finish(v) {
    if (done) return;
    done = true;
    if (typeof query.onCompletion === 'function') query.onCompletion(v);
    else completion(v);
  }

  var srcLang = query.detectFrom || query.from;
  if (srcLang && srcLang !== 'en' && srcLang !== 'auto') {
    return finish({ error: client.error('unsupportedLanguage', 'Only English lookups are supported.') });
  }

  var q = text.word(query.text);
  if (!q) {
    return finish({ error: client.error('notFound', 'Select an English word or short phrase.') });
  }

  if (/[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\u0400-\u04FF\u0600-\u06FF]/.test(q)) {
    return finish({ error: client.error('unsupportedLanguage', 'Only English lookups are supported.') });
  }

  if (
    q.length > 100 ||
    q.split(' ').length > 8 ||
    !/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/.test(q) ||
    !/^[A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF][A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF .'\-–/&+()]*$/.test(q)
  ) {
    return finish({ error: client.error('notFound', 'Select an English word or short phrase.') });
  }

  var sources = config.getEnabledSources();
  client.requestAll(sources, q, query.cancelSignal, function(results) {
    try {
      var cfg = config.getConfig();
      var sections = [];
      var notes = [];
      var suggestions = [];
      var firstSuggestSource = null;
      var errors = [];

      results.forEach(function(res) {
        if (res.err) {
          errors.push({ source: res.source, err: res.err });
          if (res.err.type !== 'notFound') {
            notes.push(res.source.shortName + ' unavailable: ' + res.err.message);
          }
          return;
        }
        var entries = parser.parseEntries(res.data, q);
        if (entries.length) {
          sections.push({ source: res.source, entries: entries });
        } else {
          var sug = text.arr(res.data).filter(function(v) { return typeof v === 'string'; });
          if (sug.length && !firstSuggestSource) firstSuggestSource = res.source;
          suggestions = suggestions.concat(sug);
        }
      });

      if (sections.length) {
        return finish({
          result: cfg.layout === 'native'
            ? format.nativeResult(sections, q, cfg)
            : format.richResult(sections, q, cfg, notes)
        });
      }

      suggestions = text.uniq(suggestions).slice(0, 8);
      if (suggestions.length) {
        var linkWebsite = (firstSuggestSource || sources[0]).website;
        return finish({
          result: format.suggestionsResult(q, suggestions, linkWebsite)
        });
      }

      if (errors.length) {
        var priority = { secretKey: 5, api: 4, network: 3, unknown: 2, notFound: 1 };
        errors.sort(function(a, b) {
          return (priority[b.err.type] || 0) - (priority[a.err.type] || 0);
        });
        return finish({ error: errors[0].err });
      }

      return finish({ error: client.error('notFound', 'No dictionary entry found.') });
    } catch (e) {
      finish({
        error: client.error('api', 'Unable to parse dictionary entry. Please try another word.', e && e.message ? e.message : e)
      });
    }
  });
}

function pluginValidate(completion) {
  var sources = config.getEnabledSources();
  client.requestAll(sources, 'test', null, function(results) {
    for (var i = 0; i < results.length; i++) {
      var res = results[i];
      if (res.err) {
        return completion({ result: false, error: res.err });
      }
      if (!parser.parseEntries(res.data, 'test').length) {
        return completion({
          result: false,
          error: client.error('api', 'The ' + res.source.shortName + ' API did not return a valid test entry.', res.data)
        });
      }
    }
    completion({ result: true });
  });
}
