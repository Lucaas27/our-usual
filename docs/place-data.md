# Where place data comes from: test results

Tested on 23 December 2026, using Overture's 16 December release, that day's food hygiene register and OpenStreetMap extracts. OpenStreetMap was used as the independent check: how many of its food and drink places does each source also have?

| Area | OpenStreetMap places | Overture | Hygiene register | Either one |
|---|---|---|---|---|
| Haggerston, London | 957 | 78% | 57% | 85% |
| Shrewsbury | 235 | 84% | 75% | 91% |
| Hawes, rural Yorkshire | 27 | 55% | 14% | 66% |

Overture counts use places it doesn't mark as permanently closed, with a confidence score of at least 0.5.

## What this means

- Overture is the best single source. Adding the register helps by 7 to 11 percentage points.
- Rural cover is weaker, so adding a place by hand must be easy.
- Overture is noisy. In London, 59% of its places matched neither other source (48% in Shrewsbury). Some are real places the others lack, and some are junk, such as an awards company listed as a restaurant. Search should rank by name, distance and confidence, and let people report a wrong place.
- 11% of the register's UK food places have no location, and more than 35% in some council areas. Those need a postcode lookup or are skipped.
- Split into 3 km map squares and compressed, all 389,944 places come to about 22 MB. Central Manchester with its neighbouring squares is about 240 KB, and the largest single square is 212 KB.

## Limits of the test

- Matching was by similar name within 250 metres, so spelling differences count as misses.
- Three areas only, and nobody checked the places in person.
- OpenStreetMap has gaps and closed places too.

## Rejected

- **Google Places:** its rules don't allow saving names and addresses, and nearby search costs $32 per 1,000 after 5,000 free a month.
- **Foursquare directly:** needs an account and a token, and Overture already includes some of its places.
- **OpenStreetMap place data:** good quality, but share-alike rules would apply to our copy.
