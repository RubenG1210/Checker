# Checker

A free, open food and fitness tracker. It aims to give the useful parts of
Cronometer, MyFitnessPal and similar apps at $0: calories, nutrients, water,
barcode scan, AI photo logging, voice logging, and an exercise tracker that can
also plan workouts.

No subscription. No ads. No account needed. You bring your own Groq API key, and
the app runs on your phone as a web app.

Status: **phase 2 is built**. The diary, profile targets, water, backup, web
search and barcode scan work on this phone. Exercise and AI come in the next
phases.

---

## Backup and restore

You can always get a working version of Checker back. Every finished phase is a
tag in GitHub.

- **See the tags:** open https://github.com/RubenG1210/Checker/tags. Each tag is
  one saved version. `v0.1-phase1` is the first diary. `v0.2-phase2` adds food
  search and barcode scan.
- **See the whole history:** open
  https://github.com/RubenG1210/Checker/commits/main. Each line is one saved
  change, newest first.
- **Get a version back:** run
  `git clone https://github.com/RubenG1210/Checker.git`, then `cd Checker`, then
  `git checkout v0.1-phase1`. Start it with
  `python3 -m http.server 8080` and open http://localhost:8080. The app runs
  from that old version. Do not open `index.html` as a file: browsers block it.
- **Do risky work on a branch:** before a big change, run
  `git checkout -b try-something`. `main` keeps working, and the tags do not
  move. If the branch is bad, delete it and use `main` again.
- **Your food data is safe.** The diary lives in the phone's browser, not in the
  repo. Restoring old code does not touch it. To back up the data itself, use
  **Settings → Export backup** in the app, and keep the JSON file.

---

## Table of contents

