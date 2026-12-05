// Offline synthetic fixtures; no real API key or network calls.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

let response = null;
let responder = null;
let calls = 0;
let request = null;
let requests = [];

const ctx = {
  $option: { apiKey: 'fixture-key', layout: 'rich', detail: 'compact', examples: 'on' },
  $http: {
    request(p) {
      calls++;
      request = p;
      requests.push(p);
      const res = typeof responder === 'function' ? responder(p) : response;
      p.handler(res);
    }
  }
};

vm.createContext(ctx);

const moduleCache = {};
function loadModule(id, baseDir) {
  const resolved = path.resolve(baseDir || __dirname, id.endsWith('.js') ? id : id + '.js');
  if (moduleCache[resolved]) return moduleCache[resolved].exports;
  const mod = { exports: {} };
  moduleCache[resolved] = mod;
  const code = fs.readFileSync(resolved, 'utf8');
  const fn = vm.runInContext(
    '(function(exports, require, module, __filename, __dirname) {\n' + code + '\n})',
    ctx,
    { filename: resolved }
  );
  fn(mod.exports, childId => loadModule(childId, path.dirname(resolved)), mod, resolved, path.dirname(resolved));
  return mod.exports;
}

ctx.require = id => loadModule(id, __dirname);
const mainSrc = fs.readFileSync(__dirname + '/main.js', 'utf8');
vm.runInContext(mainSrc, ctx, { filename: __dirname + '/main.js' });

function resetState(opts) {
  ctx.$option = Object.assign(
    { apiKey: 'fixture-key', layout: 'rich', detail: 'compact', examples: 'on' },
    opts || {}
  );
  calls = 0;
  request = null;
  requests = [];
  responder = null;
}

function run(text, extraQuery) {
  let result;
  const q = Object.assign({ text, onCompletion: r => { result = r; } }, extraQuery || {});
  ctx.translate(q);
  return result;
}

function runValidate() {
  let valid;
  ctx.pluginValidate(r => { valid = r; });
  return valid;
}

function assertNoFooter(text) {
  assert(!text.includes('bob-plugin://'));
  assert(!text.includes('![Merriam-Webster]'));
  assert(!text.includes('View full entry'));
  assert(!text.includes('View in Collegiate'));
  assert(!text.includes("View in Learner's"));
  assert(!text.includes("Merriam-Webster's Collegiate® Dictionary"));
  assert(!text.includes("Merriam-Webster's Learner's Dictionary"));
}

// 0. Manifest metadata & no footer/logo injection
const info = JSON.parse(fs.readFileSync(__dirname + '/info.json', 'utf8'));
assert(/^[a-z0-9.]+$/.test(info.identifier));
assert.strictEqual(info.identifier, 'local.merriam.webster.dictionary');
assert.strictEqual(info.name, 'Merriam-Webster Dictionary');
assert(!mainSrc.includes('bob-plugin://') && !mainSrc.includes('sourceFooter'));

// 1. Support languages
assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.supportLanguages())), ['auto', 'en', 'zh-Hans', 'zh-Hant']);

// 2. Rich & Native layouts, no footer, compact grouping, italic keyword in example, pure exchanges
resetState();
const baseSense = {
  sn: '1 a',
  sls: ['computing'],
  dt: [
    ['text', '{bc}a {it}synthetic{/it} definition {bc}{sx|other word||}'],
    ['vis', [{ t: 'A {it}synthetic{/it} example with {wi}status{/wi}.' }]]
  ],
  sdsense: { sd: 'especially', dt: [['text', '{bc}a subsense']] }
};
const baseFixture = [{
  meta: { id: 'testword', stems: ['testword', 'testwords'] },
  hwi: { hw: 'test*word', prs: [{ mw: 'test-ˌwərd', sound: { audio: 'test0001' } }] },
  fl: 'noun',
  ins: [{ il: 'plural', if: 'testwords' }],
  def: [{ sseq: [[['bs', { sense: baseSense }], ['pseq', [['sense', { sn: '2', dt: [['text', '{bc}{sx|alias||}']] }]]]]] }]
}];

