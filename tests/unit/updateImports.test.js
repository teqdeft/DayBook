// Static imports only (CONTRACT 31, Changes to existing modules): an old tab of one build talks to
// the server of the next, and a lazy chunk of the old build is gone from the server after Restart.
// So nothing under src/components/update or src/components/whatsNew loads code later (no
// next/dynamic, React's lazy or import()), and the pictures are plain <img> (no next/image). A
// scan of the source, comments left out (a JSDoc `import('react')` type is not an import).
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FOLDERS = ['src/components/update', 'src/components/whatsNew'];
const LATER = [
  ['next/dynamic', /['"]next\/dynamic['"]/],
  ['lazy(', /\blazy\s*\(/],
  ['import(', /\bimport\s*\(/],
  ['next/image', /['"]next\/image['"]/],
];

/** Code without its comments (a `//` after a colon or a quote is kept: a URL, a string). */
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

/** Every .js and .jsx file under a folder, as paths from the root. */
const sourceFiles = (folder) =>
  readdirSync(folder, { recursive: true })
    .map((name) => `${folder}/${name.replaceAll('\\', '/')}`)
    .filter((file) => /\.jsx?$/.test(file));

/** The words of LATER that a piece of code uses. */
const wordsIn = (text) =>
  LATER.filter(([, pattern]) => pattern.test(strip(text))).map(([word]) => word);

describe('the update and What’s new code', () => {
  it('is there to scan', () => {
    for (const folder of FOLDERS) {
      expect([folder, sourceFiles(folder).length > 0]).toEqual([folder, true]);
    }
  });

  it('imports everything statically and uses no next/image', () => {
    const found = FOLDERS.flatMap(sourceFiles).flatMap((file) =>
      wordsIn(readFileSync(file, 'utf8')).map((word) => `${file}: ${word}`),
    );
    expect(found).toEqual([]);
  });

  it('catches each of those words, and not a JSDoc type', () => {
    expect(wordsIn("import dynamic from 'next/dynamic';")).toEqual(['next/dynamic']);
    expect(wordsIn('const Slides = lazy(() => null);')).toEqual(['lazy(']);
    expect(wordsIn("const mod = await import('./x'); // later")).toEqual(['import(']);
    expect(wordsIn("import Image from 'next/image';")).toEqual(['next/image']);
    expect(wordsIn("/** @param {import('react').ReactNode} node */\nconst a = 1;")).toEqual([]);
    expect(wordsIn("// const Slides = lazy(() => import('./Slides'));")).toEqual([]);
    expect(wordsIn("const url = 'https://x.test'; const b = import('./b');")).toEqual(['import(']);
  });
});