- [Backup and restore](#backup-and-restore)
0. [Run it (phase 2)](#0-run-it-phase-2)
1. [What Checker is](#1-what-checker-is)
2. [Who it is for](#2-who-it-is-for)
3. [How it compares to Cronometer and MyFitnessPal](#3-how-it-compares-to-cronometer-and-myfitnesspal)
4. [Why Cronometer is the benchmark](#4-why-cronometer-is-the-benchmark)
5. [The gaps Checker closes](#5-the-gaps-checker-closes)
6. [User setup guide](#6-user-setup-guide)
7. [Getting a Groq API key](#7-getting-a-groq-api-key)
8. [Is my key safe?](#8-is-my-key-safe)
9. [The screens](#9-the-screens)
10. [Features in detail](#10-features-in-detail)
11. [The maths](#11-the-maths)
12. [Data model](#12-data-model)
13. [Where the data lives](#13-where-the-data-lives)
14. [Architecture](#14-architecture)
15. [APIs and limits](#15-apis-and-limits)
16. [Free tier limits](#16-free-tier-limits)
17. [Accuracy: what Checker cannot do](#17-accuracy-what-checker-cannot-do)
18. [Privacy](#18-privacy)
19. [Offline use and accessibility](#19-offline-use-and-accessibility)
20. [Roadmap](#20-roadmap)
21. [For developers](#21-for-developers)
22. [FAQ](#22-faq)
23. [Glossary](#23-glossary)
24. [Sources](#24-sources)
25. [License and attribution](#25-license-and-attribution)

---

## 0. Run it (phase 2)

```
python3 -m http.server 8080     # then open http://localhost:8080
node --test test/*.test.mjs    # 63 unit tests
node tools/make-icons.mjs      # redraws the icons
```

What works right now:

- Diary for any day, with breakfast, lunch, dinner and snacks.
- Custom foods with per-100 g numbers, servings, and a gram picker.
- Food search in Open Food Facts, with a cache and a one-per-food filter.
- Barcode scan with the camera, from a photo, or by typing the number.
- Optional USDA search with your own free key.
- Profile targets from Mifflin-St Jeor, with an optional calorie override.
- Water with quick add and undo.
- JSON export and hardened JSON import.
- Install to the home screen; offline shell.
- Strict Content Security Policy, no innerHTML, no remote code.

Not yet: exercise, AI. Units are metric only (kg, cm, ml, g).

The camera and the offline shell need `https://`. On a plain `http://` address,
Checker shows the photo button and the typed barcode instead.

---

## 1. What Checker is

Checker is a nutrition and fitness diary that runs in the phone browser and
installs to the home screen like a normal app. It is a **PWA** (Progressive Web
App). That means one code base for iPhone and Android, no app store, and no
developer account fee.

The main idea: every feature that a paid app sells can be built on a free
service, or on your own device.

| Paid feature elsewhere | How Checker does it | Cost |
|---|---|---|
| Photo logging (Cronometer Gold) | Groq vision model, your own key | $0 |
| Voice logging (Gold) | Groq Whisper, your own key | $0 |
| AI coach (Gold) | Groq chat model, your own key | $0 |
| Fasting timer (Gold) | Local timer on the device | $0 |
| Custom charts (Gold) | Own charts, no time limit | $0 |
| No ads (Gold) | No ads exist in Checker | $0 |
| Food database (paid apps) | Open Food Facts + USDA FoodData Central | $0 |
| Hosting | Cloudflare Pages or GitHub Pages | $0 |
| Account and storage | The phone itself | $0 |

What it does **not** do: it does not sell your data, and it does not need your
email.

## 2. Who it is for

- People who track calories and nutrients, and want the details without a
  subscription.
- People who already have a Groq account, or who will make one in two minutes.
- People who want their diary on their own phone, not on a company server.
- People who lift, run, or play a sport and want more than a single "exercise"
  line in a food diary.
- Developers who want to fork a small, readable code base.

It is **not** for people who want a ready-made clinical tool, a meal-plan
marketplace, or human coaching.

## 3. How it compares to Cronometer and MyFitnessPal

| | Checker | Cronometer Basic | Cronometer Gold | MyFitnessPal Premium |
|---|---|---|---|---|
| Price | $0 | $0 | $10.99/month or $59.99/year | Paid plan |
| Ads | No | Yes | No | No |
| Barcode scan | Yes | Yes | Yes | Yes (premium) |
| Food database | Open Food Facts + USDA | Curated: NCCDB, USDA, CoFID and more | Same | Large, mixed quality |
| Micronutrients | As much as the source has | Up to 95 nutrients | Same | Mostly macros |
| AI photo log | Yes, your key | No | Yes | Yes ("Meal Scan") |
| Voice log | Yes, your key | No | Yes | Yes |
| AI coach | Yes, your key | No | Yes (Crono Coach) | Limited |
| Fasting timer | Yes, free | No | Yes | No |
| Custom charts | Yes, free | 7-day window | Yes | Yes |
| Workout planner (sets, reps) | Yes | No | No | No |
| Strava | Not used (API terms) | Removed Dec 2024 | Removed | Supported |
| Account needed | No | Yes | Yes | Yes |
| Data location | Your phone | Their server | Their server | Their server |
| Open source | Yes | No | No | No |

Honest note: Cronometer's **curated** database is more accurate than Open Food
Facts for generic foods, because a person checked the numbers. Open Food Facts
is crowd-sourced and has gaps. Checker gives you USDA for generic foods to
reduce that gap, but it will not match Cronometer's data quality everywhere.

## 4. Why Cronometer is the benchmark

Cronometer is made by Cronometer Software Inc. of Revelstoke, British Columbia,
Canada. The founder started it in 2005 and the app launched in 2011. It runs on
web, iOS and Android.

What it does better than most:

- **Nutrient depth.** It advertises up to 95 nutrients and compounds. Most apps
  stop at calories and three macros.
- **Data you can trust.** Its main sources are the NCCDB (University of
  Minnesota, over 17,000 entries), USDA SR28 (over 8,000 entries), the Canadian
  Nutrient File, Irish and Dutch food tables, the UK CoFID, and Australian data.
  Barcode data comes from Nutritionix.
- **A generous free tier.** Barcode scan, custom targets, diary groups, data
  export and device sync are free.
- **Good device sync.** Apple Health, Health Connect, Samsung Health, Garmin,
  Google Health (formerly Fitbit), Oura, Polar, Suunto, WHOOP, Withings, Dexcom
  and Keto-Mojo.

What it charges for (Gold, US$10.99/month or US$59.99/year; some official pages
still show $9.99 and $54.99):

No ads · Photo Log (8 September 2025) · Voice Log (29 April 2026) · Crono Coach
AI (28 July 2026) · recipe importer from a URL · repeat items · timestamps on
entries · macro scheduler · fasting timer · custom biometrics · nutrition scores
· custom charts · longer date ranges · food suggestions · sharing custom foods
and recipes · printable reports · ChatGPT plugin.

## 5. The gaps Checker closes

These are the reasons this project exists.

1. **Exercise is thin.** Cronometer logs an activity, a duration and an effort
   level, and estimates burn from MET values. It cannot build a routine with
   exercises, sets, reps and rest. Checker has a real workout log.
2. **AI is new and paid.** Photo logging arrived in September 2025 as a Gold
   feature. Checker puts photo, voice and coach on the free tier, using the
   user's own key.
3. **Ads in the free tier.** Users complain the ads interrupt logging. Checker
   has no ads, so there is nothing to sell.
4. **Charts are capped.** Free charts are limited to a 7-day window. Checker
   charts any range.
5. **Strava was dropped** after Strava changed its API terms; connections were
   cut in December 2024. Checker does not depend on Strava. It reads a workout
   file or takes manual entry.
6. **Interface complaints.** Users report awkward spacing and search layout.
   Checker is built for fast typing and large tap targets first.
7. **Regional food gaps.** Users outside the US report missing products and
   dishes. Open Food Facts is strongest in Europe, so the two databases
   complement each other.

## 6. User setup guide

Total time: about three minutes. No install from an app store. No account.

### iPhone or iPad

1. Open the Checker link in **Safari**. It must be Safari, not Chrome, because
   only Safari can install a web app on iOS.
2. Tap the **Share** button (the square with an arrow).
3. Tap **Add to Home Screen**.
4. Tap **Add**. An icon appears on the home screen.
5. Open Checker from the icon, not from Safari. This matters: see
   [Where the data lives](#13-where-the-data-lives).
6. Tap **Settings → AI options**, paste your Groq key, tap **Save**. Done.

iOS 26 and later show "Open as Web App" in the Add to Home Screen sheet. Leave
it on.

### Android

1. Open the Checker link in **Chrome**.
2. Tap the **three dots** menu.
3. Tap **Install app** (or **Add to Home screen**).
4. Tap **Install**.
5. Open Checker from the icon.
6. Tap **Settings → AI options**, paste your Groq key, tap **Save**. Done.

### If you do not want to use AI

Skip step 6. Everything except photo, voice and the AI coach works without a
key. The app shows a clear "AI off" badge.

### If the camera does not work

- The page must be on `https://`. Browsers block the camera on plain `http://`.
  A LAN address such as `http://192.168.1.10:8080` is plain `http://`, so the
  camera stays off there. Use a published `https://` address for the camera.
- iOS: allow Camera for Safari in Settings → Safari → Camera.
- Android: allow Camera for Chrome in the app permissions.
- Fallback: every scan screen also accepts a photo from the gallery. This works
  even when live camera access fails. The typed barcode always works.

## 7. Getting a Groq API key

1. Go to `console.groq.com` and sign up. A Google or GitHub login works.
2. Open **API Keys** in the left menu.
3. Tap **Create API Key**. Give it a name like `checker-phone`.
4. Copy the key. It starts with `gsk_`. It is shown **once**.
5. Paste it into Checker's settings.

Rules of thumb:

- Use one key per device. If a phone is lost, delete that one key only.
- The free plan needs no card.
- If you ever paste a key into a public place (a chat, a screenshot, a repo),
  delete it in the console and make a new one.

## 8. Is my key safe?

Two different situations, and only one of them is dangerous:

- **Dangerous:** the key is written into the app's code, which every visitor
  downloads. Never do this. Groq's own security page says not to put keys in
  front-end code.
- **Acceptable:** the key is typed by the user, stored only in that user's
  browser, and sent only to Groq. It is the user's own key, on the user's own
  device. This is the **BYOK** (bring your own key) model.

What Checker does and does not do with a BYOK key:

- Stored in IndexedDB on that device, never uploaded anywhere else.
- Sent only to `api.groq.com`, in the request header.
- Not logged, not put in the URL, not put in analytics.
- Hidden by default in the field; there is a "show" button.
- A **Delete key** button clears it.

Residual risks, stated plainly:

- Anyone with the unlocked phone can read the stored key. Use the phone lock.
- Groq reports usage per key. Watch the usage page if you worry.
- If Groq blocks browser (CORS) requests on a future date, the photo feature
  will fail. The fix is the optional Worker proxy in
  [Architecture](#14-architecture). Reports on Groq's browser support conflict,
  so the app must handle a failed call with a clear error, not a blank screen.

## 9. The screens

1. **Today.** Calories left, three macro bars, water, a food and exercise list by
   meal, and a row of quick actions: scan, photo, voice, water, exercise.
2. **Add food.** Search, recent, favourites, recipes, custom food.
3. **Scan.** Live camera with a barcode frame, plus "use a photo".
4. **Photo.** Take or pick a photo, show the AI result, let the user edit every
   number, then add.
5. **Food detail.** Per-100 g table, serving picker, meal picker, time, save.
6. **Exercise.** Activity list with MET values, duration, effort, estimated burn.
7. **Workout.** Routines, exercises, sets, reps, weight, rest timer, notes.
8. **Water.** A ring with quick-add buttons (250 ml, 500 ml, bottle, custom).
9. **Progress.** Weight, calories, macros, water, exercise, any date range, plus
   a simple trend line.
10. **Settings.** Profile, targets, units, AI key, export, import, delete data,
    about.

Every screen works with one thumb and with the keyboard open.

## 10. Features in detail

### 10.1 Food log

- Add a food to breakfast, lunch, dinner, or a custom group.
- Choose the amount by grams, millilitres, or a household serving ("1 cup",
  "1 slice"). The app stores per-100 g values and multiplies.
- Edit or delete any entry. Copy a whole meal from yesterday.
- Repeat items: save a meal as a "usual" and add it in one tap.
- Custom foods: type the label numbers once, reuse forever.
- Recipes: add ingredients, set the number of servings, and the app computes
  per-serving values.

### 10.2 Nutrients

- Energy, protein, carbs, fat, fibre, sugar, saturated fat, salt, sodium,
  cholesterol.
- Micronutrients when the source has them: calcium, iron, potassium, magnesium,
  zinc, vitamins A, C, D, E, K, B1, B2, B3, B6, B9, B12.
- A "data quality" mark per food: **label** (from packaging), **curated** (USDA),
  **crowd** (Open Food Facts without checks), **model** (from AI, needs review).
- Empty fields show as "no data", never as zero. This avoids false totals.

### 10.3 Water

- Daily goal in millilitres or fluid ounces.
- Quick add buttons and an undo.
- One water line per day, plus entries with a timestamp.

### 10.4 Food search and barcode scan

Open the Add screen and pick one of three tabs: **Search web**, **Scan barcode**,
or **My foods**.

Search:

- The word goes to `search.openfoodfacts.org`. Up to 12 foods come back, each
  with energy and macros per 100 g.
- **One per food** is on by default. The same food often appears many times with
  different numbers. The filter keeps one entry for each food name: the one with
  more nutrients filled in and more scans. Tap the chip to see every copy.
- One search every 1.2 seconds at most. The answer is cached for 7 days, so a
  repeat search works offline.
- If you saved a USDA key, its results are added to the same list and marked
  "USDA".
- Tap a food to set the amount. Add it, and the food is also saved to My foods,
  so it works offline next time.

Barcode:

- On Chrome and Android, the phone's own barcode reader reads the code when the
  browser has one. Safari does not have it yet, so Checker uses its own reader
  in `js/barcode.js`. That reader looks along the rows and then along the
  columns, so a barcode that lies up the photo works too, and it accepts a code
  only when the check digit matches. There is no third-party library, so no
  remote code runs on your phone.
- A photo is kept at 1400 px on the long side, so small bars keep enough pixels.
  A photo of a barcode that fills about half the frame reads best.
- The camera checks about four frames a second. The phone's own reader is asked
  about once a second.
- Start the camera (rear lens if the phone has one). A white box shows where to
  put the barcode: fill the box, with the bars across it, and keep the phone
  still. The rest of the view is dark, so the box is easy to find. The app also
  reads a photo, or a number you type. The typed number always works, with or
  without the spaces on the package.
- A US pack often shows 12 digits (UPC-A). Open Food Facts keeps that product
  with 13 digits and a zero in front. Checker tries both forms, so either
  number finds the product.
- Salt is worked out from sodium when a label gives only sodium. The serving
  grams are read from labels like "1 cup (30 g)". A product name is read from
  its English or generic field when the main name is empty.
- The number goes to Open Food Facts. On a hit you get the amount screen. On a
  miss the app says so and offers a custom food. A typed number with a wrong
  check digit gets a hint to check the digits.
- Every product is cached for 30 days, so a second scan of the same box works
  offline.
- Fast-moving barcodes on curved packs are hard to read. If a scan fails, use
  the photo button or type the number.
- The camera needs a secure address: `https://` or `localhost`. A phone on
  `http://192.168.x.x:8080` has no camera button, and the app says why.

Every food carries a quality mark: `label` (package numbers), `curated` (USDA
reference data), `crowd` (Open Food Facts users), or `model` (AI estimate, later).

### 10.5 AI photo log

1. Take a photo or pick one from the gallery.
2. The app shrinks it to about 1024 px on the long side as JPEG. This keeps the
   upload small and saves tokens.
3. The image goes to the Groq vision model with a strict instruction: return
   JSON only, with a list of foods, an estimated portion in grams, and calories
   and macros per item, plus a confidence value.
4. The app shows each item as an editable row: name, grams, kcal, protein, carbs,
   fat. The user fixes what is wrong and taps Add.
5. Each row is marked "model" as its data quality, so the user knows the numbers
   are estimates.

Design rules:

- The model names the food; the user confirms the numbers. Never the reverse.
- Show the portion in grams and in a household measure ("about 1 cup").
- One photo at a time. Three images per request would waste the token budget.
- If the call fails, the photo stays on screen and the user can retry or type the
  food by hand.

### 10.6 Voice log

- Hold the button, say "two eggs, toast with butter, and a coffee with milk".
- Groq Whisper turns the audio into text. The text goes to the chat model, which
  returns the same JSON shape as the photo flow.
- The user edits and confirms.
- Fallback: the phone's own keyboard microphone, then the same text flow. This
  works with no Groq key.

### 10.7 Exercise

- Activity list with MET values, searchable, grouped (walking, running, cycling,
  swimming, weights, sport, daily life).
- Estimate: kcal = MET × 3.5 × body weight in kg ÷ 200 × minutes.
- Effort adjustment: easy, normal, hard, which nudges the MET value up or down.
- The app subtracts exercise from the day's "calories left" only if the user
  turns that on. Default: **off**, because most people should not eat back their
  exercise.
- Optional: import a workout file (TCX, GPX, FIT) from a watch, read the duration
  and average heart rate, then estimate.

### 10.8 Workout log (the Cronometer gap)

- Routines: a named list of exercises with target sets, reps and rest.
- Session log: for each set, weight, reps, and a tick when done. Rest timer
  between sets.
- Exercise library from wger (free and open source) plus your own exercises.
- History per exercise: best set, estimated one-rep max, total volume.
  One-rep max uses the Epley formula: `1RM = weight × (1 + reps ÷ 30)`.
- Weekly volume per muscle group, as a simple bar chart.

### 10.9 Targets

- Profile: sex, age, height, weight, activity level, goal (lose, keep, gain).
- Basal metabolic rate from Mifflin-St Jeor. Total daily energy from an activity
  multiplier. A deficit or surplus in kcal per day.
- Macro split by percentage or by grams per kilogram of body weight.
- Water goal from body weight, or set by hand.
- Edit every number. Formulas are a starting point, not a rule.

### 10.10 Progress and charts

- Any date range: 7 days, 30 days, 90 days, 1 year, custom.
- Weight trend with a 7-day moving average, so daily noise does not scare anyone.
- Calories in versus out, per day.
- Macro split as a stacked bar.
- Water as a bar chart with the goal line.
- Nutrient heat map: which nutrients are below target most often.
- Export a chart as an image.

### 10.11 Data

- Export everything as one JSON file, and as CSV for a spreadsheet.
- Import that JSON on a new phone.
- Delete all data with one button, after a typed confirmation.

## 11. The maths

All formulas live in one file, with unit tests, so they are easy to check.

**Basal metabolic rate (Mifflin-St Jeor)**

- Men: `BMR = 10 × kg + 6.25 × cm − 5 × age + 5`
- Women: `BMR = 10 × kg + 6.25 × cm − 5 × age − 161`

**Activity multiplier**

| Level | Multiplier |
|---|---|
| Sitting, little exercise | 1.2 |
| Light: 1–3 days a week | 1.375 |
| Moderate: 3–5 days a week | 1.55 |
| Hard: 6–7 days a week | 1.725 |
| Very hard: physical job or two sessions a day | 1.9 |

`TDEE = BMR × multiplier`. Then `target = TDEE + goal adjustment`, where the
goal is about −500 kcal/day to lose about 0.5 kg a week, or +300 to gain.

**Exercise burn**

`kcal = MET × 3.5 × kg ÷ 200 × minutes`

Example: 30 minutes of running at MET 9.8, at 80 kg:
`9.8 × 3.5 × 80 ÷ 200 × 30 = 411 kcal`.

**Macros**

- Protein: 1.6–2.2 g per kg for people who train; 1.2 g per kg is a fair floor.
- Fat: at least 0.6 g per kg, or 20–35% of calories.
- Carbs: the rest of the calories.

**One-rep max (Epley)**: `1RM = weight × (1 + reps ÷ 30)`.

**Body mass index**: `BMI = kg ÷ m²`. Shown for information only; it ignores
muscle.

## 12. Data model

Stored as JSON records in IndexedDB. One object store per table.

```
profile      { id, sex, birthYear, heightCm, weightKg, activityLevel, goal,
               goalKcalPerDay, units, createdAt }

target       { id, date, kcal, proteinG, carbG, fatG, fibreG, waterMl,
               macroMode }

food         { id, name, brand, barcode, source: openfoodfacts|usda|custom|ai,
               per100g: { kcal, protein, carb, fat, fibre, sugar, satFat,
                          salt, sodium, ...micros },
               servings: [ { label, grams } ], quality, createdAt }

entry        { id, date, meal, foodId, grams, kcal, protein, carb, fat,
               quality, createdAt, note }

exercise     { id, name, met, group, source }

activity     { id, date, exerciseId, minutes, effort, kcal, note }

workout      { id, name, exercises: [ { exerciseId, sets: [ { weight, reps } ],
               restSec } ] }

session      { id, date, workoutId, durationMin, sets: [...], note }

water        { id, date, time, ml }

weight       { id, date, kg }

setting      { key, value }   // incl. AI key (separate store, see below)
```

The AI key lives in its own store, is never included in an export, and is never
sent to any host except `api.groq.com`.

## 13. Where the data lives

By default: **on the phone**, in IndexedDB. No server, no account, nothing to
leak.

Two facts every user should know:

1. **iPhone: you must add Checker to the Home Screen.** A web app opened in a
   Safari tab can lose its stored data after 7 days without a visit, because of
   Safari's tracking prevention. A web app on the Home Screen is exempt, and
   WebKit says deleting its data would be a bug. This is why the setup guide
   insists on Add to Home Screen.
2. **A backup is still wise.** Clearing browser data, deleting the icon, or a
   full phone can remove it. Export the JSON file now and then, and keep it in
   Files or Drive. One tap, no account.

Optional later: a Cloudflare D1 database behind a login, if a user wants the same
diary on two devices. Off by default.

## 14. Architecture

```
Phone (PWA, offline first)
 ├─ Today / Add / Scan / Photo / Exercise / Progress screens
 ├─ IndexedDB: diary, foods, workouts, settings
 ├─ Calc layer: BMR, TDEE, MET, macro maths (pure functions, tested)
 └─ fetch()
     ├─ api.groq.com            (only with the user's own key)
     ├─ world.openfoodfacts.org (no key, custom User-Agent)
     ├─ api.nal.usda.gov        (free key, optional)
     └─ wger.de                 (exercise library)
```

- Static files only. No build server. Deploy to Cloudflare Pages or GitHub
  Pages by pushing to `main`.
- A service worker caches the shell and the last 30 days, so the app opens on a
  plane.
- No analytics, no third-party scripts, no fonts from a CDN.

**Optional shared Worker (only if you run it for other people with one key).**
A Cloudflare Worker holds one key as a secret, checks a simple passphrase or
login, and forwards only the AI calls. The free plan allows 100,000 requests a
day. Desktop CPU limit is 10 ms per request, which is fine because the Worker
mostly waits on the network.

Which model to choose:

- One user, personal app: **BYOK in the browser**. Simplest, $0, key never
  leaves the phone.
- Many users, one key: **Worker proxy**. More setup, and the free quota is
  shared, so add a per-user daily cap.

## 15. APIs and limits

### Open Food Facts (food and barcode data)

- Base: `https://world.openfoodfacts.org/api/v3`
- Product by barcode: `GET /api/v3/product/{barcode}.json`
- Add `?fields=product_name,brands,nutriments,quantity,serving_size` to keep the
  answer small.
- Search: on 9 December 2026, `/api/v3/search`, `/api/v2/search` and
  `cgi/search.pl` answered 503 to callers without an Open Food Facts account.
  Checker does not use them.
- Text search uses their separate service:
  `GET https://search.openfoodfacts.org/search?q=...&page_size=12`. It is open,
  needs no key, and allows browser calls. Read `hits[]`; each hit has `code`,
  `product_name`, `brands` and `nutriments`.
- A browser cannot set `User-Agent`: the Fetch standard forbids that header.
  Checker sends its own origin and never pretends to be another client.
- Call search on a button press, never on each keystroke.
- Limits: 15 product reads per minute per IP, 10 searches per minute per IP.
- Licence: Open Database License (ODbL). You must credit Open Food Facts.
- Gotcha: codes are normalised. A 12-digit UPC is padded to 13 digits, so
  `034000470693` becomes `0034000470693`. Let the API normalise; do not compare
  strings yourself.
- Gotcha: many products have only the label nutrients, so vitamins are empty.
  Show "no data", not zero.
- Gotcha: a product can exist and still have no energy value. Checker then says
  "That product has no usable numbers", because a food without energy cannot be
  logged.

### USDA FoodData Central (generic foods)

- Request a free key at `fdc.nal.usda.gov`. It is free and optional.
- The key lives in IndexedDB on the device. It never goes into a backup.
- The answer gives nutrients per 100 g. Read them by `nutrientNumber`: 208
  energy, 203 protein, 205 carbohydrate, 204 fat, 291 fibre, 269 sugar.
- Search endpoint: `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=...`
- Use it for foods without barcodes: raw meat, rice, fruit, vegetables.
- US government data, public domain. No attribution required, but credit is
  polite.

### Groq (AI)

- Chat with images: `POST https://api.groq.com/openai/v1/chat/completions`
- Speech to text: `POST https://api.groq.com/openai/v1/audio/transcriptions`
- Auth: `Authorization: Bearer gsk_...`
- Vision model: the multimodal model listed on Groq's vision page. Check that
  page before you build, because the list changes.
- Image rules: one image per request, JPEG, long side about 1024 px. Each image
  counts as 2048 input tokens. Maximum 3 images per request and 20 MB per image.
- Ask for JSON only, and validate the answer before you show it. A model can
  return text that is not JSON.
- Read the `retry-after` header on a 429 and wait.

### wger (exercise library)

- Open-source fitness software with a public API at `wger.de`.
- Gives exercise names, muscles, equipment and descriptions.
- Use it to fill the exercise library, and cache the results on the device.

## 16. Free tier limits

| Service | Limit | What it means in the app |
|---|---|---|
| Groq vision | 30 requests/min, 1,000/day, 8,000 tokens/min, 200,000 tokens/day | About **3 photos a minute** and **about 95 photos a day**. Token per minute is the real ceiling. |
| Groq Whisper | 20 requests/min, 2,000/day, 7,200 audio seconds/hour, 28,800/day | About 2 hours of audio an hour, 8 hours a day. Plenty. |
| Groq chat | Same shape as the text models | The coach is cheap; keep prompts short. |
| Open Food Facts | 15 product reads/min, 10 searches/min | Cache every food you touch. Never search as the user types. |
| Cloudflare Workers | 100,000 requests/day, 10 ms CPU each | Enough for a small group of users. |
| Cloudflare Pages | 500 builds/month, unlimited static requests | Push to deploy. |
| USDA | Free key, default quota shown on the key page | Fine for one user. |

Limits change. Check each provider's page before you depend on a number. Every
number above is a starting point, not a promise.

## 17. Accuracy: what Checker cannot do

Say these things in the app, not only in this file.

- **A photo cannot weigh food.** Portion guesses are the weakest link. A model
  will often double or halve a real portion. Always let the user edit.
- **Mixed dishes fail.** "Chicken, rice, broccoli" is easy. A curry with 12
  ingredients is a guess. Ask the user to split the plate.
- **Hidden fat and oil** are usually missed: cooking oil, butter, sauces.
- **Exercise burn is an estimate.** MET values are averages. Two people of the
  same weight burn different amounts. Do not treat the number as money to spend.
- **Open Food Facts is crowd-sourced.** Some entries are wrong. Show the quality
  mark and let the user fix a food for themselves.
- **Cronometer's curated data is better** for generic foods. That is the price of
  free data. USDA narrows the gap.
- **Not medical advice.** Checker is a diary with formulas. It is not a doctor,
  a dietitian, or a diagnosis. People with a condition, who are pregnant, or who
  take medicine should ask a professional.

## 18. Privacy

- No account, no email, no name required.
- Diary stays on the device. The project has no server that stores it.
- Third parties that can see something:
  - **Groq**: receives the photo or audio, and the text prompt, when you use AI.
  - **Open Food Facts**: receives a barcode or a search word, and your IP.
  - **USDA**: receives a food name, and your IP.
  - **wger**: receives an exercise name, and your IP.
- Sending a photo or a voice note is a choice. The app asks before the first one
  and shows what leaves the phone.
- No ads, no trackers, no fingerprinting, no crash reports with content.

## 19. Offline use and accessibility

- The app shell loads offline. Today, Add food (from cache), Water, Exercise and
  Workout work with no network.
- Barcode lookup and AI need the network. On failure the app says why, and
  offers a manual path.
- Targets: WCAG 2.2 AA. Real labels on every field, 44 px minimum tap targets,
  no colour-only meaning, works with the system font size, and a dark theme.
- Units: metric and imperial. Millilitres and fluid ounces. Grams and ounces.
- Language: English first, and the text kept in one file so a translation is a
  single new file.

## 20. Roadmap

Phase 1 — diary

- [x] App shell, routing, service worker, install prompts for iOS and Android
- [x] Profile and targets (Mifflin-St Jeor)
- [x] Food log with custom foods and servings
- [x] Water
- [x] JSON export and import

Phase 2 — data (done)

- [x] Open Food Facts text search through `search.openfoodfacts.org`, with a
      7-day cache
- [x] The search endpoint at `world.openfoodfacts.org` needs an account now, so
      Checker does not use it
- [x] Barcode scan with an own EAN-13 and UPC-A reader: camera, photo, typed
      number. No ZXing and no other third-party library, so the CSP stays strict.
- [x] USDA search with the user's own free key (optional)
- [x] Food quality marks and "no data" handling: a nutrient that a food does
      not list shows a dash, never a false zero
- [x] One food per name in search, so the same food cannot fill the list with
      different numbers

Phase 3 — exercise

- [ ] MET activity list and burn estimate
- [ ] Workout routines, sets, reps, rest timer
- [ ] wger exercise library import
- [ ] Volume and one-rep max history

Phase 4 — AI (your own key)

- [ ] Settings: add, test, hide, delete a Groq key
- [ ] Photo log with editable rows
- [ ] Voice log with a keyboard fallback
- [ ] Coach: a chat that reads the last 7 days and suggests changes

Phase 5 — polish

- [ ] Charts for any date range
- [ ] Fasting timer
- [ ] Recipes and repeat items
- [ ] Workout file import (TCX, GPX, FIT)
- [ ] Optional Cloudflare D1 sync

## 21. For developers

Stack: plain HTML, CSS and JavaScript modules. No framework needed for this
size. That keeps the code readable and the app fast on an old phone.

```
/
├─ index.html
├─ manifest.webmanifest
├─ sw.js                 service worker (same-origin cache only)
├─ css/app.css
├─ js/
│  ├─ app.js             router and screens
│  ├─ ui.js              DOM helpers, dates, formatting
│  ├─ db.js              IndexedDB wrapper
│  ├─ calc.js            BMR, TDEE, MET, macros (pure, tested)
│  ├─ validate.js        sanitizers and record validators
│  ├─ off.js             Open Food Facts search and product lookup
│  ├─ usda.js            USDA FoodData Central (optional key)
│  ├─ barcode.js         EAN-13 and UPC-A reader, camera helpers
│  └─ backup.js          JSON export and hardened import
├─ test/                 unit tests
├─ tools/make-icons.mjs  draws the PNG icons with no dependencies
└─ icons/
```

Later phases add `ai.js`, `workout.js` and `data/met.js`.

Rules for contributions:

1. No paid service, no key in the code, no tracker.
2. Every number that comes from a formula goes in `calc.js` and gets a test.
3. Every network call fails in a readable way, with a manual fallback.
4. Credit the data source in the UI, as its licence requires.

Local run: any static server, for example `python3 -m http.server 8080`. Open
`http://localhost:8080`. Camera works on localhost, because browsers treat it as
secure.

Tests: `node --test test/*.test.mjs`. They cover every formula and every
validator, including hostile backup files. The barcode tests draw an EAN-13 and
a UPC-A picture in memory and read it back, so a decode error fails a test.

Security rules this code follows:

- A strict CSP in `index.html`: no inline script, no inline style attribute, no
  remote script. `connect-src` lists only the three food hosts.
- Network answers are rebuilt by `validate.js` before they are stored, the same
  way as a backup file.
- No `innerHTML`, no `eval`, no `new Function`.
- Every record is rebuilt field by field in `validate.js`, so a strange key in a
  backup file is dropped, and `__proto__` is rejected.
- Import caps the file at 5 MB and the record count, and reports what it skipped.
- The AI key does not exist in phase 1. When it arrives, it will live in its own
  store and never go into an export.

## 22. FAQ

**Is this really free?**
Yes. Groq's free plan needs no card. Open Food Facts needs no key. Cloudflare
Pages and GitHub Pages host static sites free. There is no paid tier.

**Do I need a Groq key?**
No. It turns on photo, voice and coach. Everything else works without it.

**Will it work on my iPhone?**
Yes, as a web app added to the Home Screen. Safari only, because only Safari can
install it.

**Why not a real app in the App Store?**
Apple charges $99 a year, Google $25 once, and both review every release. A web
app is free to ship and updates itself. A native wrapper can come later if the
app needs background health sync.

**Can I sync two phones?**
Not in phase 1. Export the JSON and import it. Optional D1 sync is phase 5.

**Does it replace Cronometer?**
For most daily logging, yes. For deep micronutrient work on generic foods,
Cronometer's curated database is still better. Checker is close, and it is
free.

**What if the AI is wrong?**
You edit the row before you save it. The app never saves a model estimate
without showing it first.

**What if Groq stops free access?**
The rest of the app still works. The AI screens show "AI off". You can point the
same code at any OpenAI-compatible endpoint.

**Why is there no camera on my phone?**
The page must be on `https://`. A LAN address such as `http://192.168.1.10:8080`
is not secure, so browsers block the camera. Publish the app on GitHub Pages or
Cloudflare Pages for a free `https://` address, and the camera button appears.

## 23. Glossary

- **PWA (Progressive Web App)**: a website that can be installed to the home
  screen and works offline.
- **API**: a way for one program to ask another program for data.
- **API key**: a secret password that identifies your account to an API.
- **BYOK**: bring your own key. Each user supplies their own API key.
- **Proxy**: a small server in the middle that adds a secret the browser should
  not hold.
- **IndexedDB**: the browser's database, stored on the device.
- **Service worker**: a background script that lets a web app work offline.
- **CORS**: the browser rule that decides whether a page may call another site.
- **BMR**: basal metabolic rate, the energy the body uses at rest.
- **TDEE**: total daily energy expenditure, BMR plus activity.
- **MET**: metabolic equivalent, a number for how hard an activity is. Sitting
  is 1.
- **ODbL**: Open Database License. Free to use, with credit and share-alike.
- **JSON**: a plain text format for data, easy for programs to read.

## 24. Sources

Cronometer

- Home: https://cronometer.com/
- About: https://cronometer.com/about
- Free tier features: https://cronometer.com/features/free-nutrition-tracking-app.html
- Gold and pricing: https://mobile.cronometer.com/gold
- Subscription types: https://support.cronometer.com/hc/en-us/articles/360028026971-Subscription-Types
- Data sources: https://support.cronometer.com/hc/en-us/articles/360018239472-Data-Sources
- Add an exercise: https://support.cronometer.com/hc/en-us/articles/360018029912-Add-an-Exercise
- Energy expenditure: https://support.cronometer.com/hc/en-us/articles/31974307318420-Energy-Expenditure
- Integrations: https://support.cronometer.com/hc/en-us/articles/56257615655572-Current-App-and-Device-Integrations
- Photo Log launch: https://www.newswire.ca/news-releases/cronometer-launches-premium-photo-logging-fast-verified-nutrition-tracking-for-real-life-892631239.html
- Photo Log guide: https://cronometer.com/blog/photo-logging/
- Voice Log: https://cronometer.com/blog/voice-logging-siri
- Crono Coach: https://cronometer.com/blog/crono-coach
- AI approach: https://cronometer.com/blog/technology-changes-responsibility-doesnt-why-cronometers-approach-to-ai-starts-with-people-not-technology

Data and tools

- Open Food Facts API: https://openfoodfacts.github.io/openfoodfacts-server/api
- Open Food Facts barcode normalisation: https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/ref-barcode-normalization/
- USDA FoodData Central: https://fdc.nal.usda.gov/
- Groq vision: https://console.groq.com/docs/vision
- Groq rate limits: https://console.groq.com/docs/rate-limits
- Groq security: https://console.groq.com/docs/production-readiness/security-onboarding
- Groq TypeScript SDK (browser warning): https://github.com/groq/groq-typescript
- wger: https://github.com/wger-project/wger
- BarcodeDetector support: https://caniuse.com/mdn-api_barcodedetector
- ZXing for the browser: https://github.com/zxing-js/library

Platform

- WebKit on the 7-day storage cap and Home Screen apps: https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
- WebKit tracking prevention: https://webkit.org/tracking-prevention/
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits
- Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing

Comparisons

- MyFitnessPal Premium features: https://support.myfitnesspal.com/hc/en-us/articles/360032625951
- MacroFactor pricing: https://help.macrofactorapp.com/en/articles/393-how-macrofactor-subscriptions-and-bundles-work
- Eat This Much pricing: https://www.eatthismuch.com/pricing

## 25. License and attribution

- The app code: MIT.
- **Open Food Facts data**: Open Database License (ODbL). Credit "Open Food
  Facts" and link to `openfoodfacts.org` wherever its data appears. If you
  publish a combined database, it must also be open.
- **USDA FoodData Central**: public domain.
- **wger**: free and open source. Follow its licence when you copy exercise text.
- **MET values**: from the Compendium of Physical Activities. Cite it.
- **Do not copy** Cronometer's database, MyFitnessPal's database, or Nutritionix
  data. They are private property. Checker uses only free and open sources.

---

Built because a good diary should not need a subscription.
