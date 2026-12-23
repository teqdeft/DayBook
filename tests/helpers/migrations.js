// Migration test helpers (CONTRACT 32, Tests). Since 023 a test that takes one migration down
// must first take down every later one: knex's migrate.down() undoes only the latest, so a bare
// down() or a named down of 022 would now undo 023 or fail. rollBackTo undoes the latest
// migration again and again until `name` itself is down, so the tests keep working whatever
// migrations come after.
/**
 * Runs db.migrate.down() one migration at a time while `name` is still in the completed list,
 * so `name` and every migration after it end up down.
 * @param {import('knex').Knex} db
 * @param {string} name a migration file name, e.g. '022_leave_requests.js'
 * @returns {Promise<string[]>} the names taken down, latest first
 */
export async function rollBackTo(db, name) {
  const taken = [];
  for (;;) {
    const [completed] = await db.migrate.list();
    const names = completed.map((item) => (typeof item === 'string' ? item : item.name));
    if (!names.includes(name)) return taken;
    const latest = names.at(-1);
    await db.migrate.down();
    taken.push(latest);
  }
}
