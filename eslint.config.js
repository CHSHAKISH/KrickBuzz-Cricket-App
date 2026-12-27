import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** Keeps dependencies pointing inwards: interfaces/infrastructure -> application -> domain. */
const forbidLayers = (...layers) => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: layers.map((layer) => ({
        group: [`**/${layer}/**`],
        message: `This layer must not depend on ${layer}.`,
      })),
    },
  ],
});

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**', 'Project docs/**'] },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['vitest.config.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  { files: ['apps/web/**/*.{ts,tsx}'], ...reactHooks.configs.flat.recommended },
  {
    files: ['apps/web/public/*.js'],
    languageOptions: {
      globals: { document: 'readonly', localStorage: 'readonly', matchMedia: 'readonly' },
    },
  },
  {
    files: ['apps/web/service-worker.js'],
    languageOptions: {
      globals: {
        caches: 'readonly',
        fetch: 'readonly',
        FILES: 'readonly',
        Request: 'readonly',
        self: 'readonly',
        setTimeout: 'readonly',
        URL: 'readonly',
        VERSION: 'readonly',
      },
    },
  },
  {
    files: ['apps/server/src/domain/**/*.ts'],
    rules: forbidLayers('application', 'infrastructure', 'interfaces', 'config'),
  },
  {
    files: ['apps/server/src/application/**/*.ts'],
    rules: forbidLayers('infrastructure', 'interfaces', 'config'),
  },
  prettier,
);
