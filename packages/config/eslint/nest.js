import globals from 'globals';
import tseslint from 'typescript-eslint';
import base from './base.js';

/**
 * NestJS config. Decorator metadata needs runtime (value) imports of injected classes,
 * so consistent-type-imports is disabled here.
 * TODO(debt): enforce module boundaries (import other modules only via their index.ts)
 * with eslint-plugin-boundaries once more than identity/system modules exist.
 */
export default tseslint.config(...base, {
  languageOptions: { globals: { ...globals.node } },
  rules: {
    '@typescript-eslint/consistent-type-imports': 'off',
  },
});