response = { response: { statusCode: 200 }, data: baseFixture };
let r = run('testword,');
const richText = r.result.content.text;
assertNoFooter(richText);
assert(richText.includes('synthetic definition: other word'));
assert(richText.includes('\n> A *synthetic* example with *status*.'));
assert(!richText.includes('\n\n> A *synthetic* example'));
assert(richText.includes('a subsense'));
assert(richText.includes('*plural* testwords'));
assert(richText.includes('computing'));
assert(richText.includes('test0001.mp3'));
assert.strictEqual(calls, 1);
assert(request.url.includes('/references/collegiate/json/testword?key='));

resetState({ layout: 'native' });
r = run('testword');
assert.strictEqual(r.result.content, undefined);
assert.strictEqual(r.result.toDict.parts[0].means.length, 3);
assert.strictEqual(r.result.toDict.phonetics[0].type, 'us');
assert.strictEqual(r.result.toDict.phonetics[0].value, 'test-ˌwərd');
assert.strictEqual(r.result.toDict.phonetics[0].tts.type, 'url');
assert.deepStrictEqual(JSON.parse(JSON.stringify(r.result.toDict.exchanges)), [{ name: 'plural', words: ['testwords'] }]);
assert(r.result.toDict.additions[0].value.includes('1 a: A synthetic example with status.'));

resetState({ layout: 'rich', examples: 'off' });
assert(!run('testword').result.content.text.includes('A *synthetic* example'));

// 3. MW HTTP 200 plain-text key errors & HTTP status codes & cancellation & additions
resetState();
response = { response: { statusCode: 200 }, data: 'Invalid API key. Not subscribed for this reference.' };
r = run('test');
assert.strictEqual(r.error.type, 'secretKey');
assert(r.error.addition.includes('Not subscribed'));

response = { response: { statusCode: 200 }, data: 'Key is required.' };
assert.strictEqual(run('test').error.type, 'secretKey');

response = { response: { statusCode: 200 }, data: '"API limit exceeded."' };
assert.strictEqual(run('test').error.type, 'api');

response = { response: { statusCode: 401 }, data: 'Unauthorized' };
assert.strictEqual(run('test').error.type, 'secretKey');

response = { response: { statusCode: 403 }, data: 'Invalid key' };
assert.strictEqual(run('test').error.type, 'secretKey');

response = { response: { statusCode: 429 } };
assert.strictEqual(run('test').error.type, 'api');

response = { response: { statusCode: 500 }, data: 'Internal error' };
assert.strictEqual(run('test').error.type, 'api');

response = { error: { message: 'timeout' } };
r = run('test');
assert.strictEqual(r.error.type, 'network');
assert(r.error.addition.includes('timeout'));

response = { error: { code: -999, message: 'cancelled' } };
r = run('test', { cancelSignal: { isCancelled: true } });
assert.strictEqual(r.error.type, 'unknown');

resetState({ apiKey: '' });
assert.strictEqual(run('test').error.type, 'secretKey');
assert.strictEqual(calls, 0);

// 4. pluginValidate success and failures (must always set result: false on failure)
resetState();
response = {
  response: { statusCode: 200 },
  data: [{ meta: { id: 'test:1', stems: ['test'] }, hwi: { hw: 'test' }, fl: 'noun', def: [{ sseq: [[['sense', { dt: [['text', '{bc}trial']] }]]] }] }]
};
assert.deepStrictEqual(JSON.parse(JSON.stringify(runValidate())), { result: true });

resetState({ apiKey: '' });
let v = runValidate();
assert.strictEqual(v.result, false);
assert.strictEqual(v.error.type, 'secretKey');

resetState();
response = { response: { statusCode: 200 }, data: 'Invalid API key. Not subscribed for this reference.' };
v = runValidate();
assert.strictEqual(v.result, false);
assert.strictEqual(v.error.type, 'secretKey');

resetState();
response = { response: { statusCode: 200 }, data: [] };
v = runValidate();
assert.strictEqual(v.result, false);
assert.strictEqual(v.error.type, 'api');

