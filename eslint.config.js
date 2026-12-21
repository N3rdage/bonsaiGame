// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  {
    // Agent worktrees live under .claude/ (git-ignored); linting them runs ESLint out of heap.
    ignores: [
      'archive/**',
      'blog/**',
      'dist/**',
      'dev-dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      '.claude/**',
      'api/dist/**',
      // The save sync Functions glue and table adapter import api/'s own packages, which the
      // root does not install; `npm run build` in api/ type-checks them. The rest of api/src is
      // linted, type-checked (tsconfig.json) and tested (vite.config.ts) by the root gates.
      'api/src/functions/**',
      'api/src/tableSaveStore.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unnecessary-condition': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    // Babylon.js declares classes such as StandardMaterial over mixin bases
    // (a constructor-typed const), which this rule cannot follow back to
    // Material, so every Babylon material assignment reads as a non-instance.
    files: ['src/world3d/**/*.ts'],
    rules: { '@typescript-eslint/no-unsafe-class-instance-assignment': 'off' },
  },
  {
    // Plain JavaScript: the root configs and the art generators (Node
    // scripts, not in any tsconfig project) get @eslint/js recommended and
    // the global browser+node globals, without the type-checked rules.
    files: ['**/*.js', 'art/**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
