// Every leave read carries the times (CONTRACT 32 H10): a file under src/ that calls knex on a
// leave table (leave_entries or leave_requests, either spelling) and selects `part` also calls
// timeColumns (attendance/migration023.js), so no reader can show an hours leave as its carrier
// half by forgetting the two columns. The list the scan finds holds at least the four repositories
// of H10, so the scan can't go quiet when a path or a pattern changes.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const SRC = path.join(ROOT, 'src');
/** A knex table call naming a leave table: db('leaveEntries as l'), trx('leave_requests'), … */
const LEAVE_TABLE = /\(\s*['"](leaveEntries|leaveRequests|leave_entries|leave_requests)\b/;
/** A column `part`, with or without a table alias: 'part', 'l.part', 'e.part as entryPart'. */
const PART_COLUMN = /['"`](?:\w+\.)?part(?:\s+as\s+\w+)?['"`]/;
const TIME_COLUMNS = /\btimeColumns\(/;
const REPOSITORIES = [
  'src/modules/attendance/calendarRepo.js',
  'src/modules/attendance/calendarWriteRepo.js',
  'src/modules/attendance/leaveAskRepo.js',
  'src/modules/attendance/monthRepo.js',
];

/** Every .js and .jsx file under `dir`. */
function sourceFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) found.push(...sourceFiles(full));
    else if (/\.(js|jsx|mjs)$/.test(name)) found.push(full);
  }
  return found;
}

const relative = (file) => path.relative(ROOT, file).split(path.sep).join('/');

/** The files that read a leave table's `part`, with whether they call timeColumns. */
function leaveReaders() {
  return sourceFiles(SRC)
    .map((file) => ({ file: relative(file), text: readFileSync(file, 'utf8') }))
    .filter(({ text }) => LEAVE_TABLE.test(text) && PART_COLUMN.test(text))
    .map(({ file, text }) => ({ file, times: TIME_COLUMNS.test(text) }));
}

describe('leave reads with times (H10)', () => {
  it('finds at least the four repositories', () => {
    const files = leaveReaders().map((reader) => reader.file);
    expect(files).toEqual(expect.arrayContaining(REPOSITORIES));
  });

  it('every file that reads a leave table and selects part calls timeColumns', () => {
    const missing = leaveReaders()
      .filter((reader) => !reader.times)
      .map((reader) => reader.file);
    expect(missing).toEqual([]);
  });

  it('the patterns see what they are meant to', () => {
    expect(LEAVE_TABLE.test("trx('leaveEntries as l')")).toBe(true);
    expect(LEAVE_TABLE.test('db( "leave_requests")')).toBe(true);
    expect(LEAVE_TABLE.test("db('leaveEntriesArchive')")).toBe(false);
    expect(PART_COLUMN.test("'e.part as entryPart'")).toBe(true);
    expect(PART_COLUMN.test("select('id', 'part')")).toBe(true);
    expect(PART_COLUMN.test("'partLabel'")).toBe(false);
    expect(TIME_COLUMNS.test("query.select(timeColumns('l'))")).toBe(true);
  });
});
