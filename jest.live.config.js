/**
 * The live service check (`npm run test:live`). It runs only the *.live.test.ts files, in plain
 * Node rather than the React Native test environment, because that environment brings its own
 * `fetch` (which the normal tests then hold forever). Node's real `fetch` lets the requests
 * reach the services. The checked code is plain TypeScript in src/lib, so no phone stand-ins are
 * needed. The keys come from .env, loaded by the npm script.
 */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/*.live.test.ts'],
  transform: { '\\.[jt]sx?$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
  // babel-preset-expo reads EXPO_PUBLIC_ keys through expo/virtual/env, which ships untranspiled.
  transformIgnorePatterns: ['/node_modules/(?!expo/virtual/)'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  // One service at a time, so a slow one doesn't starve the others' time limits.
  maxWorkers: 1,
};