// 5. Multi-entry filtering & homograph superscript distinction (exclude unrelated compounds)
resetState();
const multiFixture = [
  { meta: { id: 'test:1', stems: ['test', 'tests'] }, hom: 1, hwi: { hw: 'test' }, fl: 'noun', def: [{ sseq: [[['sense', { dt: [['text', '{bc}a procedure']] }]]] }] },
  { meta: { id: 'test:2', stems: ['test', 'tested'] }, hom: 2, hwi: { hw: 'test' }, fl: 'verb', def: [{ sseq: [[['sense', { dt: [['text', '{bc}to try']] }]]] }] },
  { meta: { id: 'test:3', stems: ['test'] }, hom: 3, hwi: { hw: 'test' }, fl: 'noun', def: [{ sseq: [[['sense', { dt: [['text', '{bc}a protective shell']] }]]] }] },
  { meta: { id: 'test case', stems: ['test case'] }, hwi: { hw: 'test case' }, fl: 'noun', def: [{ sseq: [[['sense', { dt: [['text', '{bc}unrelated compound']] }]]] }] },
  { meta: { id: 'acid test', stems: ['acid test'] }, hwi: { hw: 'acid test' }, fl: 'noun', def: [{ sseq: [[['sense', { dt: [['text', '{bc}another compound']] }]]] }] }
];
response = { response: { statusCode: 200 }, data: multiFixture };
r = run('test');
assert(r.result.content.text.includes('noun ¹'));
assert(r.result.content.text.includes('noun ³'));
assert(r.result.content.text.includes('**verb**'));
assert(!r.result.content.text.includes('unrelated compound'));
assert(!r.result.content.text.includes('another compound'));

resetState({ layout: 'native' });
r = run('test');
assert.strictEqual(r.result.content, undefined);
assert.strictEqual(r.result.toDict.parts.length, 3);
assert.strictEqual(r.result.toDict.parts[0].part, 'noun ¹');
assert.strictEqual(r.result.toDict.parts[2].part, 'noun ³');

// Tier 3 derived match with uros
resetState();
response = {
  response: { statusCode: 200 },
  data: [{
    meta: { id: 'academic', stems: ['academic', 'academically'] },
    hwi: { hw: 'ac*a*dem*ic' },
    fl: 'adjective',
    uros: [{ ure: 'ac*a*dem*i*cal*ly', fl: 'adverb' }],
    def: [{ sseq: [[['sense', { dt: [['text', '{bc}of or relating to schools']] }]]] }]
  }]
};
r = run('academically');
assert(r.result.content.text.includes('Lookup: academically (adverb)'));

// 6. cxs cognate cross-reference (British spelling with no def/shortdef)
resetState();
response = {
  response: { statusCode: 200 },
  data: [{
    meta: { id: 'colour', stems: ['colour'] },
    hwi: { hw: 'co*lour' },
    cxs: [{ cxl: 'chiefly British spelling of', cxtis: [{ cxt: 'color' }] }]
  }]
};
r = run('colour');
assert(r.result.content.text.includes('Cross-reference'));
assert(r.result.content.text.includes('chiefly British spelling of color'));

// 7. sen + bs + pseq inheritance, sgram string label, entry-level vrs NOT leaked into senses
resetState();
response = {
  response: { statusCode: 200 },
  data: [{
    meta: { id: 'alpha', stems: ['alpha'] },
    hwi: { hw: 'al*pha' },
    fl: 'verb',
    vrs: [{ vl: 'or', va: 'al*phae' }],
    def: [{
      sseq: [
        [
          ['sen', { sn: '1', sls: ['formal'], sgram: 'transitive' }],
          ['sense', { sn: 'a', dt: [['text', '{bc}first subsense']] }],
          ['sense', { sn: 'b', dt: [['text', '{bc}second subsense']] }]
        ],
        [
          ['bs', { sense: { sn: '2 a (1)', dt: [['text', '{bc}binding sense']] } }],
          ['pseq', [['sense', { sn: '(2)', dt: [['text', '{bc}nested sense']] }]]]
        ]
      ]
    }]
  }]
};
r = run('alpha');
const alphaText = r.result.content.text;
assert(alphaText.includes('**1 a**  *formal, transitive* — first subsense'));
assert(alphaText.includes('**1 b**  *formal, transitive* — second subsense'));
assert(alphaText.includes('**2 a (1)**  binding sense'));
assert(alphaText.includes('**2 a (2)**  nested sense'));
assert(!alphaText.includes('*or alphae* —'));
assert(alphaText.includes('**Word forms**  *or* alphae'));

