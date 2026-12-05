/* HTTP client and error classification for Merriam-Webster APIs (ES5). */
function toAddition(v) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch (e) {
    return String(v);
  }
}

function error(type, message, addition) {
  var err = { type: type, message: message };
  var extra = toAddition(addition);
  if (extra) err.addition = extra;
  return err;
}

function requestSource(source, q, cancelSignal, done) {
  var settled = false;
  function reply(err, data) {
    if (settled) return;
    settled = true;
    done(err, data);
  }

  var key = String($option[source.keyOption] || '').trim();
  if (!key) {
    return reply(error('secretKey', 'Enter your ' + source.keyLabel + ' in Bob settings.'));
  }

  var params = {
    method: 'GET',
    url: source.api + encodeURIComponent(q) + '?key=' + encodeURIComponent(key),
    header: { Accept: 'application/json' },
    timeout: 15,
    handler: function(resp) {
      var status = resp.response && resp.response.statusCode;
      if (status === 401 || status === 403) {
        return reply(error('secretKey', source.keyLabel + ' rejected. Check that it matches ' + source.shortName + '.', resp.data || resp.error));
      }
      if (status === 429) {
        return reply(error('api', source.shortName + ' API rate limit reached. Try again later.', resp.data || resp.error));
      }
      if (resp.error) {
        var errMsg = String(resp.error.message || resp.error.localizedDescription || '');
        var isCancelled = (cancelSignal && cancelSignal.isCancelled) || resp.error.code === -999 || /cancel/i.test(errMsg);
        if (isCancelled) return reply(error('unknown', 'Request cancelled.', resp.error));
        return reply(error('network', source.shortName + ' dictionary request failed' + (status ? ' (HTTP ' + status + ')' : '') + '.', resp.error));
      }
      if (status && status !== 200) {
        if (status >= 500) {
          return reply(error('api', source.shortName + ' dictionary service error (HTTP ' + status + ').', resp.data));
        }
        return reply(error('network', source.shortName + ' dictionary request failed (HTTP ' + status + ').', resp.data));
      }

      var data = resp.data;
      if (typeof data === 'string') {
        var rawText = data.trim();
        var parsed = null;
        var parseFailed = false;
        try {
          parsed = JSON.parse(data);
        } catch (e) {
          parseFailed = true;
        }
        if (!parseFailed && typeof parsed !== 'string') {
          data = parsed;
        } else {
          var textErr = !parseFailed && typeof parsed === 'string' ? parsed.trim() : rawText;
          if (/invalid\s+api\s+key|not\s+subscribed|key\s+is\s+required/i.test(textErr)) {
            return reply(error('secretKey', 'Invalid ' + source.keyLabel + ' or key not subscribed to ' + source.name + '.', textErr));
          }
          if (/limit|quota|exceeded|rate/i.test(textErr)) {
            return reply(error('api', source.shortName + ' API rate limit reached. Try again later.', textErr));
          }
          return reply(error('api', source.shortName + ' API returned an unexpected response. Check the key or service status.', textErr));
        }
      }

      if (!Array.isArray(data)) {
        return reply(error('api', source.shortName + ' returned an unexpected dictionary response.', data));
      }
      reply(null, data);
    }
  };

  if (cancelSignal) params.cancelSignal = cancelSignal;
  try {
    $http.request(params);
  } catch (e) {
    reply(error('network', 'Unable to start ' + source.shortName + ' dictionary request.', e && e.message ? e.message : e));
  }
}

function requestAll(sources, q, cancelSignal, done) {
  var missing = [];
  sources.forEach(function(src) {
    if (!String($option[src.keyOption] || '').trim()) {
      missing.push(src);
    }
  });
  if (missing.length) {
    var missingNames = missing.map(function(s) { return s.keyLabel; }).join(' and ');
    var keyErr = error('secretKey', 'Enter your ' + missingNames + ' in Bob settings.');
    return done(sources.map(function(src) {
      return { source: src, err: keyErr, data: null };
    }));
  }

  var results = new Array(sources.length);
  var remaining = sources.length;
  var completed = false;

  sources.forEach(function(src, idx) {
    requestSource(src, q, cancelSignal, function(err, data) {
      if (completed) return;
      results[idx] = { source: src, err: err, data: data };
      remaining--;
      if (remaining === 0) {
        completed = true;
        done(results);
      }
    });
  });
}

module.exports = {
  error: error,
  requestSource: requestSource,
  requestAll: requestAll
};
