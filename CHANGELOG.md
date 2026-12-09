# Changelog

Newest first. To add an entry: when a phase is finished and
`node --test test/*.test.mjs` passes, add a new section at the top with today's
date, then tag that commit in GitHub.

## [Unreleased]

- The camera has a box to aim at. Put the barcode inside the box, with the bars
  across it. The rest of the view is dark, so the box is easy to find.
- Barcode data is more complete. A 12-digit UPC number also looks up its
  13-digit form, and the other way round. A product name is read from another
  field when the first is empty. Salt is worked out from sodium when the label
  gives no salt. The serving grams are read from labels like "1 cup (30 g)".
  A typed number with a wrong check digit gets a hint to check the digits.
- Barcode reading is stronger. The phone's own barcode reader is tried first
  when the browser has one. Checker's reader now also reads a barcode that lies
  up the photo instead of across it, and reads smaller bars. Photos are kept at
  1400 px, not 1000 px. A blocked camera now says why.
- Search hides near-duplicate foods. One entry per food name is shown, best
  data first. Tap the "One per food" chip in the search screen to see every
  copy.

## [0.2] - 2026-12-09

Tag `v0.2-phase2`, commit `07cd95b`.

- Works: diary, profile targets, water, backup, food search, barcode scan from
  the camera or a photo or a typed number, optional USDA search, quality marks,
  and a missing nutrient shown as a dash instead of zero.
- Not built yet: exercise, workout log, AI photo and voice log, coach, charts.
- Note: Open Food Facts text search needs an account now, so search goes to
  search.openfoodfacts.org.
- Not checked: the live camera on a phone, USDA search with a real key, iPhone
  Safari.
- Tests: 52 pass.

## [0.1]

Tag `v0.1-phase1`, commit `bbd9f27`.

- Works: diary for any day, custom foods with servings, profile targets from
  Mifflin-St Jeor, water with quick add and undo, JSON export and import, home
  screen install, offline shell. Tested on the owner's phone.
- Not built yet: web search, barcode, exercise, AI.
- Note: Open Food Facts text search needs an account now, so search goes to
  search.openfoodfacts.org. Version 0.1 made no network calls, so this matters
  from 0.2 on.
- Not checked: iPhone Safari.
- Tests: 30 pass.
