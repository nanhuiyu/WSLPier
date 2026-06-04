import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'dist-release',
    'dist-ssr',
    'node_modules',
    'src-tauri/target',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // React 19 compiler-oriented rules are too strict for current async page-loading patterns.
      // Keep exhaustive-deps warnings, but do not fail lint on these migration-only rules yet.
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/purity': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
])
