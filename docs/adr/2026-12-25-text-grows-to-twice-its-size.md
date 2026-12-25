# Text grows to twice its size

## Decision

- Text follows the phone's text size up to twice its own. What is larger stops at 36 points, but may always grow by 30%, so headings stay ahead without filling the screen. The rule is in `app/src/ui/text.tsx`.
- Words inside a shape that can't grow have a smaller limit of their own, set with `maxFontSizeMultiplier`: a day in the calendar, a score on a pin or a cup, the menu at the foot of the screen, and words on a picture.
- What people type grows to twice its size everywhere.

## Why

The spec promises larger text. The iPhone's largest sizes go to about three times, where a line holds two or three words and a row with a picture and a score no longer fits. Twice is what the Web Content Accessibility Guidelines ask for, and rows can still wrap.

## Rejected

- **No limit.** Every row, sheet and picture would need a second layout. Two screens have one today.
- **The same limit for headings.** A name of 34 points would become 68, and most would break in the middle of a word.
