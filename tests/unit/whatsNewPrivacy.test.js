// What's new and the update stay private (CONTRACT 31, W9), a scan of the source like
// leaveAskPrivacy.test.js: the files of src/modules/whatsNew, src/components/whatsNew,
// src/components/update, src/config/whatsNew.js and the two whats-new routes import nothing from
// Slack, the AI modules, notifications, push or the audit log, by any spelling of the path
// (`@/modules/...` or a relative one); the words name a role, never a person of the demo data;
// and the scan reads the files it should, so it can't silently find nothing.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WHATS_NEW } from '@/config/whatsNew';

const ROOT = path.resolve(import.meta.dirname, '../..');
const FOLDERS = ['src/modules/whatsNew', 'src/components/whatsNew', 'src/components/update'];
const FILES = [
  'src/config/whatsNew.js',
  'src/app/api/whats-new/route.js',
  'src/app/api/whats-new/seen/route.js',
];
const BANNED = ['slack', 'ai[A-Za-z]*', 'notifications', 'push', 'audit'];
const IMPORT = /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]/g;

/** Every .js and .jsx file under a folder of the project, as paths from the root. */
function sourceFiles(folder) {
  const found = [];
  for (const entry of fs.readdirSync(path.join(ROOT, folder), { withFileTypes: true })) {
    const relative = `${folder}/${entry.name}`;
    if (entry.isDirectory()) found.push(...sourceFiles(relative));
    else if (/\.jsx?$/.test(entry.name)) found.push(relative);
  }
  return found;
}

/** The module a specifier names, as a path from the root ('@/modules/slack' → src/modules/slack). */
function resolved(file, specifier) {
  if (specifier.startsWith('@/')) return `src/${specifier.slice(2)}`;
  if (specifier.startsWith('.')) {
    return path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
  }
  return specifier;
}

const BANNED_PATH = new RegExp(`^src/modules/(?:${BANNED.join('|')})(?:/|\\.js$|$)`);
const scanned = () => [...FOLDERS.flatMap(sourceFiles), ...FILES];

describe("What's new privacy", () => {
  it('reads every file it should', () => {
    const files = scanned();
    for (const name of [
      'src/modules/whatsNew/rules.js',
      'src/modules/whatsNew/service.js',
      'src/components/whatsNew/WhatsNewWindow.jsx',
      'src/components/whatsNew/whatsNewClient.js',
      'src/app/api/whats-new/seen/route.js',
    ]) {
      expect(files).toContain(name);
    }
    expect(files.length).toBeGreaterThanOrEqual(12);
  });

  it('imports nothing from Slack, the AI, notifications, push or the audit log', () => {
    const found = [];
    for (const file of scanned()) {
      const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
      for (const match of text.matchAll(IMPORT)) {
        const target = resolved(file, match[1] ?? match[2]);
        if (BANNED_PATH.test(target)) found.push(`${file} → ${target}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('knows a banned import when it sees one (the scan works)', () => {
    const probe = 'src/modules/whatsNew/x.js';
    for (const specifier of [
      '@/modules/slack',
      '@/modules/slack/queue',
      '@/modules/aiPolish',
      '../notifications',
      '../push/index.js',
      '@/modules/audit',
    ]) {
      expect(BANNED_PATH.test(resolved(probe, specifier))).toBe(true);
    }
    expect(BANNED_PATH.test(resolved(probe, '@/modules/attendance'))).toBe(false);
    expect(BANNED_PATH.test(resolved(probe, '@/modules/preferences'))).toBe(false);
  });

  it('names roles in the words, never a person who can use Daybook', async () => {
    const { PEOPLE } = await import('../../db/demo/people.js');
    const words = JSON.stringify(
      WHATS_NEW.map((entry) => entry.slides.map(({ title, lines }) => ({ title, lines }))),
    );
    for (const person of PEOPLE) {
      expect(words).not.toContain(person.name.split(' ')[0]);
    }
    for (const role of ['HR', 'an Admin', 'another Admin']) expect(words).toContain(role);
  });
});
