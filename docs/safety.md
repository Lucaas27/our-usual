# Reports

Reports wait in the `reports` table of the live database. Nothing sends a message about them yet, so someone has to look.

## Look at new ones

Inside `server/`, run this against the live database with `npx cf`:

```sql
SELECT id, person_id, reason, list_id, entry_id, comment_id, words, datetime(created_at, 'unixepoch') AS sent
FROM reports WHERE handled_at IS NULL ORDER BY created_at;
```

`words` is what the comment, the shared note or the name said when it was reported. A visit reported for its photos has them in the `photos` bucket, under `people/<person_id>/visits/<entry_id>/`.

## Act on one

- **A comment:** delete its row from `list_comments`.
- **A visit:** set `taken_out = 1` on its row in `list_entries`. It stays in its author's own diary.
- **Then** set `handled_at = unixepoch()` on the report.

Never edit someone's diary, and read only what the report is about.
