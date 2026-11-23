export default [{
  files: ['server/src/**/*.js'],
  languageOptions: {
    sourceType: 'commonjs',
    globals: { require: 'readonly', module: 'readonly', process: 'readonly', console: 'readonly', __dirname: 'readonly' }
  },
  rules: {
    eqeqeq: 'error',
    curly: 'error',
    'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }]
  }
}];
