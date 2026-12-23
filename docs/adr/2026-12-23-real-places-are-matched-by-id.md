# Real places are matched by their ID, never by name

## Decision

- Two places are the same only when they have the same Overture ID. The name decides only between two places that have no ID: those added by hand, and those saved before the app knew real places.
- A place added by hand is never joined to a real one because their names match. Both are offered in the search, and the person picks.
- Wherever two places on the lists share a name, their addresses are shown.
- What was saved about a place stays as it was saved, even when the public data changes its name, address or position.

## Why

Branches of a chain share a name but have their own scores. Joining them would mix two places' visits and give one the other's address, and nothing in the app could undo it. A second entry for the same place is a smaller mistake.

## Rejected

- **Name and distance together.** It guesses, and food courts and stations have several places with similar names a few metres apart.
- **Joining a hand-added place to a real one automatically.** Someone who typed only "Costa" may have meant any branch.
