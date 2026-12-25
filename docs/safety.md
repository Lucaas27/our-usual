# Reports

Reports wait in the `reports` table of the live database. The server emails us when a new one arrives, without what was said. The table is what counts, because an email can go missing.

## Look at new ones

Inside `server/`, run this against the live database with `npx cf`:

```sql
SELECT id, person_id, reason, list_id, entry_id, comment_id, words, datetime(created_at, 'unixepoch') AS sent
FROM reports WHERE handled_at IS NULL ORDER BY created_at;
```

`words` is what the comment, the shared note or the name said when it was reported. A visit reported for its photos has them in the `photos` bucket, under `people/<person_id>/visits/<entry_id>/`.

## Act on one

- **A comment:** delete its row from `list_comments`.
- **A visit:** set `taken_out = 1` on its row in `list_entries`. What was said about it is deleted. It stays in its author's own diary, but neither its author nor the list's owner can put it back in that list. It can still be in their other lists, which have rows of their own.
- **Then** set `handled_at = unixepoch()` on the report.

Never edit someone's diary, and read only what the report is about.
