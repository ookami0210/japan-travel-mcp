/**
 * Order-independent choices for Wikidata fields that come back as several
 * SPARQL rows.
 *
 * An item can have more than one P131 ancestor with a local government code
 * (its town and its prefecture), more than one P625 point and more than one
 * P856 site. The endpoint returns those rows in no fixed order, so keeping
 * the first row made the master flip between values from run to run, and
 * every flip looked like new input to the description translator. These
 * helpers pick the same value whatever the row order.
 */

/** A prefecture code is `XX000C`; anything else is a municipality or ward. */
export function isPrefectureCode(code: string): boolean {
  return /^\d{2}000\d$/.test(code);
}

/**
 * True when `next` should replace `cur` as the item's administrative area.
 * A municipality beats its prefecture; between two municipalities the higher
 * code wins, which puts a designated city's ward (141011) ahead of the city
 * (141003).
 */
export function preferAdminCode(cur: string | null, next: string | null): boolean {
  if (!next) return false;
  if (!cur) return true;
  const curPref = isPrefectureCode(cur);
  const nextPref = isPrefectureCode(next);
  if (curPref !== nextPref) return curPref;
  return next > cur;
}

type Point = { lat: number; lng: number };

/** True when `next` should replace `cur`: the southernmost, then westernmost point. */
export function preferCoordinate(cur: Point | null, next: Point | null): boolean {
  if (!next) return false;
  if (!cur) return true;
  return next.lat < cur.lat || (next.lat === cur.lat && next.lng < cur.lng);
}

/** True when `next` should replace `cur`: the lexically smallest value. */
export function preferString(cur: string | null, next: string | null): boolean {
  if (!next) return false;
  return !cur || next < cur;
}
