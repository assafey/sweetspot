// ESLint config for Sweetspot. Self-contained on purpose: the only dev
// dependency is eslint itself (no @eslint/js, no globals package).
// The rules are ESLint's "recommended" set, listed by hand.
//   npx eslint .        (CI runs this on every pull request)

const RECOMMENDED = [
  'constructor-super', 'for-direction', 'getter-return', 'no-async-promise-executor',
  'no-case-declarations', 'no-class-assign', 'no-compare-neg-zero', 'no-cond-assign',
  'no-const-assign', 'no-constant-binary-expression', 'no-constant-condition', 'no-control-regex',
  'no-debugger', 'no-delete-var', 'no-dupe-args', 'no-dupe-class-members', 'no-dupe-else-if',
  'no-dupe-keys', 'no-duplicate-case', 'no-empty-character-class', 'no-empty-pattern',
  'no-empty-static-block', 'no-ex-assign', 'no-extra-boolean-cast', 'no-fallthrough', 'no-func-assign',
  'no-global-assign', 'no-import-assign', 'no-invalid-regexp', 'no-irregular-whitespace',
  'no-loss-of-precision', 'no-misleading-character-class', 'no-new-native-nonconstructor',
  'no-nonoctal-decimal-escape', 'no-obj-calls', 'no-octal', 'no-prototype-builtins', 'no-redeclare',
  'no-regex-spaces', 'no-self-assign', 'no-setter-return', 'no-shadow-restricted-names',
  'no-sparse-arrays', 'no-this-before-super', 'no-undef', 'no-unexpected-multiline', 'no-unreachable',
  'no-unsafe-finally', 'no-unsafe-negation', 'no-unsafe-optional-chaining', 'no-unused-labels',
  'no-unused-private-class-members', 'no-useless-backreference', 'no-useless-catch', 'no-with',
  'require-yield', 'use-isnan', 'valid-typeof',
];

const rules = Object.fromEntries(RECOMMENDED.map((r) => [r, 'error']));
Object.assign(rules, {
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-useless-escape': 'error',
});

const ro = (names) => Object.fromEntries(names.map((n) => [n, 'readonly']));

const COMMON = ro([
  'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask',
  'structuredClone', 'fetch', 'Response', 'Request', 'Headers', 'URL', 'URLSearchParams',
  'AbortController', 'AbortSignal', 'TextEncoder', 'TextDecoder', 'atob', 'btoa', 'crypto',
  'performance', 'globalThis', 'WebSocket', 'Blob', 'FormData', 'Event', 'EventTarget',
]);

const BROWSER = ro([
  'window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'history',
  'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'matchMedia', 'alert',
  'confirm', 'screen', 'devicePixelRatio', 'visualViewport', 'innerWidth', 'innerHeight',
  'HTMLElement', 'HTMLInputElement', 'HTMLCanvasElement', 'Element', 'Node', 'CustomEvent',
  'KeyboardEvent', 'PointerEvent', 'MouseEvent', 'ResizeObserver', 'MutationObserver',
  'IntersectionObserver', 'Image', 'FileReader', 'File', 'DOMParser', 'Path2D',
  'OffscreenCanvas', 'createImageBitmap', 'MediaStream', 'speechSynthesis', 'SpeechRecognition',
  'webkitSpeechRecognition', 'Notification', 'Audio', 'addEventListener', 'removeEventListener',
  'scrollTo', 'CSS',
]);

const NODE = ro(['process', 'Buffer', '__dirname', '__filename', 'require', 'module']);

export default [
  { ignores: ['node_modules/**', 'coverage/**', '.coverage/**', 'dist/**'] },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...COMMON } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules,
  },
  { files: ['js/**/*.js'], languageOptions: { globals: { ...COMMON, ...BROWSER } } },
  { files: ['scripts/**', 'tests/**', 'eslint.config.js'], languageOptions: { globals: { ...COMMON, ...NODE } } },
  // unit tests run browser modules in node with stand-ins (tests/unit/setup.mjs)
  { files: ['tests/unit/**'], languageOptions: { globals: { ...COMMON, ...NODE, ...BROWSER } } },
  {
    // Decaid plugin: a plain script run by Decaid's JS engine
    files: ['sweetspot-visualizer-plugin/plugin.js'],
    languageOptions: { sourceType: 'script', globals: { ...COMMON, ...ro(['host', 'Plugin']) } },
  },
];
