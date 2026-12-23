// The size guide (CONTRACT 3; CONTRACT 31, Modules: every file under 300 lines and every function
// under 50) for the update pop-up and What's new code. ESLint's own size rules measure them, as
// tests/unit/boardCodeSize.test.js does: every line from a function's first to its last. Only the
// functions section 31's As built accepts stay over 50: the closure factories `createFlow` and
// `waitForServer`, and the engine's `UpdateEngine` and `LandedToast`.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

const FOLDERS = ['src/components/update', 'src/components/whatsNew'];
const ACCEPTED = [
  "src/components/update/useUpdateFlow.js Function 'createFlow'",
  "src/components/update/serverWait.js Function 'waitForServer'",
  'src/components/update/serverWait.js Arrow function', // waitForServer's own Promise body
  "src/components/update/UpdateEngine.jsx Function 'UpdateEngine'",
  "src/components/update/UpdateEngine.jsx Function 'LandedToast'",
];

const linter = new Linter({ configType: 'flat' });
const SIZE_RULE_IDS = new Set(['max-lines-per-function', 'max-lines']); // not the files' other rules
const SIZE_RULES = [
  {
    files: ['**/*.js', '**/*.jsx'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'max-lines-per-function': ['error', { max: 50 }],
      'max-lines': ['error', { max: 300 }],
    },
  },
];

/** Every function over 50 lines, or file over 300, as "file message" (a parse error too). */
function sizeProblems(file) {
  const filename = file.endsWith('.jsx') ? 'check.jsx' : 'check.js';
  return linter
    .verify(readFileSync(file, 'utf8'), SIZE_RULES, { filename })
    .filter((message) => message.fatal || SIZE_RULE_IDS.has(message.ruleId))
    .map((message) => `${file} ${message.message}`);
}

const FILES = FOLDERS.flatMap((folder) =>
  readdirSync(folder)
    .filter((name) => /\.jsx?$/.test(name))
    .map((name) => path.posix.join(folder, name)),
);

describe("the update and What's new code (CONTRACT 31, Modules)", () => {
  it('measures every file of both folders', () => {
    expect(FILES).toContain('src/components/whatsNew/WhatsNewSlides.jsx');
    expect(FILES).toContain('src/components/update/UpdateDialog.jsx');
    expect(FILES.length).toBeGreaterThan(20);
  });

  it('keeps every file under 300 lines and every function under 50, but the accepted ones', () => {
    const problems = FILES.flatMap(sizeProblems).filter(
      (problem) => !ACCEPTED.some((accepted) => problem.startsWith(accepted)),
    );
    expect(problems).toEqual([]);
  });
});
