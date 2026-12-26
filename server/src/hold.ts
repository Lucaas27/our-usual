// Holding a report, in two sizes. `held.ts` copies the photos, and lets go of it all afterwards.
//
// By itself, for up to 7 days: when a report says that a child may be in danger, the server holds what
// was reported and the account's details, so that nobody can delete them before we have looked.
//
// By hand, for a year: what the law asks us to keep when we tell the National Crime Agency of child
// sexual abuse, by regulation 8 of SI 2026/268. That takes in the two weeks before. The commands in
// `server/safety/` do it, and docs/safety.md says when.

/**
 * The privacy policy says up to 7 days. Letting go happens three times a day, at most 12 hours apart, so
 * a day less leaves room for one of those to fail.
 */
const daysByItself = 6;

/** Whether `held` is only held by itself. One that is held by hand lasts for longer than this. */
export const isByItself = "(held.sent_at IS NULL AND held.until <= held.held_at + 7 * 86400)";

/** The app never puts more than 6 in a visit, so this only stops someone from filling our storage. */
const mostPhotosByItself = 20;

/** From the two weeks before the thing was shared, and no more than that. */
const inTime = (at: string) => `${at} BETWEEN held.shared_at - 14 * 86400 AND held.shared_at`;

/** Their visits and places to try that others could see, put in a list or changed in that time. */
const theirEntries = (more = "") => `FROM held_reports AS held
	JOIN list_entries AS entry ON entry.person_id = held.person_id
	JOIN lists ON lists.id = entry.list_id AND lists.audience <> 'me'
	JOIN diary ON diary.person_id = entry.person_id AND diary.id = entry.entry_id
		AND diary.body IS NOT NULL ${more}
	WHERE held.id = ?1 AND (${inTime("entry.added_at")} OR ${inTime("diary.changed_at / 1000")})`;

/** What is there already stays as it is, because the first copy is the closest to what was reported. */
const hold = (what: string, body: string, from: string) =>
	`INSERT INTO held_things (report_id, what, body) SELECT ?1, '${what}', ${body} ${from}
		AND ${isByItself}
		AND NOT EXISTS (SELECT 1 FROM held_things WHERE report_id = ?1 AND what = '${what}')`;

const time = (seconds: string) => `datetime(${seconds}, 'unixepoch')`;

/** The same fields as `forOthers` in `server/src/list-entries.ts`: nothing that only its author sees. */
const seenByOthers = `'place', json_object('name', diary.body -> '$.place.name',
		'kind', diary.body -> '$.place.kind', 'overtureId', diary.body -> '$.place.overtureId',
		'address', diary.body -> '$.place.address', 'position', diary.body -> '$.place.position'),
	'visitedOn', diary.body -> '$.visitedOn', 'score', diary.body -> '$.score',
	'wouldGoBack', diary.body -> '$.wouldGoBack', 'dishes', diary.body -> '$.dishes',
	'photos', diary.body -> '$.photos',
	'note', iif(json_type(diary.body, '$.noteShared') = 'true', diary.body ->> '$.note', NULL)`;

/** What a computer said of its photos. Others never saw one that is "waiting" or "flagged". */
const itsChecks = `(SELECT json_group_object(photo, concat_ws(', ', state, said)) FROM photo_checks
	WHERE person_id = diary.person_id AND visit_id = diary.id)`;

/**
 * Whether the visit in `reports` was in the list when it was reported. If not, it is its author's alone.
 * Once the report's own copy is gone, nothing says so any more.
 */
const wasThere = `(reports.entry_id IS NOT NULL AND reports.comment_id IS NULL
	AND (reports.kept IS NULL OR json_type(reports.kept, '$.visit') IS NOT NULL))`;

/**
 * How many photos of what `reports` is about nobody else could see, because a check hid them or hadn't
 * cleared them: of the visit, or of the person.
 */
export const hiddenPhotos = `(SELECT count(*) FROM photo_checks AS hidden
	WHERE hidden.person_id = reports.person_id AND hidden.visit_id = coalesce(reports.entry_id, '')
		AND hidden.state IN ('waiting', 'flagged', 'failed')
		AND iif(reports.entry_id IS NULL,
			reports.list_id IS NULL AND coalesce(reports.kept ->> '$.photos[0]', '') = '', ${wasThere})
		AND hidden.photo NOT IN (SELECT value FROM json_each(reports.kept, '$.photos')))`;

