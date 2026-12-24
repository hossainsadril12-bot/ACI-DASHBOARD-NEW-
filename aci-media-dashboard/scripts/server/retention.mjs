// Which backups to keep, what a backup is called, and when the next one is due. Pure: no files and no clock here.

const DAY_MS = 86_400_000;
const DHAKA_MS = 6 * 60 * 60 * 1000; // Bangladesh is UTC+6 all year.
const NIGHTS = 14;
const WEEKS = 13;
const NAME = /^media-mind-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)\.db$/;

/** Dhaka wall time as "YYYY-MM-DDTHH-mm". @param {Date} now */
const dhakaStamp = (now) => new Date(now.getTime() + DHAKA_MS).toISOString().slice(0, 16).replace(":", "-");

/** The name of a backup made now. @param {Date} now @returns {string} */
export const copyName = (now) => `media-mind-${dhakaStamp(now)}.db`;

/** The day in a backup name as "YYYY-MM-DD", or null for a name that is not ours (an impossible date is not ours). @param {string} name */
function dayOf(name) {
  const m = NAME.exec(name);
  if (!m) return null;
  const t = new Date(`${m[1]}T${m[2]}:${m[3]}:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === m[1] ? m[1] : null;
}

/** Moves a day by whole days. @param {string} day @param {number} by */
const addDays = (day, by) => new Date(Date.parse(day) + by * DAY_MS).toISOString().slice(0, 10);

/** The Monday of the day's ISO week. @param {string} day */
const mondayOf = (day) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

/**
 * The names to keep: every copy of the last 14 days, the newest of each of the last 13 ISO weeks (this one included),
 * the newest of every month, and every name that is not a backup of ours. The newest copy is the newest of its month,
 * so it always stays.
 * @param {string[]} names @param {Date} now @returns {Set<string>}
 */
export function keepers(names, now) {
  const today = dhakaStamp(now).slice(0, 10);
  const firstNight = addDays(today, -(NIGHTS - 1));
  const firstWeek = addDays(mondayOf(today), -(WEEKS - 1) * 7);
  /** @type {Set<string>} */
  const keep = new Set();
  /** @type {Map<string, string>} */
  const newest = new Map();
  for (const name of [...names].sort()) {
    const day = dayOf(name);
    if (day === null || day >= firstNight) keep.add(name);
    if (day === null) continue;
    // Names sort by time, so the last one written for a key is the newest.
    newest.set(`month ${day.slice(0, 7)}`, name);
    if (day >= firstWeek) newest.set(`week ${mondayOf(day)}`, name);
  }
  for (const name of newest.values()) keep.add(name);
  return keep;
}

/** Milliseconds until the next 02:30 in Dhaka, always more than 0. @param {Date} now @returns {number} */
export function msUntilNextRun(now) {
  const sinceMidnight = (now.getTime() + DHAKA_MS) % DAY_MS;
  const wait = 2.5 * 60 * 60 * 1000 - sinceMidnight;
  return wait > 0 ? wait : wait + DAY_MS;
}
