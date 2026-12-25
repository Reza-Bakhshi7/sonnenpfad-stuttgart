import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'public/', 'data/', '.wrangler/'] },
  js.configs.recommended,
  { files: ['src/**'], languageOptions: { globals: globals.browser } },
  { files: ['src/workers/**'], languageOptions: { globals: globals.worker } },
  { files: ['worker/**'], languageOptions: { globals: globals.serviceworker } },
  { files: ['*.js', 'scripts/**', 'pipeline/**', 'tests/**'], languageOptions: { globals: globals.node } },
];