/** What a computer said of the photos of the reported visit. */
const reportedChecks = `(SELECT json_group_object(photo, concat_ws(', ', state, said)) FROM photo_checks
	WHERE person_id = reports.person_id AND visit_id = reports.entry_id AND ${wasThere} HAVING count(*) > 0)`;

const visitPhoto = "'people/' || held.person_id || '/visits/' || diary.id || '/' || photo.value";
const reportPhoto = "'people/' || held.person_id || '/reports/' || held.id || '/' || photo.value";

/** The copy that was made when it was reported, or else the photo itself. */
const reportedPhotos = (
	more = "",
) => `INSERT INTO held_files (report_id, name, source, other_source)
	SELECT held.id, 'reported-' || photo.value, ${reportPhoto},
		iif(reports.entry_id IS NULL, people.photo,
			'people/' || held.person_id || '/visits/' || reports.entry_id || '/' || photo.value)
	FROM held_reports AS held JOIN reports ON reports.id = held.id
		JOIN people ON people.id = held.person_id, json_each(reports.kept, '$.photos') AS photo
	WHERE held.id = ?1 AND ${isByItself} ${more} ON CONFLICT DO NOTHING`;

/**
 * The other photos of the reported visit. Nobody else saw them, so the report has no copy, but they may
 * be the very thing that we have to keep. They fill what is left of `most`.
 */
const hiddenOnes = (most?: number) => `INSERT INTO held_files (report_id, name, source)
	SELECT held.id, 'reported-' || photo.value, ${visitPhoto}
	FROM held_reports AS held JOIN reports ON reports.id = held.id AND reports.kept IS NOT NULL
			AND ${wasThere}
		JOIN diary ON diary.person_id = held.person_id AND diary.id = reports.entry_id,
		json_each(diary.body, '$.photos') AS photo
	WHERE held.id = ?1 AND ${isByItself}
		AND photo.value NOT IN (SELECT value FROM json_each(reports.kept, '$.photos'))
	ORDER BY photo.key
	LIMIT ${most === undefined ? -1 : `max(0, ${most} - (SELECT count(*) FROM held_files WHERE report_id = ?1))`}
	ON CONFLICT DO NOTHING`;

/**
 * Holds a report by itself. Each step takes its ID as ?1. They run together, so that it is held whole or
 * not at all. The days count from when it was sent.
 */
export const holdByItself = [
	`INSERT INTO held_reports (id, person_id, shared_at, until)
	SELECT reports.id, reports.person_id, min(reports.created_at, coalesce(
			(SELECT created_at FROM list_comments WHERE id = reports.comment_id
				AND author_id = reports.person_id),
			(SELECT max(entry.added_at, diary.changed_at / 1000) FROM list_entries AS entry
				JOIN diary ON diary.person_id = entry.person_id AND diary.id = entry.entry_id
				WHERE entry.list_id = reports.list_id AND entry.person_id = reports.person_id
					AND entry.entry_id = reports.entry_id AND reports.comment_id IS NULL),
			reports.created_at)), reports.created_at + ${daysByItself} * 86400
	FROM reports WHERE id = ?1 ON CONFLICT DO NOTHING`,
	hold(
		"report",
		`json_object('reported', ${time("reports.created_at")}, 'shared', ${time("held.shared_at")},
			'reason', reason, 'details', details, 'words', words, 'seen', json(kept),
			'hiddenPhotos', ${hiddenPhotos}, 'checks', json(${reportedChecks}),
			'listId', list_id, 'list', (SELECT name FROM lists WHERE id = list_id),
			'entryId', entry_id, 'commentId', comment_id)`,
		"FROM reports JOIN held_reports AS held USING (id) WHERE id = ?1",
	),
	hold(
		"account",
		`json_object('id', people.id, 'name', people.name, 'made', ${time("people.created_at")},
			'acceptedTerms', rules_version, 'signIns', (SELECT json_group_array(json_object(
				'provider', provider, 'code', subject, 'since', ${time("created_at")}))
				FROM sign_ins WHERE person_id = people.id),
			'photoCheck', (SELECT concat_ws(', ', state, said) FROM photo_checks
				WHERE person_id = people.id AND visit_id = '' AND photo = people.photo))`,
		"FROM held_reports AS held JOIN people ON people.id = held.person_id WHERE held.id = ?1",
	),
	hold(
		"device",
		`json_object('model', model, 'lastUsed', ${time("last_used_at")})`,
		`FROM held_reports AS held JOIN sessions ON sessions.person_id = held.person_id
			WHERE held.id = ?1`,
	),
	reportedPhotos(`AND photo.key < ${mostPhotosByItself}`),
	hiddenOnes(mostPhotosByItself),
	`INSERT INTO held_files (report_id, name, source)
	SELECT held.id, 'profile.jpg', people.photo
	FROM held_reports AS held JOIN people ON people.id = held.person_id
	WHERE held.id = ?1 AND ${isByItself} AND people.photo IS NOT NULL ON CONFLICT DO NOTHING`,
];

