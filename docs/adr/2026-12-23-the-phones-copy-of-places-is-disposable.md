# The phone's copy of UK places is disposable

## Decision

The UK places a phone has downloaded live in their own database, apart from visits. When their layout changes, the copy is thrown away and downloaded again. It never needs upgrade steps, and nothing in it may be the only copy of something a person entered.

It lives in the phone's cache folder, stays out of backups, and never records when an area was used.

## Why

Visits are precious and public places aren't. Keeping them apart means that clearing or breaking the copy can't touch a visit, and the visits' database stays small. The areas a phone holds show roughly where its owner has been, which we promise not to store, so they must not travel into a backup or carry times.

## Rejected

- **One database for both.** Every change to a throwaway copy would need a permanent upgrade step beside people's visits.
- **Plain files on the phone.** They need another library, and tracking what is old or unused would need a database anyway.