// 8. uns usage notes and ca called also
resetState();
response = {
  response: { statusCode: 200 },
  data: [{
    meta: { id: 'nota', stems: ['nota'] },
    hwi: { hw: 'no*ta' },
    fl: 'noun',
    def: [{
      sseq: [[['sense', {
        dt: [
          ['text', '{bc}a mark'],
          ['uns', [[['text', 'often used in plural'], ['vis', [{ t: 'See the {it}notae{/it} below.' }]]]]],
          ['ca', { intro: 'called also', cats: [{ cat: 'notum' }] }]
        ]
      }]]]
    }]
  }]
};
r = run('nota');
assert(r.result.content.text.includes('a mark — often used in plural; called also notum'));
assert(r.result.content.text.includes('> See the *notae* below.'));

// 9. dros phrase lookup
resetState();
response = {
  response: { statusCode: 200 },
  data: [{
    meta: { id: 'take', stems: ['take', 'take off'] },
    hwi: { hw: 'take' },
    fl: 'verb',
    def: [{ sseq: [[['sense', { dt: [['text', '{bc}to seize']] }]]] }],
    dros: [{
      drp: 'take off',
      def: [{ sseq: [[['sense', { sn: '1', dt: [['text', '{bc}to leave the ground']] }]]] }]
    }]
  }]
};
r = run('take off');
assert(r.result.content.text.includes('## take off'));
assert(r.result.content.text.includes('to leave the ground'));
assert(!r.result.content.text.includes('to seize'));

// 10. Token cleaning: mid-sentence {bc}, {sx}, {dxt}, {dx_def}, {dx}, {gloss}, {p_br}, {ds}, {inf}/{sup}, {b_link}
resetState();
response = {
  response: { statusCode: 200 },
  data: [{
    meta: { id: 'tok', stems: ['tok'] },
    hwi: { hw: 'tok' },
    fl: 'noun',
    def: [{
      sseq: [[['sense', {
        dt: [[
          'text',
          '{bc}def{bc}{sx|run:1||1a} {b_link|link:2} {gloss}note{/gloss} H{inf}2{/inf}O 10{sup}-3{/sup} 2{sup}nd{/sup} foo{p_br}bar {ds|t|1||} {dx_def}(see {dxt|bank:2||3}){/dx_def} {dx_def}also {dxt|river||}{/dx_def} {dx}compare {dxt|pond||}{/dx}'
        ]]
      }]]]
    }]
  }]
};
r = run('tok');
const tokText = r.result.content.text;
assert(tokText.includes('def: run 1a link \\[note\\] H₂O 10⁻³ 2nd foo bar (see bank 3) (also river) — compare pond'));
assert(!tokText.includes('def :'));
assert(!tokText.includes('foobar'));

// 11. Input normalization, diacritics, abbreviations, PDF hyphens, URL parens, languages, suggestions (no footer)
resetState();
response = { response: { statusCode: 200 }, data: ['401(k) plan', '401(k)'] };
r = run('401(k)');
assert(r.result.content.text.includes('Did you mean:'));
assert(r.result.content.text.includes('https://www.merriam-webster.com/dictionary/401%28k%29%20plan'));
assert(r.result.content.text.includes('https://www.merriam-webster.com/dictionary/401%28k%29'));
assertNoFooter(r.result.content.text);

for (const term of ['naïve', 'vis-à-vis', "raison d'être", 'café', 'Ångström', '3-D', 'R&D']) {
  response = {
    response: { statusCode: 200 },
    data: [{ meta: { id: term, stems: [term] }, hwi: { hw: term }, fl: 'noun', def: [{ sseq: [[['sense', { dt: [['text', '{bc}ok']] }]]] }] }]
  };
  r = run(term);
  assert(r.result && r.result.content.text.includes('ok'), 'Expected lookup success for ' + term);
}

response = {
  response: { statusCode: 200 },
  data: [{ meta: { id: 'e.g.', stems: ['e.g.'] }, hwi: { hw: 'e.g.' }, fl: 'abbreviation', def: [{ sseq: [[['sense', { dt: [['text', '{bc}for example']] }]]] }] }]
};
run('e.g.');
assert.strictEqual(decodeURIComponent(request.url.split('/json/')[1].split('?')[0]), 'e.g.');

run('et al.');
assert.strictEqual(decodeURIComponent(request.url.split('/json/')[1].split('?')[0]), 'et al.');

run('Ph.D.');
assert.strictEqual(decodeURIComponent(request.url.split('/json/')[1].split('?')[0]), 'Ph.D.');