/**
 * Holds a report for a year, also one that was held by itself. That needs neither the report nor the
 * account to be there still: what is gone by then is as it was. Holding it again changes nothing.
 */
export const holdSteps = [
	...holdByItself,
	// Who else is in each, by ID alone: the law asks for connections with other accounts.
	hold(
		"list",
		`json_object('id', lists.id, 'name', lists.name, 'audience', audience,
			'made', ${time("lists.created_at")}, 'isTheirs', json(iif(owner_id = held.person_id, 'true', 'false')),
			'joined', ${time("me.joined_at")}, 'people', (SELECT json_group_array(person_id)
				FROM list_people WHERE list_id = lists.id AND person_id <> held.person_id))`,
		`FROM held_reports AS held JOIN list_people AS me ON me.person_id = held.person_id
			JOIN lists ON lists.id = me.list_id
			WHERE held.id = ?1 AND (audience <> 'me'
				OR lists.id = (SELECT list_id FROM reports WHERE id = ?1))`,
	),
	hold(
		"shared",
		`json_object('id', diary.id, 'kind', diary.kind, 'listId', entry.list_id,
			'added', ${time("entry.added_at")}, ${seenByOthers}, 'checks', ${itsChecks})`,
		theirEntries(),
	),
	hold(
		"comment",
		`json_object('id', talk.id, 'listId', talk.list_id, 'about', talk.person_id || ' ' || talk.entry_id,
			'said', ${time("talk.created_at")}, 'words', talk.words)`,
		`FROM held_reports AS held JOIN list_comments AS talk ON talk.author_id = held.person_id
			WHERE held.id = ?1 AND ${inTime("talk.created_at")}`,
	),
	reportedPhotos(),
	hiddenOnes(),
	// That copy goes a while after a report is closed, and the visit may still be there. Not when it was
	// held before that, because that has the photos from then.
	`INSERT INTO held_files (report_id, name, source)
	SELECT held.id, 'reported-' || photo.value, ${visitPhoto}
	FROM held_reports AS held JOIN reports ON reports.id = held.id AND reports.kept IS NULL
			AND reports.comment_id IS NULL
		JOIN diary ON diary.person_id = held.person_id AND diary.id = reports.entry_id,
		json_each(diary.body, '$.photos') AS photo
	WHERE held.id = ?1 AND ${isByItself} AND (SELECT body ->> '$.seen' FROM held_things
		WHERE report_id = ?1 AND what = 'report') IS NULL ON CONFLICT DO NOTHING`,
	// Not those that a step above took already, so that there is only one copy of them.
	`INSERT INTO held_files (report_id, name, source)
	SELECT held.id, 'shared-' || diary.id || '-' || photo.value, ${visitPhoto}
	${theirEntries("JOIN json_each(diary.body, '$.photos') AS photo")}
		AND NOT (diary.id IS (SELECT entry_id FROM reports WHERE id = ?1) AND EXISTS (SELECT 1
			FROM held_files WHERE report_id = ?1 AND name = 'reported-' || photo.value)) AND ${isByItself}
	ON CONFLICT DO NOTHING`,
	// Last, because every step above only adds to what is held by itself.
	`UPDATE held_reports AS held SET until = unixepoch('now', '+1 year')
	WHERE id = ?1 AND ${isByItself}`,
];
