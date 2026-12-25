// How much one account may hold, and how fast it may fill. The numbers are far above what anyone
// does by hand. They stop one person from using up the room, or the day's writes, of everyone.

/** Visits and places to try. */
export const mostEntries = 10_000;
export const mostPhotos = 5000;
/** All the text together. */
export const mostBytes = 20 * 1024 * 1024;
/** Visits and places to try that one person has in one list. The phone checks the same number. */
export const mostInList = 500;
/** Database rows, which is about 4,000 new visits. The free plan has 100,000 a day for everyone. */
const mostWrittenInDay = 25_000;

const today = "unixepoch() / 86400";

export async function hasWrittenTooMuch(db: D1Database, personId: string) {
	const row = await db
		.prepare(
			`SELECT 1 FROM diary_totals WHERE person_id = ? AND written_on = ${today} AND written >= ?`,
		)
		.bind(personId, mostWrittenInDay)
		.first();
	return row !== null;
}

export const noteWritten = (db: D1Database, personId: string, results: Array<D1Result>) =>
	db
		.prepare(
			`UPDATE diary_totals SET written_on = ${today},
				written = iif(written_on = ${today}, written, 0) + ?2
			WHERE person_id = ?1`,
		)
		.bind(
			personId,
			results.reduce((sum, { meta }) => sum + meta.rows_written, 0),
		)
		.run();

/** Whether there is room for one more photo, or it is there already. */
export async function hasRoomForPhoto(
	db: D1Database,
	personId: string,
	visitId: string,
	photo: string,
) {
	const row = await db
		.prepare(
			`SELECT 1 FROM diary_totals WHERE person_id = ?1 AND (photos < ?4
				OR EXISTS (SELECT 1 FROM diary_photos
					WHERE person_id = ?1 AND visit_id = ?2 AND photo = ?3))`,
		)
		.bind(personId, visitId, photo, mostPhotos)
		.first();
	return row !== null;
}