run('testword.');
assert.strictEqual(decodeURIComponent(request.url.split('/json/')[1].split('?')[0]), 'testword');

run('aca\u00ADdemic');
assert.strictEqual(decodeURIComponent(request.url.split('/json/')[1].split('?')[0]), 'academic');

run('well\u2011known');
assert.strictEqual(decodeURIComponent(request.url.split('/json/')[1].split('?')[0]), 'well-known');

assert.strictEqual(run('测试词汇').error.type, 'unsupportedLanguage');
assert.strictEqual(run('hello', { detectFrom: 'zh-Hans', detectTo: 'en' }).error.type, 'unsupportedLanguage');
response = { response: { statusCode: 200 }, data: baseFixture };
r = run('testword', { detectFrom: 'en', detectTo: 'zh-Hans' });
assert.strictEqual(r.result.from, 'en');
assert.strictEqual(r.result.to, 'en');

response = { response: { statusCode: 200 }, data: ['test', 'testing'] };
r = run('tset');
assert(r.result.content.text.includes('Did you mean'));
assertNoFooter(r.result.content.text);

response = { response: { statusCode: 200 }, data: [] };
assert.strictEqual(run('unknown').error.type, 'notFound');

assert.strictEqual(run('A very long paragraph with more than eight words that should not be sent').error.type, 'notFound');

// 12. Native UK/US phonetics, label-only prs ignored, empty optional fields omitted
resetState({ layout: 'native' });
response = {
  response: { statusCode: 200 },
  data: [{
    meta: { id: 'colour2', stems: ['colour2'] },
    hwi: {
      hw: 'colour2',
      prs: [
        { l: 'also' },
        { l: 'British', mw: 'ˈkʌl-ə', sound: { audio: 'colour01' } }
      ]
    },
    fl: 'noun',
    def: [{ sseq: [[['sense', { dt: [['text', '{bc}hue']] }]]] }]
  }]
};
r = run('colour2');
assert.strictEqual(r.result.content, undefined);
assert.strictEqual(r.result.toDict.phonetics.length, 1);
assert.strictEqual(r.result.toDict.phonetics[0].type, 'uk');
assert.strictEqual(r.result.toDict.phonetics[0].value, 'ˈkʌl-ə');
assert.strictEqual(r.result.toDict.exchanges, undefined);
assert.strictEqual(r.result.toDict.additions, undefined);

// 13. Dual-key behavior: default collegiate-only ignores learnersApiKey and makes only 1 call
resetState({ apiKey: 'col-key', learnersApiKey: 'lrn-key' });
response = { response: { statusCode: 200 }, data: baseFixture };
r = run('testword');
assert.strictEqual(calls, 1);
assert(requests[0].url.includes('/references/collegiate/json/testword?key=col-key'));
assertNoFooter(r.result.content.text);
assert(!r.result.content.text.includes('### Collegiate'));

// 14. Learner's only mode: endpoint, key, ipa, altprs (Brit -> uk), snote, sphrasev, app-shortdef
resetState({ dictionary: 'learners', apiKey: '', learnersApiKey: 'lrn-key', layout: 'rich' });
const learnersEntry = {
  meta: { id: 'make:1', stems: ['make', 'makes'] },
  hwi: {
    hw: 'make',
    prs: [{ ipa: 'ˈmeɪk', sound: { audio: 'make0001' } }],
    altprs: [{ l: 'Brit', ipa: 'ˈmeɪk' }]
  },
  fl: 'verb',
  def: [{
    sseq: [[['sense', {
      sn: '1',
      sphrasev: { phsls: ['informal'], phrs: [{ pva: 'make up for' }] },
      dt: [
        ['text', '{bc}to create or produce {b_link|something:1}'],
        ['snote', [['t', 'Used with {it}for{/it} in idioms'], ['vis', [{ t: 'They tried to {it}make{/it} up for lost time.' }]]]]
      ]
    }]]]
  }]
};
response = { response: { statusCode: 200 }, data: [learnersEntry] };
r = run('make');
assert.strictEqual(calls, 1);
assert(requests[0].url.includes('/references/learners/json/make?key=lrn-key'));
assert(r.result.content.text.includes('/ˈmeɪk/'));
assert(r.result.content.text.includes('*Brit* /ˈmeɪk/'));
assert(r.result.content.text.includes('*informal, make up for*'));
assert(r.result.content.text.includes('to create or produce something — Used with for in idioms'));
assert(r.result.content.text.includes('> They tried to *make* up for lost time.'));
assertNoFooter(r.result.content.text);
assert(!r.result.content.text.includes("### Learner's"));

