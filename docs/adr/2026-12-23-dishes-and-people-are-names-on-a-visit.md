# Dishes and people are names on a visit

## Decision

- What someone had is a list of dishes, and who was there is a list of names. Both belong to a visit and go when it goes.
- There is no separate list of people or dishes to look after. The names offered are the ones on earlier visits, matched without regard to capitals.
- For dishes, those that others had at the same place are offered too, if they shared that visit in a list this person is in or in a public list. The phone reads the first from its copy of the lists. The server answers for public lists with dish names and how many people had each, never who.
- People's names leave the phone only for their owner's own account, where nobody else can see them. See "The account is the backup". The app never reads Contacts.
- Text saved before dishes existed became one dish.

## Rejected

- **Buying menus.** The only source found with most of the UK is scraped from delivery apps, and costs thousands of pounds a month.
- **Guessing from the kind of place,** such as sushi at a Japanese restaurant. The owner didn't want dishes that nobody had there.

## Why

Counting what you order, and how often you go with someone, needs separate entries, not one line of text. Names on the visit are enough for that, with nothing extra to manage or clean up. Other people haven't agreed to be in the app, so it keeps as little about them as possible. Splitting old text such as "ramen and gyoza" would guess wrong.

The cost: renaming someone means changing each visit, and two people with the same name count as one.
