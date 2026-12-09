# Checker

A free, open food and fitness tracker. It aims to give the useful parts of
Cronometer, MyFitnessPal and similar apps at $0: calories, full nutrients,
water, barcode scan, AI photo logging, and an exercise tracker.

Status: **planning**. No app code yet. This README holds the research and the
build plan.

## Why Checker exists

Cronometer is a strong app. It is the best of the big trackers at detailed
nutrition, and its free tier is generous. But it has limits:

- **Ads in the free tier.** They interrupt logging.
- **The best tools are behind Gold.** Photo logging, voice logging, fasting
  timer, custom charts, and the AI coach all need payment.
- **Exercise is thin.** It is a diary estimate from MET values. It is not a
  workout planner. You cannot build a routine with sets and reps.
- **Strava support was removed** after Strava changed its API terms. Connections
  were cut in December 2024.
- **The interface gets complaints** about spacing and search layout.
- **Regional food gaps.** Users report missing products and dishes, mostly
  outside the US.

## What Cronometer gives you

### Free (Basic)

| Item | Detail |
|---|---|
| Nutrients | Advertises up to 95 nutrients and compounds |
| Food database | Over 1 million food entries |
| Barcode scan | Free, in the mobile app |
| Custom foods and recipes | Free |
| Macro and nutrient targets | Free to customize |
| Diary groups (meals) | Free |
| Water | Free |
| Exercise | Manual entries and device sync |
| Charts | Free, but only in a 7-day window |
| Data export | Free |
| Integrations | Apple Health, Health Connect, Samsung Health, Garmin, Google Health (Fitbit), Oura, Polar, Suunto, WHOOP, Withings, Dexcom, Keto-Mojo |

### Paid (Gold)

Price: **US$10.99 per month**, or **US$59.99 per year** (about $4.99/month).
Some official pages still show $9.99 and $54.99, so the price is not
consistent. Check the cart for your region.

Gold adds:

- No ads
- Photo Log (launched 8 September 2025)
- Voice Log (launched 29 April 2026)
- Crono Coach, an AI assistant (launched 28 July 2026)
- Recipe importer from a URL
- Repeat items (schedule foods, meals, recipes)
- Timestamps on diary entries
- Macro scheduler (different macro targets on different days)
- Fasting timer and scheduled fasts
- Custom biometrics
- Nutrition scores and custom charts
- Longer date ranges and food suggestions
- Sharing custom foods and recipes
- Printable reports
- ChatGPT plugin

AI finds and matches food. Cronometer says the nutrition numbers still come
from its database, not from the model. Photos need user review, and the app can
miss hidden ingredients and portion size.

## What Checker will do

| Feature | Free tool | Note |
|---|---|---|
| Food and calorie log | Open Food Facts API v3 | No key. 15 product reads/min per IP. Credit required (ODbL). |
| Generic foods | USDA FoodData Central | Free API key. Good for meat, rice, fruit. |
| Barcode scan | html5-qrcode or ZXing | Free and open source. Works on iOS Safari and Android. |
| AI photo log | Groq vision model | About 95 photos a day on the free plan. |
| Voice log | Groq Whisper, or the phone's speech-to-text | Free plan has audio limits. |
| Water | Local counter | No service. |
| Exercise burn | MET formula | kcal = MET x 3.5 x kg / 200 x minutes. |
| Workout log | Own data, plus wger exercise data | Sets, reps and routines. This is where Cronometer is weak. |
| Nutrient targets | Mifflin-St Jeor formula | Free, local. |
| Fasting timer | Local timer | Cronometer charges for this. |
| Charts | Own charts, no time limit | Cronometer limits free charts to 7 days. |
| Hosting | Cloudflare Workers and Pages | 100,000 requests a day, 10 ms CPU per request. |
| Storage | Browser IndexedDB, then Cloudflare D1 | IndexedDB is free and needs no account. |

### The one rule

**Never put the Groq key in the website code.** Anyone can read it and use up
your quota.

Use a small Cloudflare Worker as a proxy:

1. The Worker holds the key as a secret.
2. The app calls the Worker, not Groq.
3. The Worker calls Groq and returns only the answer.
4. The Worker also adds the required Open Food Facts User-Agent header.

### Groq free plan limits (vision model)

| Limit | Value |
|---|---|
| Requests per minute | 30 |
| Requests per day | 1,000 |
| Tokens per minute | 8,000 |
| Tokens per day | 200,000 |

One image costs 2048 input tokens. So the real limits are about **3 photos a
minute** and **about 95 photos a day**. Send one downscaled JPEG per request and
not three. Check your own Limits page in the Groq console, because free limits
change.

## The hard parts

- **Portion size.** A photo cannot weigh food. The model guesses. Always let the
  user edit the portion.
- **Mixed plates.** A curry with 12 ingredients will be wrong. Simple plates work.
- **Free limits are per key.** One key is fine for one person, not for 1,000 users.
- **Open Food Facts coverage** is strong in Europe and patchy in the US.
- **Browser storage dies** when the user clears site data. A free database fixes
  this, at the cost of more work.
- **Not medical advice.** Checker gives estimates. It does not replace a doctor
  or dietitian.

## Roadmap

1. Day log: calories, macros, water. Saved in the browser.
2. Food search with Open Food Facts.
3. Barcode scan with the camera.
4. Exercise with MET values.
5. Workout log with sets and reps.
6. Groq photo scan through the Worker proxy.
7. Voice log.
8. Charts with no time limit, fasting timer, nutrient targets.
9. Optional accounts and database for more than one user.

## Data sources and licenses

- **Open Food Facts**: open data under the Open Database License (ODbL). You
  must credit it. If you combine it into your own database, the combined
  database must also be open. Always send a custom User-Agent.
- **USDA FoodData Central**: US government data, public domain.
- **wger**: free and open-source exercise and workout data.
- **MET values**: from the Compendium of Physical Activities. Cite it.

Do not copy Cronometer's food database, MyFitnessPal's database, or
Nutritionix data. They are private property. Use only free and open sources.

## Sources

- Cronometer home: https://cronometer.com/
- Cronometer Basic features: https://cronometer.com/features/free-nutrition-tracking-app.html
- Cronometer Gold and pricing: https://mobile.cronometer.com/gold
- Cronometer data sources: https://support.cronometer.com/hc/en-us/articles/360018239472-Data-Sources
- Cronometer exercise entries: https://support.cronometer.com/hc/en-us/articles/360018029912-Add-an-Exercise
- Cronometer integrations: https://support.cronometer.com/hc/en-us/articles/56257615655572-Current-App-and-Device-Integrations
- Photo Log launch: https://www.newswire.ca/news-releases/cronometer-launches-premium-photo-logging-fast-verified-nutrition-tracking-for-real-life-892631239.html
- Voice Log: https://cronometer.com/blog/voice-logging-siri
- Crono Coach: https://cronometer.com/blog/crono-coach
- Groq vision docs: https://console.groq.com/docs/vision
- Groq rate limits: https://console.groq.com/docs/rate-limits
- Open Food Facts API: https://openfoodfacts.github.io/openfoodfacts-server/api
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits
- USDA FoodData Central: https://fdc.nal.usda.gov/
- wger: https://github.com/wger-project/wger