// Learner's suggestions link to Britannica without footer
response = { response: { statusCode: 200 }, data: ['make', 'makes'] };
r = run('makk');
assert(r.result.content.text.includes('https://www.britannica.com/dictionary/make'));
assertNoFooter(r.result.content.text);

// Learner's app-shortdef fallback + Native UK detection from Brit
resetState({ dictionary: 'learners', apiKey: '', learnersApiKey: 'lrn-key', layout: 'native' });
response = {
  response: { statusCode: 200 },
  data: [{
    meta: {
      id: 'colour3',
      stems: ['colour3'],
      'app-shortdef': { hw: 'colour3', fl: 'noun', def: ['{bc}British spelling of color'] }
    },
    hwi: {
      hw: 'co*lour3',
      prs: [{ ipa: 'ˈkʌlɚ' }],
      altprs: [{ l: 'Brit', ipa: 'ˈkʌlə' }]
    }
  }]
};
r = run('colour3');
assert.strictEqual(r.result.content, undefined);
assert.strictEqual(r.result.toDict.parts[0].part, 'noun');
assert.strictEqual(r.result.toDict.parts[0].means[0], 'British spelling of color');
assert.strictEqual(r.result.toDict.phonetics[0].type, 'us');
assert.strictEqual(r.result.toDict.phonetics[1].type, 'uk');
assert.strictEqual(r.result.toDict.phonetics[1].value, 'ˈkʌlə');

// 15. Both mode: Rich dual sections without footer; Native prefixes + IPA priority + no content
resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: 'lrn-key', layout: 'rich' });
const colApple = [{
  meta: { id: 'apple', stems: ['apple', 'apples'] },
  hwi: { hw: 'ap*ple', prs: [{ mw: 'ˈa-pəl', sound: { audio: 'apple001' } }] },
  fl: 'noun',
  def: [{ sseq: [[['sense', { sn: '1', dt: [['text', '{bc}fleshy pome fruit']] }]]] }]
}];
const lrnApple = [{
  meta: { id: 'apple', stems: ['apple', 'apples'] },
  hwi: { hw: 'ap*ple', prs: [{ ipa: 'ˈæpəl', sound: { audio: 'apple001' } }] },
  fl: 'noun',
  def: [{ sseq: [[['sense', { sn: '1', dt: [['text', '{bc}a round fruit with red or green skin']] }]]] }]
}];
responder = p => p.url.includes('/learners/')
  ? { response: { statusCode: 200 }, data: lrnApple }
  : { response: { statusCode: 200 }, data: colApple };

r = run('apple');
assert.strictEqual(calls, 2);
assert(requests.some(req => req.url.includes('/collegiate/json/apple?key=col-key')));
assert(requests.some(req => req.url.includes('/learners/json/apple?key=lrn-key')));
const bothRich = r.result.content.text;
assert(bothRich.includes('### Collegiate®'));
assert(bothRich.includes("### Learner's"));
assert(bothRich.includes('fleshy pome fruit'));
assert(bothRich.includes('a round fruit with red or green skin'));
assertNoFooter(bothRich);

resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: 'lrn-key', layout: 'native' });
responder = p => p.url.includes('/learners/')
  ? { response: { statusCode: 200 }, data: lrnApple }
  : { response: { statusCode: 200 }, data: colApple };
r = run('apple');
assert.strictEqual(r.result.content, undefined);
assert.strictEqual(r.result.toDict.parts[0].part, 'Collegiate® · noun');
assert.strictEqual(r.result.toDict.parts[1].part, "Learner's · noun");
assert.strictEqual(r.result.toDict.phonetics[0].value, 'ˈæpəl');

// 16. Both mode with missing learnersApiKey fails immediately with 0 HTTP requests
resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: '' });
r = run('apple');
assert.strictEqual(calls, 0);
assert.strictEqual(r.error.type, 'secretKey');
assert(r.error.message.includes("Learner's API Key"));

