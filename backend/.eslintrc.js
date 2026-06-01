module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: true,
    tsconfigRootDir: __dirname,
    sourceType: 'module',
  },

  env: {
    browser: true,
    node: true,
    es2021: true,
  },

  plugins: ['@typescript-eslint', 'prettier', 'unused-imports'],

  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:prettier/recommended',
  ],

  ignorePatterns: [
    'node_modules',
    'dist',
    'build',
    '.next',
    '*.config.js',
  ],

  rules: {
    // ---------- CLEAN CODE ----------
    'prettier/prettier': 'error',

    // Xoá import thừa
    'unused-imports/no-unused-imports': 'error',

    // Xử lý biến không dùng
    '@typescript-eslint/no-unused-vars': [
      'error',
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
    ],

    // Không console.log khi production
    'no-console': ['error', { allow: ['warn', 'error'] }],

    // Bắt buộc return type
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',

    // Chặn any
    '@typescript-eslint/no-explicit-any': 'warn',

  },
  overrides: [
    {
      files: ['test/**/*.ts', '**/*.spec.ts', 'src/types/**/*.d.ts'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'off',
      },
    },
  ],
};
