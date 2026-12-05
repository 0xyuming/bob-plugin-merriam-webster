/* Dictionary sources and configuration helpers (ES5). */
var SOURCES = {
  collegiate: {
    id: 'collegiate',
    name: "Merriam-Webster's Collegiate® Dictionary",
    shortName: 'Collegiate®',
    keyOption: 'apiKey',
    keyLabel: 'Collegiate API Key',
    api: 'https://www.dictionaryapi.com/api/v3/references/collegiate/json/',
    website: 'https://www.merriam-webster.com/dictionary/'
  },
  learners: {
    id: 'learners',
    name: "Merriam-Webster's Learner's Dictionary",
    shortName: "Learner's",
    keyOption: 'learnersApiKey',
    keyLabel: "Learner's API Key",
    api: 'https://www.dictionaryapi.com/api/v3/references/learners/json/',
    website: 'https://www.britannica.com/dictionary/'
  }
};

function supportLanguages() {
  return ['auto', 'en', 'zh-Hans', 'zh-Hant'];
}

function getEnabledSources() {
  var mode = $option.dictionary || 'collegiate';
  if (mode === 'learners') return [SOURCES.learners];
  if (mode === 'both') return [SOURCES.collegiate, SOURCES.learners];
  return [SOURCES.collegiate];
}

function getConfig() {
  return {
    layout: $option.layout || 'rich',
    limit: $option.detail === 'extended' ? 20 : 5,
    examples: $option.examples !== 'off'
  };
}

module.exports = {
  SOURCES: SOURCES,
  supportLanguages: supportLanguages,
  getEnabledSources: getEnabledSources,
  getConfig: getConfig
};