// 17. Both mode partial fallback: Collegiate succeeds while Learner's returns [] or 429
resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: 'lrn-key', layout: 'rich' });
responder = p => p.url.includes('/learners/')
  ? { response: { statusCode: 200 }, data: [] }
  : { response: { statusCode: 200 }, data: colApple };
r = run('apple');
assert.strictEqual(calls, 2);
assert(r.result.content.text.includes('fleshy pome fruit'));
assert(!r.result.content.text.includes('### Collegiate'));
assert(!r.result.content.text.includes('unavailable'));
assertNoFooter(r.result.content.text);

resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: 'lrn-key', layout: 'rich' });
responder = p => p.url.includes('/learners/')
  ? { response: { statusCode: 429 } }
  : { response: { statusCode: 200 }, data: colApple };
r = run('apple');
assert(r.result.content.text.includes('fleshy pome fruit'));
assert(r.result.content.text.includes("Learner's unavailable:"));
assertNoFooter(r.result.content.text);

// 18. Both mode merged deduplicated suggestions without footer
resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: 'lrn-key', layout: 'rich' });
responder = p => p.url.includes('/learners/')
  ? { response: { statusCode: 200 }, data: ['apple', 'apply', 'maple'] }
  : { response: { statusCode: 200 }, data: ['apple', 'ample'] };
r = run('aple');
assert(r.result.content.text.includes('Did you mean:'));
assert(r.result.content.text.includes('[apple]'));
assert(r.result.content.text.includes('[ample]'));
assert(r.result.content.text.includes('[apply]'));
assert(r.result.content.text.includes('[maple]'));
assert.strictEqual(r.result.content.text.match(/\[apple\]/g).length, 1);
assertNoFooter(r.result.content.text);

// 19. Dual-source pluginValidate behavior
const validTestCol = [{ meta: { id: 'test:1', stems: ['test'] }, hwi: { hw: 'test' }, fl: 'noun', def: [{ sseq: [[['sense', { dt: [['text', '{bc}trial']] }]]] }] }];
const validTestLrn = [{ meta: { id: 'test:1', stems: ['test'] }, hwi: { hw: 'test' }, fl: 'noun', def: [{ sseq: [[['sense', { dt: [['text', '{bc}exam']] }]]] }] }];

// Default collegiate-only ignores missing learnersApiKey
resetState({ dictionary: 'collegiate', apiKey: 'col-key', learnersApiKey: '' });
response = { response: { statusCode: 200 }, data: validTestCol };
assert.deepStrictEqual(JSON.parse(JSON.stringify(runValidate())), { result: true });
assert.strictEqual(calls, 1);

// Learner's only validates learnersApiKey
resetState({ dictionary: 'learners', apiKey: '', learnersApiKey: 'lrn-key' });
responder = p => p.url.includes('/learners/')
  ? { response: { statusCode: 200 }, data: validTestLrn }
  : { response: { statusCode: 403 } };
assert.deepStrictEqual(JSON.parse(JSON.stringify(runValidate())), { result: true });
assert.strictEqual(calls, 1);
assert(requests[0].url.includes('/learners/json/test?key=lrn-key'));

// Both succeeds when both keys succeed
resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: 'lrn-key' });
responder = p => p.url.includes('/learners/')
  ? { response: { statusCode: 200 }, data: validTestLrn }
  : { response: { statusCode: 200 }, data: validTestCol };
assert.deepStrictEqual(JSON.parse(JSON.stringify(runValidate())), { result: true });
assert.strictEqual(calls, 2);

// Both fails with 0 calls if learnersApiKey is missing
resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: '' });
v = runValidate();
assert.strictEqual(calls, 0);
assert.strictEqual(v.result, false);
assert.strictEqual(v.error.type, 'secretKey');

// Both fails if Learner's returns HTTP 200 invalid key text
resetState({ dictionary: 'both', apiKey: 'col-key', learnersApiKey: 'bad-lrn-key' });
responder = p => p.url.includes('/learners/')
  ? { response: { statusCode: 200 }, data: 'Invalid API key. Not subscribed for this reference.' }
  : { response: { statusCode: 200 }, data: validTestCol };
v = runValidate();
assert.strictEqual(v.result, false);
assert.strictEqual(v.error.type, 'secretKey');
assert(v.error.message.includes("Learner's"));

console.log('PASS: all modular, dual-source, footer-free, MW parsing, error handling, input normalization, and layout checks passed.');
