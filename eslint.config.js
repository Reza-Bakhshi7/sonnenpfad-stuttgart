import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'public/', 'data/', '.wrangler/'] },
  js.configs.recommended,
  {
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'AssignmentExpression[left.property.name=/^on/] > ArrowFunctionExpression[body.type="LogicalExpression"]',
          message:
            'A handler that returns false cancels the event, for example a click on a link. Use braces.',
        },
      ],
    },
  },
  { files: ['src/**'], languageOptions: { globals: globals.browser } },
  { files: ['src/workers/**'], languageOptions: { globals: globals.worker } },
  { files: ['worker/**'], languageOptions: { globals: globals.serviceworker } },
  { files: ['*.js', 'scripts/**', 'pipeline/**', 'tests/**'], languageOptions: { globals: globals.node } },
];
