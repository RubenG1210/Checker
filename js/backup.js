// Backup and restore. Import is treated as untrusted input:
// size cap, strict schema check, per-record validation, count caps.

import * as db from './db.js';
import {
  LIMITS,
  MEALS,
  cleanEntry,
  cleanFood,
  cleanProfile,
  cleanWater,
  isPlainObject,
  validDate,
} from './validate.js';

export const SCHEMA = 1;

export async function buildBackup() {
  const [profile, foods, entries, water] = await Promise.all([
    db.get('profile', 'me'),
    db.all('foods'),
    db.all('entries'),
    db.all('water'),
  ]);
  return {
    app: 'checker',
    schema: SCHEMA,
    exportedAt: new Date().toISOString(),
    profile: profile || null,
    foods: foods || [],
    entries: entries || [],
    water: water || [],
  };
}

export function downloadJson(payload, prefix = 'checker-backup') {
  const text = JSON.stringify(payload, null, 2);
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${prefix}-${stamp}.json`;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Returns { ok, data, problems, stats } and never throws for bad input.
export function parseBackup(text) {
  const problems = [];
  const empty = { ok: false, data: null, problems, stats: { foods: 0, entries: 0, water: 0 } };

  if (typeof text !== 'string' || text.length === 0) {
    problems.push('The file is empty.');
    return empty;
  }
  if (text.length > LIMITS.maxFileBytes) {
    problems.push('The file is too big. The limit is 5 MB.');
    return empty;
  }

  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    problems.push('The file is not valid JSON.');
    return empty;
  }
  if (!isPlainObject(raw)) {
    problems.push('The file is not a Checker backup.');
    return empty;
  }
  if (raw.app !== 'checker') {
    problems.push('The file was not made by Checker.');
    return empty;
  }
  if (Number(raw.schema) !== SCHEMA) {
    problems.push(`This backup uses schema ${String(raw.schema)}. This app reads schema ${SCHEMA}.`);
    return empty;
  }

  const foodsIn = Array.isArray(raw.foods) ? raw.foods.slice(0, LIMITS.maxFoods) : [];
  const entriesIn = Array.isArray(raw.entries) ? raw.entries.slice(0, LIMITS.maxEntries) : [];
  const waterIn = Array.isArray(raw.water) ? raw.water.slice(0, LIMITS.maxWater) : [];
  if (Array.isArray(raw.foods) && raw.foods.length > LIMITS.maxFoods) {
    problems.push(`Only the first ${LIMITS.maxFoods} foods were kept.`);
  }
  if (Array.isArray(raw.entries) && raw.entries.length > LIMITS.maxEntries) {
    problems.push(`Only the first ${LIMITS.maxEntries} entries were kept.`);
  }

  const foods = [];
  const entries = [];
  const water = [];
  let dropped = 0;

  for (const item of foodsIn) {
    const clean = cleanFood(item);
    if (clean) foods.push(clean);
    else dropped += 1;
  }
  for (const item of entriesIn) {
    const clean = cleanEntry(item);
    if (clean) entries.push(clean);
    else dropped += 1;
  }
  for (const item of waterIn) {
    const clean = cleanWater(item);
    if (clean) water.push(clean);
    else dropped += 1;
  }

  const profile = raw.profile ? cleanProfile(raw.profile) : null;
  if (raw.profile && !profile) {
    problems.push('The profile in the file is not valid, so it was skipped.');
  }
  if (dropped > 0) problems.push(`${dropped} records were not valid and were skipped.`);

  const hasSomething = foods.length + entries.length + water.length > 0 || profile;
  if (!hasSomething) {
    problems.push('The file has no usable records.');
    return empty;
  }

  return {
    ok: true,
    problems,
    data: { profile, foods, entries, water },
    stats: { foods: foods.length, entries: entries.length, water: water.length },
  };
}

export async function applyBackup(data, { replace = false } = {}) {
  if (replace) {
    await db.clearAll();
  }
  if (data.profile) await db.putWithKey('profile', 'me', data.profile);
  for (const food of data.foods) await db.put('foods', food);
  for (const entry of data.entries) await db.put('entries', entry);
  for (const water of data.water) await db.put('water', water);
  return {
    foods: data.foods.length,
    entries: data.entries.length,
    water: data.water.length,
    profile: Boolean(data.profile),
  };
}

export function summarize(payload) {
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  const days = new Set(entries.map((entry) => (validDate(entry.date) ? entry.date : null)).filter(Boolean));
  const oldest = days.size ? Array.from(days).sort()[0] : null;
  return {
    foods: Array.isArray(payload.foods) ? payload.foods.length : 0,
    entries: entries.length,
    water: Array.isArray(payload.water) ? payload.water.length : 0,
    days: days.size,
    oldest,
    meals: MEALS.length,
  };
}
