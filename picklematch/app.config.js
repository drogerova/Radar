// The shareable web demo (scripts/build-demo.mjs) is hosted under an unknown
// path, so it is built with a placeholder base URL that is resolved at runtime.
module.exports = ({ config }) =>
  process.env.EXPO_PUBLIC_DEMO === '1'
    ? { ...config, experiments: { ...config.experiments, baseUrl: '/__PMBASE__' } }
    : config;
